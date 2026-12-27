using Microsoft.EntityFrameworkCore;
using Streak.Modules.Sync;

namespace Streak.Modules.Persistence;

public sealed class EfSyncStore(AppDbContext db) : ISyncStore
{
    public Task<long?> GetVersionAsync(string userId, CancellationToken cancellationToken) =>
        db.Users.Where(u => u.Id == userId).Select(u => (long?)u.SyncVersion).SingleOrDefaultAsync(cancellationToken);

    public async Task<SyncStateResponse?> GetStateAsync(string userId, CancellationToken cancellationToken)
    {
        // Version first: a push landing in between leaves the client with a stale version, which its next push detects.
        if (await GetVersionAsync(userId, cancellationToken) is not { } version)
            return null;

        var subjects = await db.Subjects.AsNoTracking().Include(s => s.Goals).Include(s => s.Pauses).AsSplitQuery()
            .Where(s => s.UserId == userId).ToListAsync(cancellationToken);
        var entries = await db.Entries.AsNoTracking()
            .Where(e => e.UserId == userId).ToListAsync(cancellationToken);
        return new SyncStateResponse(
            userId, version, subjects.Select(s => s.ToSync()).ToList(), entries.Select(e => e.ToSync()).ToList());
    }

    public async Task<PushResponse?> PushAsync(
        string userId, PushRequest request, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        var timeZoneId = KnownTimeZoneOrNull(request.TimeZoneId);
        var accepted = await db.Users
            .Where(u => u.Id == userId && u.SyncVersion == request.BaseVersion)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.SyncVersion, u => u.SyncVersion + 1)
                .SetProperty(u => u.TimeZoneId, u => timeZoneId ?? u.TimeZoneId), cancellationToken);
        if (accepted == 0)
            return null;

        var merge = await MergeAsync(userId, request, now, cancellationToken);
        await PurgeTombstonesAsync(userId, now, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new PushResponse(request.BaseVersion + 1, merge.ReplySubjects, merge.ReplyEntries);
    }

    async Task<MergeResult> MergeAsync(
        string userId, PushRequest request, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var subjects = await db.Subjects.Include(s => s.Goals).Include(s => s.Pauses).AsSplitQuery()
            .Where(s => s.UserId == userId).ToDictionaryAsync(s => s.Id, StringComparer.Ordinal, cancellationToken);
        var sentIds = request.Entries.Select(e => e.Id).ToList();
        var subjectIds = request.Subjects.Select(s => s.Id).Concat(request.Entries.Select(e => e.SubjectId)).Distinct().ToList();
        // A stored entry keeps its own subject even if the client names another one, so load that subject's entries too.
        // EF.Parameter sends each list as one value; a first upload can exceed SQLite's parameter limit.
        var entries = await db.Entries
            .Where(e => e.UserId == userId && (
                EF.Parameter(subjectIds).Contains(e.SubjectId) ||
                db.Entries.Any(sent => sent.UserId == userId && sent.SubjectId == e.SubjectId && EF.Parameter(sentIds).Contains(sent.Id))))
            .ToDictionaryAsync(e => e.Id, StringComparer.Ordinal, cancellationToken);

        var merge = SyncMerge.Apply(
            subjects.Values.Select(s => s.ToSync()).ToList(), entries.Values.Select(e => e.ToSync()).ToList(),
            request.Subjects, request.Entries, now);

        foreach (var changed in merge.ChangedSubjects)
        {
            if (!subjects.TryGetValue(changed.Id, out var row))
                db.Subjects.Add(row = new Subject { UserId = userId, Id = changed.Id });
            row.Apply(changed);
        }

        // Tombstones first, or reviving one entry while clearing another for the same day breaks the unique index.
        foreach (var batch in merge.ChangedEntries.GroupBy(e => e.DeletedAt is null).OrderBy(g => g.Key))
        {
            foreach (var changed in batch)
            {
                if (!entries.TryGetValue(changed.Id, out var row))
                    db.Entries.Add(row = new Entry { UserId = userId, Id = changed.Id });
                row.Apply(changed);
            }
            await db.SaveChangesAsync(cancellationToken);
        }
        await db.SaveChangesAsync(cancellationToken);
        return merge;
    }

    async Task PurgeTombstonesAsync(string userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var cutoff = now.UtcDateTime.AddDays(-SyncConstants.TombstoneDays);
        await db.Entries.Where(e => e.UserId == userId && e.DeletedAt < cutoff).ExecuteDeleteAsync(cancellationToken);
        await db.Subjects.Where(s => s.UserId == userId && s.DeletedAt < cutoff).ExecuteDeleteAsync(cancellationToken);
    }

    static string? KnownTimeZoneOrNull(string? id) =>
        id is { Length: > 0 and <= SyncConstants.MaxTimeZoneIdLength } && TimeZoneInfo.TryFindSystemTimeZoneById(id, out _)
            ? id
            : null;
}
