using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class SyncMergeTests
{
    static MergeResult Apply(SyncSubject[] stored, SyncEntry[] storedEntries, SyncSubject[] sent, SyncEntry[] sentEntries) =>
        SyncMerge.Apply(stored, storedEntries, sent, sentEntries, Now);

    [Fact]
    public void New_rows_are_inserted_and_not_echoed()
    {
        var r = Apply([], [], [Subject()], [Entry()]);

        Assert.Equal("s1", Assert.Single(r.ChangedSubjects).Id);
        Assert.Equal("e1", Assert.Single(r.ChangedEntries).Id);
        Assert.Empty(r.ReplySubjects);
        Assert.Empty(r.ReplyEntries);
    }

    [Fact]
    public void Newer_wins()
    {
        var r = Apply([Subject()], [Entry()],
            [Subject(updated: At(9)) with { Name = "New" }], [Entry(updated: At(9)) with { Value = 2 }]);

        Assert.Equal("New", Assert.Single(r.ChangedSubjects).Name);
        Assert.Equal(2, Assert.Single(r.ChangedEntries).Value);
        Assert.Empty(r.ReplySubjects);
        Assert.Empty(r.ReplyEntries);
    }

    [Theory]
    [InlineData(7)]
    [InlineData(8)]
    public void Older_and_equal_lose_and_get_the_stored_row_back(int hour)
    {
        var r = Apply([Subject()], [Entry()],
            [Subject(updated: At(hour)) with { Name = "Old" }], [Entry(updated: At(hour)) with { Value = 2 }]);

        Assert.Empty(r.ChangedSubjects);
        Assert.Empty(r.ChangedEntries);
        Assert.Equal("Read", Assert.Single(r.ReplySubjects).Name);
        Assert.Equal(1, Assert.Single(r.ReplyEntries).Value);
    }

    [Fact]
    public void Missing_pauses_keep_the_stored_ones()
    {
        // An app opened before pauses existed renames a paused habit.
        var r = Apply([Subject() with { Pauses = [new(Day, null)] }], [], [Subject(updated: At(9)) with { Name = "New" }], []);

        var stored = Assert.Single(r.ChangedSubjects);
        Assert.Equal("New", stored.Name);
        Assert.Equal(new SyncPause(Day, null), Assert.Single(stored.Pauses!));
        Assert.Same(stored, Assert.Single(r.ReplySubjects));
    }

    [Fact]
    public void An_empty_list_clears_pauses()
    {
        var r = Apply([Subject() with { Pauses = [new(Day, null)] }], [], [Subject(updated: At(9)) with { Pauses = [] }], []);

        Assert.Empty(Assert.Single(r.ChangedSubjects).Pauses!);
        Assert.Empty(r.ReplySubjects);
    }

    [Fact]
    public void Pauses_follow_the_newer_row()
    {
        var newer = Apply([Subject() with { Pauses = [new(Day, null)] }], [],
            [Subject(updated: At(9)) with { Pauses = [new(Day, Day.AddDays(2))] }], []);
        var older = Apply([Subject() with { Pauses = [new(Day, null)] }], [], [Subject(updated: At(7)) with { Pauses = [] }], []);

        Assert.Equal(Day.AddDays(2), Assert.Single(Assert.Single(newer.ChangedSubjects).Pauses!).To);
        Assert.Empty(older.ChangedSubjects);
        Assert.Null(Assert.Single(Assert.Single(older.ReplySubjects).Pauses!).To);
    }

    [Fact]
    public void A_new_row_without_pauses_is_not_echoed()
    {
        var r = Apply([], [], [Subject()], []);

        Assert.Empty(Assert.Single(r.ChangedSubjects).Pauses!);
        Assert.Empty(r.ReplySubjects);
    }

    [Fact]
    public void Deleted_subject_stays_deleted()
    {
        var r = Apply([Subject(updated: At(9), deleted: At(9))], [], [Subject(updated: At(9, 30))], []);

        Assert.Empty(r.ChangedSubjects);
        Assert.Equal(At(9), Assert.Single(r.ReplySubjects).DeletedAt);
    }

    [Fact]
    public void Deleting_a_subject_tombstones_its_entries()
    {
        var r = Apply([Subject()], [Entry("e1"), Entry("e2") with { Date = Day.AddDays(-1) }],
            [Subject(updated: At(9), deleted: At(9))], [Entry("e1", At(9), At(9))]);

        Assert.Equal(At(9), r.ChangedEntries.Single(e => e.Id == "e1").DeletedAt);
        Assert.Equal(Now, r.ChangedEntries.Single(e => e.Id == "e2").DeletedAt);
        Assert.Equal("e2", Assert.Single(r.ReplyEntries).Id);
    }

    [Fact]
    public void Entry_for_missing_or_deleted_subject_is_skipped()
    {
        var r = Apply([Subject("gone", At(9), At(9))], [], [], [Entry("e1", subjectId: "none"), Entry("e2", subjectId: "gone")]);

        Assert.Empty(r.ChangedEntries);
        Assert.Empty(r.ReplyEntries);
    }

    [Fact]
    public void Future_timestamps_are_capped()
    {
        var r = Apply([], [], [Subject()], [Entry(updated: At(11), deleted: At(11))]);

        var stored = Assert.Single(r.ChangedEntries);
        Assert.Equal(Now, stored.UpdatedAt);
        Assert.Equal(Now, stored.DeletedAt);
        Assert.Equal(stored, Assert.Single(r.ReplyEntries));
    }

    [Theory]
    [InlineData("a", 5, "b", 0, "a")]
    [InlineData("a", 0, "b", 5, "b")]
    [InlineData("a", 0, "b", 0, "b")]
    [InlineData("B", 0, "a", 0, "a")] // ordinal, as in JavaScript
    public void Same_day_keeps_newest_then_larger_id(string stored, int storedMinute, string sent, int sentMinute, string winner)
    {
        var r = Apply([Subject()], [Entry(stored, At(9, storedMinute))], [], [Entry(sent, At(9, sentMinute))]);

        var final = new[] { Entry(stored, At(9, storedMinute)) }.Where(e => r.ChangedEntries.All(c => c.Id != e.Id))
            .Concat(r.ChangedEntries).ToList();
        Assert.Equal(winner, Assert.Single(final, e => e.DeletedAt is null).Id);
        var loser = Assert.Single(final, e => e.DeletedAt is not null);
        Assert.Equal(Now, loser.DeletedAt);
        Assert.Equal(Now, loser.UpdatedAt);
        Assert.Contains(r.ReplyEntries, e => e.Id == loser.Id);
    }

    [Fact]
    public void Type_subject_and_date_are_fixed_after_insert()
    {
        var r = Apply([Subject(), Subject("s2")], [Entry()],
            [Subject(updated: At(9)) with { Type = SubjectType.Quantity }],
            [Entry(updated: At(9), subjectId: "s2") with { Date = Day.AddDays(-1), Value = 3 }]);

        Assert.Equal(SubjectType.Check, Assert.Single(r.ChangedSubjects).Type);
        var entry = Assert.Single(r.ChangedEntries);
        Assert.Equal(("s1", Day, 3d), (entry.SubjectId, entry.Date, entry.Value));
    }

    [Fact]
    public void Goal_history_is_replaced_as_a_set()
    {
        SyncGoal d1 = new(Day, 1), d2 = new(Day.AddDays(1), 2);
        var r = Apply([Subject() with { GoalHistory = [d1, d2] }], [],
            [Subject(updated: At(9)) with { GoalHistory = [d2] }], []);

        Assert.Equal([d2], Assert.Single(r.ChangedSubjects).GoalHistory);
        Assert.Empty(r.ReplySubjects);
    }

    [Fact]
    public void Equal_goal_content_in_another_order_is_not_a_difference()
    {
        SyncGoal d1 = new(Day, 1), d2 = new(Day.AddDays(1), 2);
        var r = Apply([Subject() with { GoalHistory = [d1, d2] }], [], [Subject() with { GoalHistory = [d2, d1] }], []);

        Assert.Empty(r.ReplySubjects);
    }
}
