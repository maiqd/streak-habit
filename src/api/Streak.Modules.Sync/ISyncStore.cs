namespace Streak.Modules.Sync;

public interface ISyncStore
{
    /// <returns>Null when the user does not exist.</returns>
    Task<long?> GetVersionAsync(string userId, CancellationToken cancellationToken);

    /// <returns>Null when the user does not exist.</returns>
    Task<SyncStateResponse?> GetStateAsync(string userId, CancellationToken cancellationToken);

    /// <returns>Null when the base version is stale; nothing is written.</returns>
    Task<PushResponse?> PushAsync(string userId, PushRequest request, DateTimeOffset now, CancellationToken cancellationToken);
}
