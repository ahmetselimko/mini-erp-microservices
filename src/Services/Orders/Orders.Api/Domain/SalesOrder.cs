namespace Orders.Api.Domain;

public enum OrderStatus { Confirmed, Cancelled, Shipped }

public class SalesOrder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string OrderNumber { get; set; }
    public required string CustomerName { get; set; }
    public int ItemId { get; set; }
    public required string ItemCode { get; set; }
    public decimal Quantity { get; set; }
    public DateOnly DueDate { get; set; }
    public OrderStatus Status { get; set; } = OrderStatus.Confirmed;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}

/// <summary>
/// Transactional outbox: the event is saved in the same transaction as the order,
/// then a background worker publishes it. No event is lost if RabbitMQ is down.
/// </summary>
public class OutboxMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Type { get; set; }
    public required string RoutingKey { get; set; }
    public required string Payload { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? PublishedAtUtc { get; set; }
    public int Attempts { get; set; }
    public string? LastError { get; set; }
}
