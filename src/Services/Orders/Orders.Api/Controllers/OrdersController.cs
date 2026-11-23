using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniErp.Contracts;
using Orders.Api.Data;
using Orders.Api.Domain;
using Orders.Api.Services;

namespace Orders.Api.Controllers;

public sealed record CreateOrderRequest(
    [property: Required, StringLength(128, MinimumLength = 2)] string CustomerName,
    [property: Range(1, int.MaxValue)] int ItemId,
    [property: Range(0.001, 1_000_000)] decimal Quantity,
    DateOnly DueDate);

public sealed record OrderView(
    Guid Id, string OrderNumber, string CustomerName, int ItemId, string ItemCode,
    decimal Quantity, DateOnly DueDate, string Status, DateTime CreatedAtUtc);

[ApiController]
[Route("api/orders")]
public class OrdersController(OrdersDbContext db, InventoryClient inventory, TimeProvider clock) : ControllerBase
{
    [HttpGet]
    public async Task<IEnumerable<OrderView>> List([FromQuery] OrderStatus? status, CancellationToken ct)
    {
        var q = db.SalesOrders.AsNoTracking();
        if (status is not null) q = q.Where(o => o.Status == status);
        var orders = await q.OrderBy(o => o.DueDate).ThenBy(o => o.OrderNumber).ToListAsync(ct);
        return orders.Select(ToView);
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<OrderView>> Get(Guid id, CancellationToken ct)
    {
        var order = await db.SalesOrders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id, ct);
        return order is null ? NotFound() : ToView(order);
    }

    [HttpPost]
    public async Task<ActionResult<OrderView>> Create(CreateOrderRequest req, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        if (req.DueDate < today)
            return Problem("Due date cannot be in the past.", statusCode: 400);

        ItemDto? item;
        try { item = await inventory.GetItemAsync(req.ItemId, ct); }
        catch (HttpRequestException) { return Problem("Inventory service is unavailable.", statusCode: 503); }
        if (item is null) return Problem($"Item {req.ItemId} does not exist.", statusCode: 400);

        var order = new SalesOrder
        {
            OrderNumber = await NextOrderNumberAsync(today, ct),
            CustomerName = req.CustomerName.Trim(),
            ItemId = item.Id,
            ItemCode = item.Code,
            Quantity = req.Quantity,
            DueDate = req.DueDate,
        };
        db.SalesOrders.Add(order);
        db.Outbox.Add(Outbox(Messaging.OrderPlacedKey, new OrderPlaced(
            order.Id, order.OrderNumber, order.ItemId, order.ItemCode, order.Quantity, order.DueDate, DateTime.UtcNow)));

        await db.SaveChangesAsync(ct); // order + event committed atomically
        return CreatedAtAction(nameof(Get), new { id = order.Id }, ToView(order));
    }

    [HttpPost("{id:guid}/cancel")]
    public async Task<ActionResult<OrderView>> Cancel(Guid id, CancellationToken ct)
    {
        var order = await db.SalesOrders.FirstOrDefaultAsync(o => o.Id == id, ct);
        if (order is null) return NotFound();
        if (order.Status != OrderStatus.Confirmed)
            return Problem($"Only confirmed orders can be cancelled (status: {order.Status}).", statusCode: 409);

        order.Status = OrderStatus.Cancelled;
        db.Outbox.Add(Outbox(Messaging.OrderCancelledKey, new OrderCancelled(order.Id, DateTime.UtcNow)));
        await db.SaveChangesAsync(ct);
        return ToView(order);
    }

    private async Task<string> NextOrderNumberAsync(DateOnly today, CancellationToken ct)
    {
        var prefix = $"SO-{today:yyMMdd}-";
        var count = await db.SalesOrders.CountAsync(o => o.OrderNumber.StartsWith(prefix), ct);
        return $"{prefix}{count + 1:D3}";
    }

    private static OutboxMessage Outbox<T>(string routingKey, T @event) => new()
    {
        Type = typeof(T).Name,
        RoutingKey = routingKey,
        Payload = JsonSerializer.Serialize(@event),
    };

    private static OrderView ToView(SalesOrder o) => new(
        o.Id, o.OrderNumber, o.CustomerName, o.ItemId, o.ItemCode, o.Quantity, o.DueDate, o.Status.ToString(), o.CreatedAtUtc);
}
