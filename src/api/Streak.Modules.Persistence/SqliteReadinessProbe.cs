using Streak.Modules.Platform;

namespace Streak.Modules.Persistence;

sealed class SqliteReadinessProbe : IReadinessProbe
{
    readonly AppDbContext _db;

    public SqliteReadinessProbe(AppDbContext db) => _db = db;

    public Task<bool> IsReadyAsync(CancellationToken cancellationToken = default) =>
        _db.Database.CanConnectAsync(cancellationToken);
}