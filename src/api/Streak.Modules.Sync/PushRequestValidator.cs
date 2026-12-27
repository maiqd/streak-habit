using FluentValidation;

namespace Streak.Modules.Sync;

public sealed class PushRequestValidator : AbstractValidator<PushRequest>
{
    public PushRequestValidator()
    {
        // Row rules assume non-null rows, and an unknown schema makes every other message misleading.
        ClassLevelCascadeMode = CascadeMode.Stop;

        RuleFor(x => x.SchemaVersion).Equal(SyncConstants.SchemaVersion).WithMessage(SyncConstants.UnsupportedSchema);
        RuleFor(x => x.Subjects).Must(NoNulls).WithMessage(SyncConstants.MissingLists);
        RuleFor(x => x.Entries).Must(NoNulls).WithMessage(SyncConstants.MissingLists);
        RuleForEach(x => x.Subjects).SetValidator(new SyncSubjectValidator());
        RuleForEach(x => x.Entries).SetValidator(new SyncEntryValidator());
        RuleFor(x => x.Subjects).Must(rows => Unique(rows.Select(r => r.Id))).WithMessage(SyncConstants.DuplicateIds);
        RuleFor(x => x.Entries).Must(rows => Unique(rows.Select(r => r.Id))).WithMessage(SyncConstants.DuplicateIds);
    }

    static bool NoNulls<T>(IReadOnlyList<T>? rows) where T : class => rows is not null && rows.All(r => r is not null);

    static bool Unique(IEnumerable<string> ids) => ids.GroupBy(id => id, StringComparer.Ordinal).All(g => g.Count() == 1);
}

public sealed class SyncSubjectValidator : AbstractValidator<SyncSubject>
{
    public SyncSubjectValidator()
    {
        RuleFor(x => x.Id).Must(RowRules.IsId).WithMessage(SyncConstants.InvalidId);
        RuleFor(x => x.Name).Must(n => n is { Length: <= SyncConstants.MaxNameLength }).WithMessage(SyncConstants.InvalidName);
        RuleFor(x => x.Unit).MaximumLength(SyncConstants.MaxUnitLength).WithMessage(SyncConstants.InvalidUnit);
        RuleFor(x => x.Type).IsInEnum().WithMessage(SyncConstants.InvalidType);
        RuleFor(x => x.CreatedAt).Must(RowRules.IsTimestamp).WithMessage(SyncConstants.InvalidDate);
        RuleFor(x => x.UpdatedAt).Must(RowRules.IsTimestamp).WithMessage(SyncConstants.InvalidDate);
        RuleFor(x => x.GoalHistory).Must(AreGoals).WithMessage(SyncConstants.InvalidGoal);
        RuleFor(x => x.Pauses).Must(ArePauses).WithMessage(SyncConstants.InvalidPause);
    }

    static bool AreGoals(IReadOnlyList<SyncGoal>? goals) =>
        goals is not null &&
        goals.All(g => g is not null && g.From >= SyncConstants.MinDate && (g.Goal is null or > 0)) &&
        goals.Select(g => g.From).Distinct().Count() == goals.Count;

    static bool ArePauses(IReadOnlyList<SyncPause>? pauses) =>
        pauses is null ||
        pauses.All(p => p is not null && p.From >= SyncConstants.MinDate && (p.To is null || p.To > p.From)) &&
        pauses.Select(p => p.From).Distinct().Count() == pauses.Count;
}

public sealed class SyncEntryValidator : AbstractValidator<SyncEntry>
{
    public SyncEntryValidator()
    {
        RuleFor(x => x.Id).Must(RowRules.IsId).WithMessage(SyncConstants.InvalidId);
        RuleFor(x => x.SubjectId).Must(RowRules.IsId).WithMessage(SyncConstants.InvalidId);
        RuleFor(x => x.Date).GreaterThanOrEqualTo(SyncConstants.MinDate).WithMessage(SyncConstants.InvalidDate);
        RuleFor(x => x.CreatedAt).Must(RowRules.IsTimestamp).WithMessage(SyncConstants.InvalidDate);
        RuleFor(x => x.UpdatedAt).Must(RowRules.IsTimestamp).WithMessage(SyncConstants.InvalidDate);
        RuleFor(x => x.Value).Must(v => v is null or (>= 0 and <= SyncConstants.MaxValue)).WithMessage(SyncConstants.InvalidValue);
    }
}

static class RowRules
{
    // The device checks its local date, so UTC may be up to a day earlier.
    static readonly DateTimeOffset MinTimestamp = new(1999, 12, 31, 0, 0, 0, TimeSpan.Zero);

    public static bool IsId(string? id) => id is { Length: >= 1 and <= SyncConstants.MaxIdLength };

    public static bool IsTimestamp(DateTimeOffset value) => value >= MinTimestamp;
}
