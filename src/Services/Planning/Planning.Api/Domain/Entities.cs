namespace Planning.Api.Domain;

/// <summary>Local copy of open sales-order demand, built from Orders events.</summary>
public class Demand
{
    public Guid OrderId { get; set; }
    public required string OrderNumber { get; set; }
    public int ItemId { get; set; }
    public required string ItemCode { get; set; }
    public decimal Quantity { get; set; }
    public DateOnly DueDate { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}

public class MrpRun
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public required string Trigger { get; set; }
    public DateOnly PlanningStart { get; set; }
    public int HorizonWeeks { get; set; }
    public int DemandCount { get; set; }
    public int PlannedOrderCount { get; set; }
    public int LateOrderCount { get; set; }
    public long DurationMs { get; set; }
    public List<string> Warnings { get; set; } = [];
}

public class PlannedOrder
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RunId { get; set; }
    public int ItemId { get; set; }
    public required string ItemCode { get; set; }
    public decimal Quantity { get; set; }
    public DateOnly ReleaseDate { get; set; }
    public DateOnly DueDate { get; set; }
    public bool IsLate { get; set; }
}

/// <summary>Remembers processed message ids so redelivered events are ignored (idempotent consumer).</summary>
public class ProcessedMessage
{
    public required string MessageKey { get; set; }
    public DateTime ProcessedAtUtc { get; set; } = DateTime.UtcNow;
}
