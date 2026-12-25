namespace Streak.Modules.Persistence;

public sealed class ReminderSettings
{
    public string UserId { get; set; } = "";
    public TimeOnly Time { get; set; }
    /// <summary>The last local day that was checked, whether or not anything was sent.</summary>
    public DateOnly? LastHandledDate { get; set; }
}
