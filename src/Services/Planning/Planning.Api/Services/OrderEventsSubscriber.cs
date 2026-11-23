using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using MiniErp.Contracts;
using MiniErp.Messaging;
using Planning.Api.Data;
using Planning.Api.Domain;

namespace Planning.Api.Services;

/// <summary>Keeps the local demand table in sync with Orders and replans after every change.</summary>
public class OrderEventsSubscriber(
    RabbitMqConnection connection,
    IServiceScopeFactory scopes,
    ILogger<OrderEventsSubscriber> log) : EventSubscriber(connection, log)
{
    protected override string QueueName => MiniErp.Contracts.Messaging.PlanningQueue;
    protected override IReadOnlyList<string> RoutingKeys =>
        [MiniErp.Contracts.Messaging.OrderPlacedKey, MiniErp.Contracts.Messaging.OrderCancelledKey];

    protected override async Task HandleAsync(string type, string json, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PlanningDbContext>();

        string key;
        switch (type)
        {
            case nameof(OrderPlaced):
            {
                var e = JsonSerializer.Deserialize<OrderPlaced>(json)!;
                key = $"placed:{e.OrderId}";
                if (await AlreadyProcessed(db, key, ct)) return;
                var existing = await db.Demands.FindAsync([e.OrderId], ct);
                if (existing is null)
                    db.Demands.Add(new Demand
                    {
                        OrderId = e.OrderId, OrderNumber = e.OrderNumber, ItemId = e.ItemId,
                        ItemCode = e.ItemCode, Quantity = e.Quantity, DueDate = e.DueDate,
                    });
                break;
            }
            case nameof(OrderCancelled):
            {
                var e = JsonSerializer.Deserialize<OrderCancelled>(json)!;
                key = $"cancelled:{e.OrderId}";
                if (await AlreadyProcessed(db, key, ct)) return;
                var demand = await db.Demands.FindAsync([e.OrderId], ct);
                if (demand is not null) { demand.IsActive = false; demand.UpdatedAtUtc = DateTime.UtcNow; }
                break;
            }
            default:
                log.LogWarning("Ignoring unknown message type {Type}", type);
                return;
        }

        db.ProcessedMessages.Add(new ProcessedMessage { MessageKey = key });
        await db.SaveChangesAsync(ct);

        // The demand change is already stored; a failed replan must not redeliver the event.
        try
        {
            var mrp = scope.ServiceProvider.GetRequiredService<MrpService>();
            await mrp.RunAsync($"event:{type}", ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogWarning(ex, "Demand updated but MRP replan failed; it will run again on the next change or manual run.");
        }
    }

    private static Task<bool> AlreadyProcessed(PlanningDbContext db, string key, CancellationToken ct)
        => db.ProcessedMessages.AnyAsync(m => m.MessageKey == key, ct);
}
