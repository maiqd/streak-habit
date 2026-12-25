namespace Streak.Modules.Reminders;

public sealed record PushDevice(string Endpoint, string P256dh, string Auth);

public sealed record ReminderAccount(string UserId, TimeOnly Time, DateOnly? Handled, string TimeZoneId);

public interface IReminderStore
{
    Task<TimeOnly?> GetTimeAsync(string userId, CancellationToken cancellationToken);

    /// <summary>False when the user no longer exists.</summary>
    Task<bool> SetTimeAsync(string userId, TimeOnly time, DateTimeOffset now, CancellationToken cancellationToken);

    /// <summary>Adds or refreshes a device and returns the account's time, or null when the user no longer exists.</summary>
    Task<TimeOnly?> SaveDeviceAsync(
        string userId, PushDevice device, string timeZoneId, DateTimeOffset now, CancellationToken cancellationToken);

    Task RemoveDeviceAsync(string userId, string endpoint, CancellationToken cancellationToken);

    /// <summary>For an endpoint its push service no longer knows.</summary>
    Task DropDeviceAsync(string endpoint, CancellationToken cancellationToken);

    /// <summary>Accounts with a time, a time zone and at least one device.</summary>
    Task<IReadOnlyList<ReminderAccount>> GetAccountsAsync(CancellationToken cancellationToken);

    /// <summary>Marks the day as handled. Only one caller gets true, and nobody does if the time changed meanwhile.</summary>
    Task<bool> ClaimAsync(ReminderAccount account, DateOnly date, CancellationToken cancellationToken);

    Task<IReadOnlyList<string>> GetUnfinishedAsync(string userId, DateOnly date, CancellationToken cancellationToken);
    Task<IReadOnlyList<PushDevice>> GetDevicesAsync(string userId, CancellationToken cancellationToken);
}
