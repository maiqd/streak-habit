namespace Streak.Modules.Persistence;

public sealed class SubjectPause
{
    public string UserId { get; set; } = "";
    public string SubjectId { get; set; } = "";
    public DateOnly StartsOn { get; set; }
    public DateOnly? EndsOn { get; set; }
}
