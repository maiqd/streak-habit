using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Streak.Modules.Identity;

namespace Streak.Modules.Reminders;

public sealed record PushText(string Json, TimeSpan TimeToLive);

/// <summary>
/// Declarative Web Push (https://webkit.org/?p=16535), which iOS can show without the service worker.
/// "mutable" still hands it to the worker first, which sets the icon number.
/// </summary>
public static class ReminderMessages
{
    const int DeclarativeWebPush = 8030;
    const int MaxNames = 3;
    static readonly TimeSpan ConfirmationTimeToLive = TimeSpan.FromMinutes(5);

    // Push payloads are limited to 4 KB, and the default encoder writes non-ASCII letters as six bytes each.
    static readonly JsonSerializerOptions Json = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static PushText Daily(IReadOnlyList<string> names, DateTime local) => new(
        Serialize($"{names.Count} {(names.Count == 1 ? "habit" : "habits")} left today", List(names), "daily-reminder",
            new { left = names.Count }),
        TimeSpan.FromDays(1) - local.TimeOfDay);

    public static PushText Confirmation(TimeOnly time) => new(
        Serialize("Reminders are on",
            $"You'll hear from Streak at {time.ToString(ReminderConstants.TimeFormat, CultureInfo.InvariantCulture)} if habits are unfinished.",
            "reminder-setup", null),
        ConfirmationTimeToLive);

    static string List(IReadOnlyList<string> names) => names.Count switch
    {
        1 => names[0],
        <= MaxNames => $"{string.Join(", ", names.Take(names.Count - 1))} and {names[^1]}",
        _ => $"{string.Join(", ", names.Take(MaxNames))} and {names.Count - MaxNames} more",
    };

    static string Serialize(string title, string body, string tag, object? data) => JsonSerializer.Serialize(new
    {
        web_push = DeclarativeWebPush,
        mutable = true,
        notification = new { title, body, tag, navigate = $"{AuthConstants.ProductionCorsOrigin}/", data },
    }, Json);
}
