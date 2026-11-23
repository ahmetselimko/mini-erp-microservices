using Inventory.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Inventory.Api.Data;

public class InventoryDbContext(DbContextOptions<InventoryDbContext> options) : DbContext(options)
{
    public DbSet<Item> Items => Set<Item>();
    public DbSet<BomLine> BomLines => Set<BomLine>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Item>(e =>
        {
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Code).HasMaxLength(32);
            e.Property(x => x.Name).HasMaxLength(128);
            e.Property(x => x.Unit).HasMaxLength(16);
            e.Property(x => x.Type).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.LotSize).HasPrecision(18, 3);
            e.Property(x => x.OnHand).HasPrecision(18, 3);
            e.Property(x => x.SafetyStock).HasPrecision(18, 3);
            // Optimistic concurrency: PostgreSQL's xmin system column.
            if (Database.IsNpgsql()) e.Property(x => x.Version).IsRowVersion();
            else e.Ignore(x => x.Version);
        });

        b.Entity<BomLine>(e =>
        {
            e.HasIndex(x => new { x.ParentItemId, x.ChildItemId }).IsUnique();
            e.Property(x => x.QuantityPer).HasPrecision(18, 4);
            e.HasOne(x => x.Parent).WithMany(x => x.Components).HasForeignKey(x => x.ParentItemId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Child).WithMany().HasForeignKey(x => x.ChildItemId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<StockMovement>(e =>
        {
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.Property(x => x.Reason).HasMaxLength(200);
            e.HasIndex(x => x.ItemId);
        });
    }
}
