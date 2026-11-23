namespace MiniErp.Contracts;

/// <summary>Published by Orders when a sales order is confirmed.</summary>
public sealed record OrderPlaced(
    Guid OrderId,
    string OrderNumber,
    int ItemId,
    string ItemCode,
    decimal Quantity,
    DateOnly DueDate,
    DateTime OccurredAtUtc);

/// <summary>Published by Orders when a sales order is cancelled.</summary>
public sealed record OrderCancelled(Guid OrderId, DateTime OccurredAtUtc);

/// <summary>Names shared by publishers and consumers on the message broker.</summary>
public static class Messaging
{
    public const string Exchange = "minierp.events";
    public const string OrderPlacedKey = "orders.placed";
    public const string OrderCancelledKey = "orders.cancelled";
    public const string PlanningQueue = "planning.order-events";
}
