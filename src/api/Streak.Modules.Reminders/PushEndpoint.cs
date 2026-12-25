namespace Streak.Modules.Reminders;

/// <summary>
/// The server calls whatever address a client registers, and anyone can sign up,
/// so only the push services that browsers use are allowed.
/// </summary>
static class PushEndpoint
{
    const int AuthSecretLength = 16;
    static readonly string[] Hosts = ["fcm.googleapis.com"];
    static readonly string[] HostSuffixes = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

    public static bool IsAllowed(string? endpoint) =>
        endpoint is { Length: > 0 and <= ReminderConstants.MaxEndpointLength } &&
        Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0 &&
        (Hosts.Contains(uri.IdnHost) || HostSuffixes.Any(s => uri.IdnHost.EndsWith(s, StringComparison.Ordinal)));

    public static bool AreKeys(string? p256dh, string? auth) =>
        PushCurve.Point(p256dh) is not null && PushCurve.Decode(auth, AuthSecretLength) is not null;
}
