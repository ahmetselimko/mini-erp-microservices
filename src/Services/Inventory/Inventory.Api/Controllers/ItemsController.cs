using Inventory.Api.Data;
using Inventory.Api.Domain;
using Inventory.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniErp.Contracts;

namespace Inventory.Api.Controllers;

[ApiController]
[Route("api/items")]
public class ItemsController(InventoryDbContext db, MasterDataCache cache) : ControllerBase
{
    [HttpGet]
    public async Task<IEnumerable<ItemDto>> List([FromQuery] string? search, CancellationToken ct)
    {
        var q = db.Items.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            q = q.Where(i => i.Code.ToLower().Contains(s) || i.Name.ToLower().Contains(s));
        }
        return await q.OrderBy(i => i.Code).Select(i => i.ToDto()).ToListAsync(ct);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ItemDto>> Get(int id, CancellationToken ct)
    {
        var item = await db.Items.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    [HttpPost]
    public async Task<ActionResult<ItemDto>> Create(UpsertItemRequest req, CancellationToken ct)
    {
        var code = req.Code.Trim().ToUpperInvariant();
        if (await db.Items.AnyAsync(i => i.Code == code, ct))
            return Problem($"Item code '{code}' already exists.", statusCode: 409);

        var item = new Item { Code = code, Name = req.Name.Trim() };
        Apply(item, req);
        db.Items.Add(item);
        await db.SaveChangesAsync(ct);
        await cache.InvalidateAsync(ct);
        return CreatedAtAction(nameof(Get), new { id = item.Id }, item.ToDto());
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<ItemDto>> Update(int id, UpsertItemRequest req, CancellationToken ct)
    {
        var item = await db.Items.FindAsync([id], ct);
        if (item is null) return NotFound();

        var code = req.Code.Trim().ToUpperInvariant();
        if (await db.Items.AnyAsync(i => i.Code == code && i.Id != id, ct))
            return Problem($"Item code '{code}' already exists.", statusCode: 409);

        item.Code = code;
        item.Name = req.Name.Trim();
        Apply(item, req);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Problem("The item was changed by someone else. Reload and try again.", statusCode: 409); }
        await cache.InvalidateAsync(ct);
        return item.ToDto();
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var item = await db.Items.FindAsync([id], ct);
        if (item is null) return NotFound();
        if (await db.BomLines.AnyAsync(l => l.ChildItemId == id, ct))
            return Problem("The item is used in another item's bill of materials.", statusCode: 409);

        db.Items.Remove(item);
        await db.SaveChangesAsync(ct);
        await cache.InvalidateAsync(ct);
        return NoContent();
    }

    /// <summary>Receive (+) or issue (-) stock; every change is logged as a stock movement.</summary>
    [HttpPost("{id:int}/stock-adjustments")]
    public async Task<ActionResult<ItemDto>> AdjustStock(int id, AdjustStockRequest req, CancellationToken ct)
    {
        var item = await db.Items.FindAsync([id], ct);
        if (item is null) return NotFound();
        if (item.OnHand + req.Quantity < 0)
            return Problem($"Only {item.OnHand} {item.Unit} on hand.", statusCode: 422);

        item.OnHand += req.Quantity;
        db.StockMovements.Add(new StockMovement { ItemId = id, Quantity = req.Quantity, Reason = req.Reason.Trim() });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Problem("Stock changed meanwhile. Try again.", statusCode: 409); }
        await cache.InvalidateAsync(ct);
        return item.ToDto();
    }

    [HttpGet("{id:int}/bom")]
    public async Task<ActionResult<List<BomLineView>>> GetBom(int id, CancellationToken ct)
    {
        if (!await db.Items.AnyAsync(i => i.Id == id, ct)) return NotFound();
        return await db.BomLines.AsNoTracking()
            .Where(l => l.ParentItemId == id)
            .OrderBy(l => l.Child!.Code)
            .Select(l => new BomLineView(l.Id, l.ChildItemId, l.Child!.Code, l.Child.Name, l.QuantityPer, l.Child.Unit))
            .ToListAsync(ct);
    }

    [HttpPost("{id:int}/bom")]
    public async Task<ActionResult<BomLineView>> AddBomLine(int id, AddBomLineRequest req, CancellationToken ct)
    {
        if (id == req.ChildItemId) return Problem("An item cannot contain itself.", statusCode: 400);
        var parent = await db.Items.FindAsync([id], ct);
        var child = await db.Items.FindAsync([req.ChildItemId], ct);
        if (parent is null || child is null) return NotFound();
        if (await db.BomLines.AnyAsync(l => l.ParentItemId == id && l.ChildItemId == req.ChildItemId, ct))
            return Problem("This component is already in the BOM.", statusCode: 409);
        if (await CreatesCycleAsync(id, req.ChildItemId, ct))
            return Problem("Adding this component would create a cycle in the BOM.", statusCode: 400);

        var line = new BomLine { ParentItemId = id, ChildItemId = req.ChildItemId, QuantityPer = req.QuantityPer };
        db.BomLines.Add(line);
        await db.SaveChangesAsync(ct);
        await cache.InvalidateAsync(ct);
        return new BomLineView(line.Id, child.Id, child.Code, child.Name, line.QuantityPer, child.Unit);
    }

    [HttpDelete("{id:int}/bom/{lineId:int}")]
    public async Task<IActionResult> RemoveBomLine(int id, int lineId, CancellationToken ct)
    {
        var line = await db.BomLines.FirstOrDefaultAsync(l => l.Id == lineId && l.ParentItemId == id, ct);
        if (line is null) return NotFound();
        db.BomLines.Remove(line);
        await db.SaveChangesAsync(ct);
        await cache.InvalidateAsync(ct);
        return NoContent();
    }

    /// <summary>A cycle appears if the new child already contains the parent somewhere below it.</summary>
    private async Task<bool> CreatesCycleAsync(int parentId, int childId, CancellationToken ct)
    {
        var edges = await db.BomLines.AsNoTracking().Select(l => new { l.ParentItemId, l.ChildItemId }).ToListAsync(ct);
        var children = edges.ToLookup(e => e.ParentItemId, e => e.ChildItemId);
        var stack = new Stack<int>([childId]);
        var seen = new HashSet<int>();
        while (stack.Count > 0)
        {
            var current = stack.Pop();
            if (current == parentId) return true;
            if (!seen.Add(current)) continue;
            foreach (var c in children[current]) stack.Push(c);
        }
        return false;
    }

    private static void Apply(Item item, UpsertItemRequest req)
    {
        item.Type = req.Type;
        item.Unit = string.IsNullOrWhiteSpace(req.Unit) ? "pcs" : req.Unit.Trim();
        item.LeadTimeWeeks = req.LeadTimeWeeks;
        item.LotSize = req.LotSize;
        item.OnHand = req.OnHand;
        item.SafetyStock = req.SafetyStock;
    }
}
