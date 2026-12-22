using Streak.Modules.Sync;

namespace Streak.Modules.Persistence;

static class SyncRowMapping
{
    public static SyncSubject ToSync(this Subject row) => new(
        row.Id, row.Name, row.Type, row.Unit,
        row.Goals.OrderBy(g => g.EffectiveFrom).Select(g => new SyncGoal(g.EffectiveFrom, g.Goal)).ToList(),
        row.SortOrder, row.CreatedAt, row.UpdatedAt, row.DeletedAt);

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
