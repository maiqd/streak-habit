namespace Streak.Modules.Sync;

/// <param name="ChangedSubjects">Rows to write.</param>
/// <param name="ChangedEntries">Rows to write.</param>
/// <param name="ReplySubjects">Rows the client must take over because they differ from what it sent.</param>
/// <param name="ReplyEntries">Rows the client must take over because they differ from what it sent.</param>
public sealed record MergeResult(
    IReadOnlyList<SyncSubject> ChangedSubjects, IReadOnlyList<SyncEntry> ChangedEntries,
    IReadOnlyList<SyncSubject> ReplySubjects, IReadOnlyList<SyncEntry> ReplyEntries);

public static class SyncMerge
{
    /// <summary>Merges pushed rows into stored ones. Stored entries must include every entry of each pushed subject.</summary>
    public static MergeResult Apply(
        IReadOnlyList<SyncSubject> storedSubjects, IReadOnlyList<SyncEntry> storedEntries,
        IReadOnlyList<SyncSubject> sentSubjects, IReadOnlyList<SyncEntry> sentEntries, DateTimeOffset now)
    {
        now = TruncateToMilliseconds(now);
        var subjectsBefore = storedSubjects.ToDictionary(s => s.Id, StringComparer.Ordinal);
        var entriesBefore = storedEntries.ToDictionary(e => e.Id, StringComparer.Ordinal);
        var subjects = new Dictionary<string, SyncSubject>(subjectsBefore, StringComparer.Ordinal);
        var entries = new Dictionary<string, SyncEntry>(entriesBefore, StringComparer.Ordinal);

        foreach (var sent in sentSubjects)
            MergeSubject(subjects, sent, now);
        foreach (var sent in sentEntries)
            MergeEntry(subjects, entries, sent, now);

        TombstoneEntriesOfDeletedSubjects(subjects, entries, now);
        KeepOneLiveEntryPerDay(entries, now);

        var changedSubjects = subjects.Values
            .Where(s => !subjectsBefore.TryGetValue(s.Id, out var before) || !Same(before, s)).ToList();
        var changedEntries = entries.Values
            .Where(e => !entriesBefore.TryGetValue(e.Id, out var before) || before != e).ToList();

        return new MergeResult(
            changedSubjects, changedEntries,
            Reply(sentSubjects, subjects, changedSubjects, s => s.Id, Same),
            Reply(sentEntries, entries, changedEntries, e => e.Id, (a, b) => a == b));
    }

    static void MergeSubject(Dictionary<string, SyncSubject> subjects, SyncSubject sent, DateTimeOffset now)
    {
        // A device with a fast clock must not win forever.
        var incoming = sent with { UpdatedAt = Cap(sent.UpdatedAt, now), DeletedAt = Cap(sent.DeletedAt, now) };
        if (!subjects.TryGetValue(sent.Id, out var stored))
            subjects[sent.Id] = incoming with { Pauses = incoming.Pauses ?? [] };
        else if (stored.DeletedAt is null && incoming.UpdatedAt > stored.UpdatedAt)
            subjects[sent.Id] = incoming with
            {
                Type = stored.Type,
                CreatedAt = stored.CreatedAt,
                Pauses = incoming.Pauses ?? stored.Pauses ?? [],
            };
    }

    static void MergeEntry(
        Dictionary<string, SyncSubject> subjects, Dictionary<string, SyncEntry> entries, SyncEntry sent, DateTimeOffset now)
    {
        var incoming = sent with { UpdatedAt = Cap(sent.UpdatedAt, now), DeletedAt = Cap(sent.DeletedAt, now) };
        if (entries.TryGetValue(sent.Id, out var stored))
        {
            if (incoming.UpdatedAt > stored.UpdatedAt)
                entries[sent.Id] = incoming with { SubjectId = stored.SubjectId, Date = stored.Date, CreatedAt = stored.CreatedAt };
        }
        else if (subjects.TryGetValue(sent.SubjectId, out var subject) && subject.DeletedAt is null)
        {
            entries[sent.Id] = incoming;
        }
    }

    static void TombstoneEntriesOfDeletedSubjects(
        Dictionary<string, SyncSubject> subjects, Dictionary<string, SyncEntry> entries, DateTimeOffset now)
    {
        foreach (var entry in entries.Values.Where(e => e.DeletedAt is null).ToList())
            if (subjects.TryGetValue(entry.SubjectId, out var subject) && subject.DeletedAt is not null)
                entries[entry.Id] = Tombstone(entry, now);
    }

    // Same winner as the client: newest, then larger id in ordinal order.
    static void KeepOneLiveEntryPerDay(Dictionary<string, SyncEntry> entries, DateTimeOffset now)
    {
        var losers = entries.Values
            .Where(e => e.DeletedAt is null)
            .GroupBy(e => (e.SubjectId, e.Date))
            .SelectMany(day => day
                .OrderByDescending(e => e.UpdatedAt)
                .ThenByDescending(e => e.Id, StringComparer.Ordinal)
                .Skip(1))
            .ToList();
        foreach (var loser in losers)
            entries[loser.Id] = Tombstone(loser, now);
    }

    static List<T> Reply<T>(
        IReadOnlyList<T> sent, Dictionary<string, T> final, List<T> changed, Func<T, string> id, Func<T, T, bool> same)
    {
        var sentIds = sent.Select(id).ToHashSet(StringComparer.Ordinal);
        return sent
            .Where(row => final.TryGetValue(id(row), out var result) && !same(row, result))
            .Select(row => final[id(row)])
            .Concat(changed.Where(row => !sentIds.Contains(id(row))))
            .ToList();
    }

    static bool Same(SyncSubject a, SyncSubject b) =>
        a with { GoalHistory = b.GoalHistory, Pauses = b.Pauses } == b &&
        (a.Pauses ?? []).OrderBy(p => p.From).SequenceEqual((b.Pauses ?? []).OrderBy(p => p.From)) &&
        a.GoalHistory.OrderBy(g => g.From).SequenceEqual(b.GoalHistory.OrderBy(g => g.From));

    static SyncEntry Tombstone(SyncEntry entry, DateTimeOffset now) => entry with { DeletedAt = now, UpdatedAt = now };

    static DateTimeOffset Cap(DateTimeOffset value, DateTimeOffset now) => value > now ? now : value;

    static DateTimeOffset? Cap(DateTimeOffset? value, DateTimeOffset now) => value is { } v ? Cap(v, now) : null;

    // JavaScript dates keep milliseconds only.
    static DateTimeOffset TruncateToMilliseconds(DateTimeOffset value) =>
        DateTimeOffset.FromUnixTimeMilliseconds(value.ToUnixTimeMilliseconds());
}
