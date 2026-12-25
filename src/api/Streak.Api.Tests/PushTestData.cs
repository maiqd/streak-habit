using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Streak.Modules.Reminders;

namespace Streak.Api.Tests;

static class PushTestData
{
    public static (string Public, string Private) NewKeyPair()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var p = key.ExportParameters(true);
        return (WebEncoders.Base64UrlEncode([4, .. p.Q.X!, .. p.Q.Y!]), WebEncoders.Base64UrlEncode(p.D!));
    }

    public static PushDevice NewDevice(string? endpoint = null) => new(
        endpoint ?? $"https://fcm.googleapis.com/fcm/send/{Guid.NewGuid():N}",
        NewKeyPair().Public, WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(16)));

    public static PushKeys NewKeys()
    {
        var (publicKey, privateKey) = NewKeyPair();
        return PushKeys.TryCreate(publicKey, privateKey, "mailto:me@example.com", out _)!;
    }
}

/// <summary>Real clock, but every timer fires at once.</summary>
sealed class InstantTimeProvider : TimeProvider
{
    public List<TimeSpan> Delays { get; } = [];

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        lock (Delays) Delays.Add(dueTime);
        return base.CreateTimer(callback, state, TimeSpan.Zero, period);
    }
}

sealed class FakePushSender : IPushSender
{
    public List<(PushDevice Device, PushText Text)> Sent { get; } = [];
    public Func<PushDevice, PushResult> Answer { get; set; } = _ => PushResult.Sent;

    public Task<PushResult> SendAsync(PushDevice device, PushText text, CancellationToken cancellationToken)
    {
        lock (Sent) Sent.Add((device, text));
        return Task.FromResult(Answer(device));
    }
}
