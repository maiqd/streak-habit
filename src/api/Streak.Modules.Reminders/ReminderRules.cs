using Streak.Modules.Sync;

namespace Streak.Modules.Reminders;

/// <summary>Pure rules. "Local" is the wall clock in the account's time zone.</summary>
public static class ReminderRules
{
    public static DateTime? ToLocal(DateTimeOffset now, string timeZoneId) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZoneId, out var zone) ? TimeZoneInfo.ConvertTime(now, zone).DateTime : null;

    public static bool IsDue(TimeOnly time, DateOnly? handled, DateTime local)
    {
        var late = local.TimeOfDay - time.ToTimeSpan();
        return handled != DateOnly.FromDateTime(local) && late >= TimeSpan.Zero && late < ReminderConstants.MaxLateness;
    }

    /// <summary>A new time that has already passed starts tomorrow; one still ahead may fire today.</summary>
    public static DateOnly? HandledAfterChange(TimeOnly time, DateTime local) =>
        local.TimeOfDay >= time.ToTimeSpan() ? DateOnly.FromDateTime(local) : null;

    // Same rule as "done" or "fire" in src/web/src/lib/domain/streak.ts; the shared vectors compare them.
    public static bool IsFinished(SyncSubject subject, SyncEntry? entry, DateOnly date)
    {
        if (entry is null)
            return false;
        if (entry.IsFireFilled || subject.Type == SubjectType.Check)
            return true;
        var goal = subject.GoalHistory.Where(g => g.From <= date).MaxBy(g => g.From)?.Goal;
        var value = entry.Value ?? 0;
        return goal is null ? value > 0 : value >= goal;
    }

    /// <summary>The day of resuming is not paused. A day can be both paused and finished.</summary>
    public static bool IsPaused(SyncSubject subject, DateOnly date) =>
        subject.Pauses?.Any(p => p.From <= date && (p.To is null || date < p.To)) ?? false;

    public static IReadOnlyList<string> UnfinishedNames(
        IEnumerable<SyncSubject> subjects, IEnumerable<SyncEntry> entries, DateOnly date)
    {
        var today = entries.Where(e => e.DeletedAt is null && e.Date == date).ToDictionary(e => e.SubjectId, StringComparer.Ordinal);
        return subjects.Where(s => s.DeletedAt is null && !IsPaused(s, date) && !IsFinished(s, today.GetValueOrDefault(s.Id), date))
            .OrderBy(s => s.SortOrder).Select(s => s.Name).ToList();
    }
}
