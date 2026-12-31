using System.ComponentModel.DataAnnotations;
using Inventory.Api.Domain;

namespace Inventory.Api.Controllers;

public sealed record UpsertItemRequest(
    [Required, StringLength(32, MinimumLength = 2)] string Code,
    [Required, StringLength(128)] string Name,
    ItemType Type,
    [StringLength(16)] string? Unit,
    [Range(0, 52)] int LeadTimeWeeks,
    [Range(0d, 1e6)] decimal LotSize,
    [Range(0d, 1e9)] decimal OnHand,
    [Range(0d, 1e9)] decimal SafetyStock);

public sealed record AdjustStockRequest(
    [Range(-1e9, 1e9)] decimal Quantity,
    [Required, StringLength(200)] string Reason);

public sealed record AddBomLineRequest(
    [Range(1, int.MaxValue)] int ChildItemId,
    [Range(0.0001, 1_000_000)] decimal QuantityPer);

public sealed record BomLineView(int Id, int ChildItemId, string ChildCode, string ChildName, decimal QuantityPer, string Unit);
