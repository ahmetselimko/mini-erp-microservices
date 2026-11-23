using Inventory.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Inventory.Api.Data;

/// <summary>A small bicycle factory, so the system has something to plan on first start.</summary>
public static class SeedData
{
    public static async Task EnsureSeededAsync(InventoryDbContext db, CancellationToken ct = default)
    {
        if (await db.Items.AnyAsync(ct)) return;

        Item I(string code, string name, ItemType type, int lead, decimal lot, decimal onHand, decimal safety = 0, string unit = "pcs")
            => new() { Code = code, Name = name, Type = type, LeadTimeWeeks = lead, LotSize = lot, OnHand = onHand, SafetyStock = safety, Unit = unit };

        var bike = I("BIKE-CITY", "City bicycle", ItemType.FinishedGood, 1, 0, 5);
        var frame = I("FRAME-AL", "Aluminium frame", ItemType.SubAssembly, 2, 10, 4);
        var wheel = I("WHEEL-28", "28\" wheel", ItemType.SubAssembly, 1, 20, 12, 4);
        var tube = I("TUBE-AL", "Aluminium tube", ItemType.RawMaterial, 3, 50, 40, 10, "m");
        var spoke = I("SPOKE", "Spoke", ItemType.Component, 2, 500, 300, 100);
        var rim = I("RIM-28", "28\" rim", ItemType.Component, 2, 20, 10);
        var saddle = I("SADDLE", "Saddle", ItemType.Component, 1, 0, 8);

        db.Items.AddRange(bike, frame, wheel, tube, spoke, rim, saddle);
        await db.SaveChangesAsync(ct);

        db.BomLines.AddRange(
            new BomLine { ParentItemId = bike.Id, ChildItemId = frame.Id, QuantityPer = 1 },
            new BomLine { ParentItemId = bike.Id, ChildItemId = wheel.Id, QuantityPer = 2 },
            new BomLine { ParentItemId = bike.Id, ChildItemId = saddle.Id, QuantityPer = 1 },
            new BomLine { ParentItemId = frame.Id, ChildItemId = tube.Id, QuantityPer = 2.5m },
            new BomLine { ParentItemId = wheel.Id, ChildItemId = rim.Id, QuantityPer = 1 },
            new BomLine { ParentItemId = wheel.Id, ChildItemId = spoke.Id, QuantityPer = 36 });
        await db.SaveChangesAsync(ct);
    }
}
