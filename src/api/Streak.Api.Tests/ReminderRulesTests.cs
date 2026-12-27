using System.Text.Json;
using Streak.Modules.Reminders;
using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class ReminderRulesTests
{
    static readonly TimeOnly Eight = new(20, 0);

    static DateTime Local(int hour, int minute = 0, int day = 22) => new(2026, 12, day, hour, minute, 0);

    [Theory]
    [InlineData(19, 59, false)]
    [InlineData(20, 0, true)]
    [InlineData(21, 59, true)]
    [InlineData(22, 0, false)]
    public void Due_from_the_chosen_time_for_two_hours(int hour, int minute, bool due) =>
        Assert.Equal(due, ReminderRules.IsDue(Eight, null, Local(hour, minute)));

    [Fact]
    public void Never_due_after_midnight()
    {
        Assert.True(ReminderRules.IsDue(new(23, 30), null, Local(23, 59)));
        Assert.False(ReminderRules.IsDue(new(23, 30), null, Local(0, 10, day: 23)));
    }

    [Fact]
    public void Due_once_per_local_day()
    {
        Assert.False(ReminderRules.IsDue(Eight, Day, Local(20, 1)));
        Assert.True(ReminderRules.IsDue(Eight, Day.AddDays(-1), Local(20, 1)));
    }

    [Fact]
    public void Handled_after_a_change_only_when_the_time_has_passed()
    {
        Assert.Null(ReminderRules.HandledAfterChange(Eight, Local(19, 59)));
        Assert.Equal(Day, ReminderRules.HandledAfterChange(Eight, Local(20, 0)));
        Assert.Equal(Day, ReminderRules.HandledAfterChange(Eight, Local(23)));
    }

    [Theory]
    [InlineData("Asia/Ho_Chi_Minh", "2026-12-22T17:30:00Z", "2026-12-23T00:30:00")]
    [InlineData("Pacific/Kiritimati", "2026-12-22T10:00:00Z", "2026-12-23T00:00:00")]
    [InlineData("Pacific/Pago_Pago", "2026-12-22T10:00:00Z", "2026-12-21T23:00:00")]
    public void Local_time_follows_the_zone(string zone, string utc, string local) =>
        Assert.Equal(DateTime.Parse(local), ReminderRules.ToLocal(DateTimeOffset.Parse(utc), zone));

    [Fact]
    public void Unknown_zone_has_no_local_time() => Assert.Null(ReminderRules.ToLocal(Now, "Mars/Olympus"));

    [Fact]
    public void A_skipped_hour_still_sends()
    {
        // New York jumps from 02:00 to 03:00 on 2026-03-08, so 02:30 never happens.
        var local = ReminderRules.ToLocal(DateTimeOffset.Parse("2026-03-08T07:00:00Z"), "America/New_York")!.Value;
        Assert.Equal(3, local.Hour);
        Assert.True(ReminderRules.IsDue(new(2, 30), null, local));
    }

    [Fact]
    public void A_repeated_hour_sends_once()
    {
        // New York repeats 01:00 to 02:00 on 2026-11-01.
        var first = ReminderRules.ToLocal(DateTimeOffset.Parse("2026-11-01T05:30:00Z"), "America/New_York")!.Value;
        var second = ReminderRules.ToLocal(DateTimeOffset.Parse("2026-11-01T06:30:00Z"), "America/New_York")!.Value;
        Assert.Equal(first, second);
        Assert.True(ReminderRules.IsDue(new(1, 30), null, first));
        Assert.False(ReminderRules.IsDue(new(1, 30), DateOnly.FromDateTime(first), second));
    }

    public static TheoryData<string> Vectors()
    {
        var names = new TheoryData<string>();
        foreach (var vector in ReadVectors())
            names.Add(vector.GetProperty("name").GetString()!);
        return names;
    }

    static List<JsonElement> ReadVectors() =>
        JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "streak.json")))
            .RootElement.EnumerateArray().ToList();

    [Theory]
    [MemberData(nameof(Vectors))]
    public void Finished_matches_the_app_on_every_shared_day(string name)
    {
        var vector = ReadVectors().Single(v => v.GetProperty("name").GetString() == name);
        var source = vector.GetProperty("subject");
        var goals = source.GetProperty("goalHistory").EnumerateArray().Select(g => new SyncGoal(
            DateOnly.Parse(g.GetProperty("from").GetString()!), NullableDouble(g.GetProperty("goal")))).ToList();
        var subject = Subject() with
        {
            Type = source.GetProperty("type").GetString() == "check" ? SubjectType.Check : SubjectType.Quantity,
            GoalHistory = goals,
            Pauses = source.TryGetProperty("pauses", out var pauses)
                ? pauses.EnumerateArray().Select(p => new SyncPause(
                    DateOnly.Parse(p.GetProperty("from").GetString()!),
                    p.GetProperty("to").GetString() is { } to ? DateOnly.Parse(to) : null)).ToList()
                : null,
        };
        var entries = vector.GetProperty("entries").EnumerateArray().ToDictionary(
            e => DateOnly.Parse(e.GetProperty("date").GetString()!),
            e => Entry() with { Value = NullableDouble(e.GetProperty("value")), IsFireFilled = e.GetProperty("isFireFilled").GetBoolean() });

        foreach (var status in vector.GetProperty("expect").GetProperty("statuses").EnumerateObject())
        {
            if (status.Value.GetString() is "before-start" or "future")
                continue;
            var date = DateOnly.Parse(status.Name);
            Assert.Equal(status.Value.GetString() is "done" or "fire",
                ReminderRules.IsFinished(subject, entries.GetValueOrDefault(date), date));
            // A done day stays done while paused, so only unfinished days tell the two apart.
            if (status.Value.GetString() is not ("done" or "fire"))
                Assert.Equal(status.Value.GetString() is "paused", ReminderRules.IsPaused(subject, date));
        }
    }

    static double? NullableDouble(JsonElement value) => value.ValueKind == JsonValueKind.Null ? null : value.GetDouble();

    [Fact]
    public void Paused_on_and_after_the_first_day_until_the_day_of_resuming()
    {
        var subject = Subject() with { Pauses = [new(Day, Day.AddDays(2)), new(Day.AddDays(5), null)] };

        Assert.Equal([false, true, true, false, false, false, true, true],
            Enumerable.Range(-1, 8).Select(n => ReminderRules.IsPaused(subject, Day.AddDays(n))));
        Assert.False(ReminderRules.IsPaused(Subject(), Day));
    }

    [Fact]
    public void Paused_habits_are_left_out()
    {
        var paused = Subject("s1") with { Pauses = [new(Day.AddDays(-3), null)] };

        Assert.Equal(["Walk"], ReminderRules.UnfinishedNames([paused, Subject("s2") with { Name = "Walk" }], [], Day));
        Assert.Empty(ReminderRules.UnfinishedNames([paused], [], Day));
    }

    [Fact]
    public void Quantity_without_a_goal_needs_more_than_zero()
    {
        var subject = Subject() with { Type = SubjectType.Quantity, GoalHistory = [new(Day.AddDays(-3), 5), new(Day, null)] };
        Assert.False(ReminderRules.IsFinished(subject, Entry() with { Value = 0 }, Day));
        Assert.True(ReminderRules.IsFinished(subject, Entry() with { Value = 0.5 }, Day));
    }

    [Fact]
    public void Unfinished_names_follow_the_app_order_and_skip_deleted_rows()
    {
        SyncSubject[] subjects =
        [
            Subject("s1") with { Name = "Walk", SortOrder = 2 },
            Subject("s2") with { Name = "Read", SortOrder = 1 },
            Subject("s3") with { Name = "Done", SortOrder = 0 },
            Subject("s4", deleted: Now) with { Name = "Gone" },
        ];
        SyncEntry[] entries =
        [
            Entry("e1", subjectId: "s3"),
            Entry("e2", subjectId: "s1", deleted: Now),
            Entry("e3", subjectId: "s2") with { Date = Day.AddDays(-1) },
        ];

        Assert.Equal(["Read", "Walk"], ReminderRules.UnfinishedNames(subjects, entries, Day));
    }
}
