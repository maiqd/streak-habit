namespace Streak.Modules.Reminders;

/// <summary>Without keys, Problem says why and reminders stay off.</summary>
public sealed record PushConfiguration(PushKeys? Keys, string? Problem);
