namespace Streak.Modules.Reminders;

public enum PushResult
{
    Sent,
    /// <summary>The push service no longer knows this device.</summary>
    Gone,
    Retry,
    Refused,
}

public interface IPushSender
{
    /// <summary>One attempt. Failures are results, not exceptions.</summary>
    Task<PushResult> SendAsync(PushDevice device, PushText text, CancellationToken cancellationToken);
}
