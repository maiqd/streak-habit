using System.Text;
using System.Text.Json;
using Streak.Modules.Reminders;

namespace Streak.Api.Tests;

public sealed class ReminderMessagesTests
{
    static readonly DateTime Evening = new(2026, 12, 22, 20, 0, 0);

    static JsonElement Notification(PushText text) => JsonDocument.Parse(text.Json).RootElement.GetProperty("notification");

    [Theory]
    [InlineData("1 habit left today", "Read", "Read")]
    [InlineData("2 habits left today", "Read and Stretch", "Read", "Stretch")]
    [InlineData("3 habits left today", "Read, Stretch and Walk", "Read", "Stretch", "Walk")]
    [InlineData("4 habits left today", "Read, Stretch, Walk and 1 more", "Read", "Stretch", "Walk", "Cook")]
    [InlineData("5 habits left today", "Read, Stretch, Walk and 2 more", "Read", "Stretch", "Walk", "Cook", "Draw")]
    public void Daily_names_what_is_left(string title, string body, params string[] names)
    {
        var notification = Notification(ReminderMessages.Daily(names, Evening));

        Assert.Equal(title, notification.GetProperty("title").GetString());
        Assert.Equal(body, notification.GetProperty("body").GetString());
        Assert.Equal(names.Length, notification.GetProperty("data").GetProperty("left").GetInt32());
    }

    [Fact]
    public void Message_uses_the_declarative_format_and_still_reaches_the_worker()
    {
        var root = JsonDocument.Parse(ReminderMessages.Daily(["Read"], Evening).Json).RootElement;

        Assert.Equal(8030, root.GetProperty("web_push").GetInt32());
        Assert.True(root.GetProperty("mutable").GetBoolean());
        Assert.Equal("https://habit.datmai.net/", root.GetProperty("notification").GetProperty("navigate").GetString());
    }

    [Fact]
    public void Daily_expires_at_local_midnight() =>
        Assert.Equal(TimeSpan.FromHours(4), ReminderMessages.Daily(["Read"], Evening).TimeToLive);

    [Fact]
    public void Longest_possible_message_fits_the_4_KB_push_limit()
    {
        var name = string.Concat(Enumerable.Repeat("ệ", 60));
        Assert.True(Encoding.UTF8.GetByteCount(ReminderMessages.Daily([name, name, name, name], Evening).Json) < 3000);
    }

    [Fact]
    public void Confirmation_says_the_time_and_carries_no_count()
    {
        var notification = Notification(ReminderMessages.Confirmation(new(7, 5)));

        Assert.Equal("Reminders are on", notification.GetProperty("title").GetString());
        Assert.Contains("07:05", notification.GetProperty("body").GetString());
        Assert.False(notification.TryGetProperty("data", out _));
    }
}
