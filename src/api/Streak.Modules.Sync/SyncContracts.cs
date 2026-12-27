namespace Streak.Modules.Sync;

public sealed record SyncGoal(DateOnly From, double? Goal);

/// <param name="From">First paused day.</param>
/// <param name="To">The day of resuming, which is not paused. Null while the pause is running.</param>
public sealed record SyncPause(DateOnly From, DateOnly? To);

/// <param name="Pauses">Null when the sender does not know about pauses; the stored ones are then kept.</param>
public sealed record SyncSubject(
    string Id, string Name, SubjectType Type, string? Unit, IReadOnlyList<SyncGoal> GoalHistory, int SortOrder,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? DeletedAt, IReadOnlyList<SyncPause>? Pauses = null);

public sealed record SyncEntry(
    string Id, string SubjectId, DateOnly Date, double? Value, bool IsFireFilled,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? DeletedAt);

public sealed record PushRequest(
    int SchemaVersion, string AccountId, long BaseVersion, string? TimeZoneId,
    IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);

public sealed record PushResponse(
    long SyncVersion, IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);

public sealed record SyncStateResponse(
    string AccountId, long SyncVersion, IReadOnlyList<SyncSubject> Subjects, IReadOnlyList<SyncEntry> Entries);
