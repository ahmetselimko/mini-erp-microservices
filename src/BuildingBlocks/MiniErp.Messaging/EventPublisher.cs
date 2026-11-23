using System.Text;
using RabbitMQ.Client;

namespace MiniErp.Messaging;

public interface IEventPublisher
{
    void Publish(string routingKey, string type, string jsonBody, Guid messageId);
}

public sealed class RabbitMqEventPublisher(RabbitMqConnection connection) : IEventPublisher
{
    public void Publish(string routingKey, string type, string jsonBody, Guid messageId)
    {
        using var channel = connection.CreateChannel();
        channel.ConfirmSelect();
        var props = channel.CreateBasicProperties();
        props.Persistent = true;
        props.ContentType = "application/json";
        props.Type = type;
        props.MessageId = messageId.ToString();
        channel.BasicPublish(MiniErp.Contracts.Messaging.Exchange, routingKey, mandatory: false, props, Encoding.UTF8.GetBytes(jsonBody));
        channel.WaitForConfirmsOrDie(TimeSpan.FromSeconds(5));
    }
}
