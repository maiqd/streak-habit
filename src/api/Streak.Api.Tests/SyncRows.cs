using Streak.Modules.Sync;

namespace Streak.Api.Tests;

static class SyncRows
{
    public static readonly DateTimeOffset Now = new(2026, 12, 22, 10, 0, 0, TimeSpan.Zero);
    public static readonly DateOnly Day = new(2026, 12, 22);

    public static DateTimeOffset At(int hour, int minute = 0) => new(2026, 12, 22, hour, minute, 0, TimeSpan.Zero);

    public static SyncSubject Subject(string id = "s1", DateTimeOffset? updated = null, DateTimeOffset? deleted = null) =>
        new(id, "Read", SubjectType.Check, null, [], 0, At(1), updated ?? At(8), deleted);

    public static SyncEntry Entry(string id = "e1", DateTimeOffset? updated = null, DateTimeOffset? deleted = null,
        string subjectId = "s1") =>
        new(id, subjectId, Day, 1, false, At(1), updated ?? At(8), deleted);

    public static PushRequest Push(string accountId, long baseVersion, SyncSubject[]? subjects = null,
        SyncEntry[]? entries = null, string? timeZoneId = null) =>
        new(1, accountId, baseVersion, timeZoneId, subjects ?? [], entries ?? []);
}
