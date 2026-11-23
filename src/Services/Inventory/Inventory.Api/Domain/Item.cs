namespace Inventory.Api.Domain;

public enum ItemType { FinishedGood, SubAssembly, Component, RawMaterial }

public class Item
{
    public int Id { get; set; }
    public required string Code { get; set; }
    public required string Name { get; set; }
    public ItemType Type { get; set; }
    public string Unit { get; set; } = "pcs";
    public int LeadTimeWeeks { get; set; }
    /// <summary>0 means lot-for-lot.</summary>
    public decimal LotSize { get; set; }
    public decimal OnHand { get; set; }
    public decimal SafetyStock { get; set; }
    public uint Version { get; set; }

    public List<BomLine> Components { get; set; } = [];
}

public class BomLine
{
    public int Id { get; set; }
    public int ParentItemId { get; set; }
    public Item? Parent { get; set; }
    public int ChildItemId { get; set; }
    public Item? Child { get; set; }
    public decimal QuantityPer { get; set; }
}

public class StockMovement
{
    public long Id { get; set; }
    public int ItemId { get; set; }
    public decimal Quantity { get; set; }
    public required string Reason { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
