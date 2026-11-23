namespace MiniErp.Contracts;

public sealed record ItemDto(
    int Id,
    string Code,
    string Name,
    string Type,
    string Unit,
    int LeadTimeWeeks,
    decimal LotSize,
    decimal OnHand,
    decimal SafetyStock);

public sealed record BomLineDto(int Id, int ParentItemId, int ChildItemId, decimal QuantityPer);

/// <summary>Everything MRP needs from Inventory, in one call.</summary>
public sealed record ItemMasterSnapshot(IReadOnlyList<ItemDto> Items, IReadOnlyList<BomLineDto> BomLines);
