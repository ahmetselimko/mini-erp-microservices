using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using RabbitMQ.Client;

namespace MiniErp.Messaging;

/// <summary>One long-lived connection per process; channels are cheap and created per use.</summary>
public sealed class RabbitMqConnection(IConfiguration config, ILogger<RabbitMqConnection> log) : IDisposable
{
    private readonly object _gate = new();
    private IConnection? _connection;

    public IModel CreateChannel()
    {
        var channel = GetConnection().CreateModel();
        channel.ExchangeDeclare(MiniErp.Contracts.Messaging.Exchange, ExchangeType.Topic, durable: true, autoDelete: false);
        return channel;
    }

    private IConnection GetConnection()
    {
        lock (_gate)
        {
            if (_connection is { IsOpen: true }) return _connection;
            var factory = new ConnectionFactory
            {
                Uri = new Uri(config.GetConnectionString("RabbitMq") ?? "amqp://guest:guest@localhost:5672"),
                DispatchConsumersAsync = true,
                AutomaticRecoveryEnabled = true,
                ClientProvidedName = AppDomain.CurrentDomain.FriendlyName,
            };
            _connection = factory.CreateConnection();
            log.LogInformation("Connected to RabbitMQ at {Host}", factory.HostName);
            return _connection;
        }
    }

    public void Dispose() => _connection?.Dispose();
}
