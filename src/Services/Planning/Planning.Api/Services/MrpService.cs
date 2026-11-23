using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Planning.Api.Data;
using Planning.Api.Domain;
using Planning.Core;

namespace Planning.Api.Services;

public class MrpOptions
{
    public int HorizonWeeks { get; set; } = 12;
}

/// <summary>Loads demand and master data, runs the MRP engine and replaces the current plan.</summary>
public class MrpService(
    PlanningDbContext db,
    InventoryClient inventory,
    TimeProvider clock,
    Microsoft.Extensions.Options.IOptions<MrpOptions> options,
    ILogger<MrpService> log)
{
    private static readonly SemaphoreSlim RunLock = new(1, 1);

    public async Task<(MrpRun Run, MrpResult Result)> RunAsync(string trigger, CancellationToken ct)
    {
        await RunLock.WaitAsync(ct); // one plan at a time per instance
        try
        {
            var sw = Stopwatch.StartNew();
            var master = await inventory.GetMasterDataAsync(ct);
            var demands = await db.Demands.AsNoTracking().Where(d => d.IsActive).ToListAsync(ct);
            var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

            var input = new MrpInput(
                master.Items.Select(i => new MrpItem(i.Id, i.Code, i.LeadTimeWeeks, i.LotSize, i.OnHand, i.SafetyStock)).ToList(),
                master.BomLines.Select(l => new MrpBomLine(l.ParentItemId, l.ChildItemId, l.QuantityPer)).ToList(),
                demands.Select(d => new MrpDemand(d.ItemId, d.Quantity, d.DueDate, d.OrderNumber)).ToList(),
                today,
                options.Value.HorizonWeeks);

            var result = MrpEngine.Run(input);
            sw.Stop();

            var run = new MrpRun
            {
                Trigger = trigger,
                PlanningStart = result.PlanningStart,
                HorizonWeeks = result.HorizonWeeks,
                DemandCount = demands.Count,
                PlannedOrderCount = result.PlannedOrders.Count,
                LateOrderCount = result.PlannedOrders.Count(p => p.IsLate),
                DurationMs = sw.ElapsedMilliseconds,
                Warnings = result.Warnings.Take(50).ToList(),
            };

            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await db.PlannedOrders.ExecuteDeleteAsync(ct); // a new plan replaces the old one
            db.Runs.Add(run);
            db.PlannedOrders.AddRange(result.PlannedOrders.Select(p => new PlannedOrder
            {
                RunId = run.Id,
                ItemId = p.ItemId,
                ItemCode = p.ItemCode,
                Quantity = p.Quantity,
                ReleaseDate = p.ReleaseDate,
                DueDate = p.DueDate,
                IsLate = p.IsLate,
            }));
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            log.LogInformation("MRP run {RunId} ({Trigger}): {Demands} demands -> {Orders} planned orders in {Ms} ms",
                run.Id, trigger, run.DemandCount, run.PlannedOrderCount, run.DurationMs);
            return (run, result);
        }
        finally
        {
            RunLock.Release();
        }
    }
}
