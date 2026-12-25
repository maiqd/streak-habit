namespace Streak.Modules.Reminders;

public sealed record ReminderStatusResponse(bool Available, string? PublicKey, string? Time);

public sealed record ReminderTimeRequest(string? Time);

public sealed record ReminderTimeResponse(string Time);

public sealed record DeviceRequest(string? Endpoint, string? P256dh, string? Auth, string? TimeZoneId, bool Confirm);

/// <summary>Sent: the push service accepted the confirmation.</summary>
public sealed record DeviceResponse(string Time, bool Sent);

public sealed record RemoveDeviceRequest(string? Endpoint);
