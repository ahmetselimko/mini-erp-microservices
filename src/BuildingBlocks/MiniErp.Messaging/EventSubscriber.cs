using System.Text;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace MiniErp.Messaging;

/// <summary>
/// Base class for a background consumer bound to one durable queue.
/// Messages are acknowledged only after <see cref="HandleAsync"/> succeeds;
/// failures are requeued once, then dropped to the dead-letter queue.
/// </summary>
public abstract class EventSubscriber(RabbitMqConnection connection, ILogger logger) : BackgroundService
{
    protected abstract string QueueName { get; }
    protected abstract IReadOnlyList<string> RoutingKeys { get; }
    protected abstract Task HandleAsync(string type, string json, CancellationToken ct);

    private IModel? _channel;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                Subscribe(stoppingToken);
                return; // consumer keeps running on the channel
            }
            catch (Exception ex)
            {
                logger.LogWarning("RabbitMQ not reachable ({Message}); retrying in 5 s.", ex.Message);
                await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            }
        }
    }

    private void Subscribe(CancellationToken stoppingToken)
    {
        var channel = connection.CreateChannel();
        var deadLetter = QueueName + ".dlq";
        channel.QueueDeclare(deadLetter, durable: true, exclusive: false, autoDelete: false);
        channel.QueueDeclare(QueueName, durable: true, exclusive: false, autoDelete: false,
            arguments: new Dictionary<string, object>
            {
                ["x-dead-letter-exchange"] = "",
                ["x-dead-letter-routing-key"] = deadLetter,
            });
        foreach (var key in RoutingKeys)
            channel.QueueBind(QueueName, MiniErp.Contracts.Messaging.Exchange, key);
        channel.BasicQos(0, prefetchCount: 10, global: false);

        var consumer = new AsyncEventingBasicConsumer(channel);
        consumer.Received += async (_, ea) =>
        {
            var json = Encoding.UTF8.GetString(ea.Body.Span);
            try
            {
                await HandleAsync(ea.BasicProperties.Type ?? "", json, stoppingToken);
                channel.BasicAck(ea.DeliveryTag, multiple: false);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Failed to handle {Type} message", ea.BasicProperties.Type);
                channel.BasicNack(ea.DeliveryTag, multiple: false, requeue: !ea.Redelivered);
            }
        };
        channel.BasicConsume(QueueName, autoAck: false, consumer);
        _channel = channel;
        logger.LogInformation("Listening on queue {Queue}", QueueName);
    }

    public override void Dispose()
    {
        _channel?.Dispose();
        base.Dispose();
        GC.SuppressFinalize(this);
    }
}
