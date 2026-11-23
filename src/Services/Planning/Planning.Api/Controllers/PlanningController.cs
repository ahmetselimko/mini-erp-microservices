using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Planning.Api.Data;
using Planning.Api.Domain;
using Planning.Api.Services;
using Planning.Core;

namespace Planning.Api.Controllers;

[ApiController]
[Route("api")]
public class PlanningController(PlanningDbContext db, MrpService mrp) : ControllerBase
{
    [HttpGet("planned-orders")]
    public async Task<IEnumerable<PlannedOrder>> PlannedOrders([FromQuery] bool? lateOnly, CancellationToken ct)
    {
        var q = db.PlannedOrders.AsNoTracking();
        if (lateOnly == true) q = q.Where(p => p.IsLate);
        return await q.OrderBy(p => p.ReleaseDate).ThenBy(p => p.ItemCode).ToListAsync(ct);
    }

    [HttpGet("demands")]
    public async Task<IEnumerable<Demand>> Demands(CancellationToken ct)
        => await db.Demands.AsNoTracking().Where(d => d.IsActive).OrderBy(d => d.DueDate).ToListAsync(ct);

    [HttpGet("mrp/runs")]
    public async Task<IEnumerable<MrpRun>> Runs([FromQuery] int take = 20, CancellationToken ct = default)
        => await db.Runs.AsNoTracking().OrderByDescending(r => r.StartedAtUtc).Take(Math.Clamp(take, 1, 100)).ToListAsync(ct);

    /// <summary>Runs MRP now and returns the full time-phased records (gross, projected, net, receipts, releases).</summary>
    [HttpPost("mrp/run")]
    public async Task<IActionResult> Run(CancellationToken ct)
    {
        try
        {
            var (run, result) = await mrp.RunAsync("manual", ct);
            return Ok(new { run, result.Records, result.PlannedOrders });
        }
        catch (BomCycleException ex)
        {
            return Problem(ex.Message, statusCode: 422);
        }
        catch (HttpRequestException)
        {
            return Problem("Inventory service is unavailable.", statusCode: 503);
        }
    }
}
