namespace Streak.Modules.Persistence;

public sealed class SubjectGoal
{
    public string UserId { get; set; } = "";
    public string SubjectId { get; set; } = "";
    public DateOnly EffectiveFrom { get; set; }
    public double? Goal { get; set; }
}
