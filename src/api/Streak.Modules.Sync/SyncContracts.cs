namespace Streak.Modules.Sync;

public sealed record SyncGoal(DateOnly From, double? Goal);

public sealed record SyncSubject(
    string Id, string Name, SubjectType Type, string? Unit, IReadOnlyList<SyncGoal> GoalHistory, int SortOrder,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? DeletedAt);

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
