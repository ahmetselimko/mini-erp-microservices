using System.Text.Json;
using Inventory.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Distributed;
using MiniErp.Contracts;

namespace Inventory.Api.Services;

/// <summary>
/// Caches the item master and BOM snapshot in Redis (cache-aside).
/// Every write to items or BOM lines calls <see cref="InvalidateAsync"/>.
/// </summary>
public class MasterDataCache(InventoryDbContext db, IDistributedCache cache, ILogger<MasterDataCache> log)
{
    public const string Key = "inventory:master-data:v1";
    private static readonly DistributedCacheEntryOptions Ttl = new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10) };

    public async Task<ItemMasterSnapshot> GetAsync(CancellationToken ct)
    {
        try
        {
            var cached = await cache.GetStringAsync(Key, ct);
            if (cached is not null)
                return JsonSerializer.Deserialize<ItemMasterSnapshot>(cached)!;
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "Cache read failed; falling back to the database.");
        }

        var snapshot = await LoadAsync(ct);
        try { await cache.SetStringAsync(Key, JsonSerializer.Serialize(snapshot), Ttl, ct); }
        catch (Exception ex) { log.LogWarning(ex, "Cache write failed."); }
        return snapshot;
    }

    public async Task InvalidateAsync(CancellationToken ct)
    {
        try { await cache.RemoveAsync(Key, ct); }
        catch (Exception ex) { log.LogWarning(ex, "Cache invalidation failed."); }
    }

    private async Task<ItemMasterSnapshot> LoadAsync(CancellationToken ct)
    {
        var items = await db.Items.AsNoTracking().OrderBy(i => i.Code).Select(i => i.ToDto()).ToListAsync(ct);
        var lines = await db.BomLines.AsNoTracking()
            .Select(l => new BomLineDto(l.Id, l.ParentItemId, l.ChildItemId, l.QuantityPer))
            .ToListAsync(ct);
        return new ItemMasterSnapshot(items, lines);
    }
}
