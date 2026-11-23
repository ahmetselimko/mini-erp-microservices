namespace Planning.Core;

public sealed record MrpItem(int Id, string Code, int LeadTimeWeeks, decimal LotSize, decimal OnHand, decimal SafetyStock);

public sealed record MrpBomLine(int ParentItemId, int ChildItemId, decimal QuantityPer);

/// <summary>Independent demand, e.g. a sales order line.</summary>
public sealed record MrpDemand(int ItemId, decimal Quantity, DateOnly DueDate, string Source);

public sealed record MrpInput(
    IReadOnlyList<MrpItem> Items,
    IReadOnlyList<MrpBomLine> BomLines,
    IReadOnlyList<MrpDemand> Demands,
    DateOnly PlanningStart,
    int HorizonWeeks);

public sealed record PlannedOrderProposal(
    int ItemId,
    string ItemCode,
    decimal Quantity,
    int ReleaseWeek,
    int DueWeek,
    DateOnly ReleaseDate,
    DateOnly DueDate,
    bool IsLate);

/// <summary>The classic MRP table for one item, one value per weekly bucket.</summary>
public sealed record MrpRecord(
    int ItemId,
    string ItemCode,
    int LowLevelCode,
    decimal[] GrossRequirements,
    decimal[] ProjectedAvailable,
    decimal[] NetRequirements,
    decimal[] PlannedReceipts,
    decimal[] PlannedReleases);

public sealed record MrpResult(
    DateOnly PlanningStart,
    int HorizonWeeks,
    IReadOnlyList<MrpRecord> Records,
    IReadOnlyList<PlannedOrderProposal> PlannedOrders,
    IReadOnlyList<string> Warnings);

public sealed class BomCycleException(string message) : Exception(message);
