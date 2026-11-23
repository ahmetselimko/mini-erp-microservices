using Microsoft.EntityFrameworkCore;

namespace Inventory.Api.Data;

/// <summary>
/// Creates the schema (and optional seed data) when the host starts,
/// retrying while the database container is still starting.
/// </summary>
public sealed class DatabaseInitialiser<TContext>(
    IServiceProvider services,
    Func<TContext, CancellationToken, Task>? seed,
    ILogger<DatabaseInitialiser<TContext>> log) : IHostedService
    where TContext : DbContext
{
    public async Task StartAsync(CancellationToken ct)
    {
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                using var scope = services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<TContext>();
                await db.Database.EnsureCreatedAsync(ct);
                if (seed is not null) await seed(db, ct);
                return;
            }
            catch (Exception ex) when (attempt < 10 && !ct.IsCancellationRequested)
            {
                log.LogWarning("Database not ready (attempt {Attempt}): {Message}", attempt, ex.Message);
                await Task.Delay(TimeSpan.FromSeconds(3), ct);
            }
        }
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}

public static class DatabaseInitialiserExtensions
{
    public static IServiceCollection AddDatabaseInitialiser<TContext>(
        this IServiceCollection services, Func<TContext, CancellationToken, Task>? seed = null)
        where TContext : DbContext
        => services.AddHostedService(sp => new DatabaseInitialiser<TContext>(
            sp, seed, sp.GetRequiredService<ILogger<DatabaseInitialiser<TContext>>>()));
}
