using Microsoft.EntityFrameworkCore;
using Planning.Api.Domain;

namespace Planning.Api.Data;

public class PlanningDbContext(DbContextOptions<PlanningDbContext> options) : DbContext(options)
{
    public DbSet<Demand> Demands => Set<Demand>();
    public DbSet<MrpRun> Runs => Set<MrpRun>();
    public DbSet<PlannedOrder> PlannedOrders => Set<PlannedOrder>();
    public DbSet<ProcessedMessage> ProcessedMessages => Set<ProcessedMessage>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Demand>(e =>
        {
            e.HasKey(x => x.OrderId);
            e.Property(x => x.OrderNumber).HasMaxLength(20);
            e.Property(x => x.ItemCode).HasMaxLength(32);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.HasIndex(x => x.IsActive);
        });
        b.Entity<MrpRun>(e =>
        {
            e.Property(x => x.Trigger).HasMaxLength(64);
            e.HasIndex(x => x.StartedAtUtc);
        });
        b.Entity<PlannedOrder>(e =>
        {
            e.Property(x => x.ItemCode).HasMaxLength(32);
            e.Property(x => x.Quantity).HasPrecision(18, 3);
            e.HasIndex(x => x.RunId);
        });
        b.Entity<ProcessedMessage>(e =>
        {
            e.HasKey(x => x.MessageKey);
            e.Property(x => x.MessageKey).HasMaxLength(128);
        });
    }
}
