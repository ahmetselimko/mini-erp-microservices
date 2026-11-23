using Microsoft.EntityFrameworkCore;
using MiniErp.Messaging;
using Orders.Api.Data;

namespace Orders.Api.Services;

/// <summary>Polls the outbox and publishes unsent events to RabbitMQ (at-least-once delivery).</summary>
public class OutboxPublisher(IServiceScopeFactory scopes, IEventPublisher publisher, ILogger<OutboxPublisher> log) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try { await PublishPendingAsync(stoppingToken); }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning(ex, "Outbox publishing failed; will retry.");
            }
            await Task.Delay(Interval, stoppingToken);
        }
    }

    private async Task PublishPendingAsync(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<OrdersDbContext>();
        var pending = await db.Outbox
            .Where(m => m.PublishedAtUtc == null && m.Attempts < 20)
            .OrderBy(m => m.CreatedAtUtc)
            .Take(50)
            .ToListAsync(ct);

        foreach (var message in pending)
        {
            try
            {
                publisher.Publish(message.RoutingKey, message.Type, message.Payload, message.Id);
                message.PublishedAtUtc = DateTime.UtcNow;
                message.LastError = null;
            }
            catch (Exception ex)
            {
                message.Attempts++;
                message.LastError = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
                log.LogWarning("Could not publish {Type} {Id}: {Error}", message.Type, message.Id, ex.Message);
                break; // broker is probably down; keep order and retry next tick
            }
        }
        await db.SaveChangesAsync(ct);
    }
}
