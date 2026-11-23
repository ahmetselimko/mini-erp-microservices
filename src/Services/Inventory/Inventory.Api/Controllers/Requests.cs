using System.ComponentModel.DataAnnotations;
using Inventory.Api.Domain;

namespace Inventory.Api.Controllers;

public sealed record UpsertItemRequest(
    [property: Required, StringLength(32, MinimumLength = 2)] string Code,
    [property: Required, StringLength(128)] string Name,
    ItemType Type,
    [property: StringLength(16)] string? Unit,
    [property: Range(0, 52)] int LeadTimeWeeks,
    [property: Range(0d, 1e6)] decimal LotSize,
    [property: Range(0d, 1e9)] decimal OnHand,
    [property: Range(0d, 1e9)] decimal SafetyStock);

public sealed record AdjustStockRequest(
    [property: Range(-1e9, 1e9)] decimal Quantity,
    [property: Required, StringLength(200)] string Reason);

public sealed record AddBomLineRequest(
    [property: Range(1, int.MaxValue)] int ChildItemId,
    [property: Range(0.0001, 1_000_000)] decimal QuantityPer);

public sealed record BomLineView(int Id, int ChildItemId, string ChildCode, string ChildName, decimal QuantityPer, string Unit);
