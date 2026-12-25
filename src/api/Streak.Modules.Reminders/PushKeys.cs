namespace Streak.Modules.Reminders;

/// <summary>The app's VAPID pair, which identifies it to the push services.</summary>
public sealed class PushKeys
{
    public required string PublicKey { get; init; }
    public required string PrivateKey { get; init; }
    public required string Subject { get; init; }

    /// <summary>Null with a problem to log. Never throws: a bad reminder key must not stop sign-in and sync.</summary>
    public static PushKeys? TryCreate(string? publicKey, string? privateKey, string? subject, out string? problem)
    {
        problem = Problem(publicKey, privateKey, subject);
        return problem is null ? new PushKeys { PublicKey = publicKey!, PrivateKey = privateKey!, Subject = subject! } : null;
    }

    static string? Problem(string? publicKey, string? privateKey, string? subject)
    {
        if (string.IsNullOrWhiteSpace(publicKey) || string.IsNullOrWhiteSpace(privateKey) || string.IsNullOrWhiteSpace(subject))
            return "Vapid:PublicKey, Vapid:PrivateKey and Vapid:Subject are not all set.";
        if (PushCurve.Point(publicKey) is not { } point)
            return "Vapid:PublicKey is not a valid key.";
        if (!PushCurve.Matches(point, privateKey))
            return "Vapid:PrivateKey does not belong to Vapid:PublicKey.";
        if (!Uri.TryCreate(subject, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeMailto && uri.Scheme != Uri.UriSchemeHttps))
            return "Vapid:Subject must start with mailto: or https:.";
        return null;
    }
}
