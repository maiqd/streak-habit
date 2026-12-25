namespace Streak.Modules.Reminders;

public static class ReminderConstants
{
    public const string TimeFormat = "HH:mm";
    public static readonly TimeOnly DefaultTime = new(20, 0);
    public static readonly TimeSpan MaxLateness = TimeSpan.FromHours(2);
    public const int MaxDevices = 10;
    public const int MaxEndpointLength = 2048;
    public const string Topic = "daily-reminder";
}
