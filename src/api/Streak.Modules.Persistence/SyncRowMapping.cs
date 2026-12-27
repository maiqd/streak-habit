using Streak.Modules.Sync;

namespace Streak.Modules.Persistence;

static class SyncRowMapping
{
    public static SyncSubject ToSync(this Subject row) => new(
        row.Id, row.Name, row.Type, row.Unit,
        row.Goals.OrderBy(g => g.EffectiveFrom).Select(g => new SyncGoal(g.EffectiveFrom, g.Goal)).ToList(),
        row.SortOrder, row.CreatedAt, row.UpdatedAt, row.DeletedAt,
        row.Pauses.OrderBy(p => p.StartsOn).Select(p => new SyncPause(p.StartsOn, p.EndsOn)).ToList());

    public static SyncEntry ToSync(this Entry row) => new(
        row.Id, row.SubjectId, row.Date, row.Value, row.IsFireFilled, row.CreatedAt, row.UpdatedAt, row.DeletedAt);

    public static void Apply(this Subject row, SyncSubject from)
    {
        row.Name = from.Name;
        row.Type = from.Type;
        row.Unit = from.Unit;
        row.SortOrder = from.SortOrder;
        row.CreatedAt = from.CreatedAt.UtcDateTime;
        row.UpdatedAt = from.UpdatedAt.UtcDateTime;
        row.DeletedAt = from.DeletedAt?.UtcDateTime;

        // Update goals in place: EF cannot remove and add the same key in one save.
        var wanted = from.GoalHistory.ToDictionary(g => g.From);
        row.Goals.RemoveAll(g => !wanted.ContainsKey(g.EffectiveFrom));
        foreach (var goal in row.Goals)
            goal.Goal = wanted[goal.EffectiveFrom].Goal;
        foreach (var goal in from.GoalHistory.Where(g => row.Goals.All(x => x.EffectiveFrom != g.From)).ToList())
            row.Goals.Add(new SubjectGoal { UserId = row.UserId, SubjectId = row.Id, EffectiveFrom = goal.From, Goal = goal.Goal });

        // Null means the sender does not know about pauses, so the stored ones stay.
        if (from.Pauses is null)
            return;
        var pauses = from.Pauses.ToDictionary(p => p.From);
        row.Pauses.RemoveAll(p => !pauses.ContainsKey(p.StartsOn));
        foreach (var pause in row.Pauses)
            pause.EndsOn = pauses[pause.StartsOn].To;
        foreach (var pause in from.Pauses.Where(p => row.Pauses.All(x => x.StartsOn != p.From)).ToList())
            row.Pauses.Add(new SubjectPause { UserId = row.UserId, SubjectId = row.Id, StartsOn = pause.From, EndsOn = pause.To });
    }

    public static void Apply(this Entry row, SyncEntry from)
    {
        row.SubjectId = from.SubjectId;
        row.Date = from.Date;
        row.Value = from.Value;
        row.IsFireFilled = from.IsFireFilled;
        row.CreatedAt = from.CreatedAt.UtcDateTime;
        row.UpdatedAt = from.UpdatedAt.UtcDateTime;
        row.DeletedAt = from.DeletedAt?.UtcDateTime;
    }
}
