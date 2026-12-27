using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Identity;
using Streak.Modules.Persistence;
using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class EfSyncStoreTests : IClassFixture<StreakApiFactory>
{
    readonly StreakApiFactory _factory;

    public EfSyncStoreTests(StreakApiFactory factory)
    {
        _factory = factory;
        _ = factory.CreateClient();
    }

    async Task<T> InScopeAsync<T>(Func<IServiceProvider, Task<T>> run)
    {
        using var scope = _factory.Services.CreateScope();
        return await run(scope.ServiceProvider);
    }

    Task<string> AddUserAsync() => InScopeAsync(async services =>
    {
        var db = services.GetRequiredService<AppDbContext>();
        var user = new ApplicationUser { UserName = $"{Guid.NewGuid():N}@example.com" };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user.Id;
    });

    Task<PushResponse?> PushAsync(string user, long baseVersion, SyncSubject[]? subjects = null,
        SyncEntry[]? entries = null, string? timeZoneId = null, DateTimeOffset? now = null) =>
        InScopeAsync(s => s.GetRequiredService<ISyncStore>().PushAsync(
            user, Push(user, baseVersion, subjects, entries, timeZoneId), now ?? Now, CancellationToken.None));

    async Task<SyncStateResponse> StateAsync(string user) =>
        (await InScopeAsync(s => s.GetRequiredService<ISyncStore>().GetStateAsync(user, CancellationToken.None)))!;

    [Fact]
    public async Task Push_then_get_round_trips()
    {
        var user = await AddUserAsync();
        SyncGoal[] goals = [new(Day.AddDays(-1), 2.5), new(Day, null)];
        var subject = Subject() with { Type = SubjectType.Quantity, Unit = "km", GoalHistory = goals };
        SyncEntry[] entries =
        [
            Entry("e1") with { Value = 2.55 },
            Entry("e2") with { Date = Day.AddDays(-1), Value = null, IsFireFilled = true },
            Entry("e3", At(9), At(9)),
        ];

        var push = await PushAsync(user, 0, [subject], entries);
        var state = await StateAsync(user);

        Assert.Equal(1, push!.SyncVersion);
        Assert.Empty(push.Subjects);
        Assert.Empty(push.Entries);
        Assert.Equal((user, 1L), (state.AccountId, state.SyncVersion));
        var stored = Assert.Single(state.Subjects);
        Assert.Equal(goals, stored.GoalHistory);
        Assert.Empty(stored.Pauses!);
        Assert.Equal(subject with { GoalHistory = stored.GoalHistory, Pauses = stored.Pauses }, stored);
        Assert.Equal(entries, state.Entries.OrderBy(e => e.Id));
    }

    [Fact]
    public async Task Pauses_are_stored_ended_kept_and_cleared()
    {
        var user = await AddUserAsync();
        async Task<IReadOnlyList<SyncPause>> PausesAfterAsync(long version, int hour, SyncPause[]? pauses)
        {
            Assert.NotNull(await PushAsync(user, version, [Subject(updated: At(hour)) with { Pauses = pauses, GoalHistory = [new(Day, 1), new(Day.AddDays(1), 2)] }]));
            var stored = Assert.Single((await StateAsync(user)).Subjects);
            Assert.Equal(2, stored.GoalHistory.Count);
            return stored.Pauses!;
        }
        SyncPause old = new(Day.AddDays(-9), Day.AddDays(-7)), running = new(Day, null), ended = new(Day, Day.AddDays(3));

        Assert.Equal([old, running], await PausesAfterAsync(0, 5, [running, old]));
        Assert.Equal([old, ended], await PausesAfterAsync(1, 6, [old, ended]));
        Assert.Equal([old, ended], await PausesAfterAsync(2, 7, null));
        Assert.Empty(await PausesAfterAsync(3, 8, []));
    }

    [Fact]
    public async Task Stale_base_returns_null_and_writes_nothing()
    {
        var user = await AddUserAsync();
        await PushAsync(user, 0, [Subject()]);

        Assert.Null(await PushAsync(user, 0, [Subject(updated: At(9)) with { Name = "Stale" }], timeZoneId: "Asia/Ho_Chi_Minh"));

        var state = await StateAsync(user);
        Assert.Equal(1, state.SyncVersion);
        Assert.Equal("Read", Assert.Single(state.Subjects).Name);
    }

    [Fact]
    public async Task Concurrent_pushes_accept_exactly_one()
    {
        var user = await AddUserAsync();

        var results = await Task.WhenAll(
            Task.Run(() => PushAsync(user, 0, [Subject("a")])),
            Task.Run(() => PushAsync(user, 0, [Subject("b")])));

        Assert.Single(results, r => r is null);
        var state = await StateAsync(user);
        Assert.Equal(1, state.SyncVersion);
        Assert.Single(state.Subjects);
    }

    [Theory]
    [InlineData("a", "z")]
    [InlineData("z", "a")]
    public async Task Revive_and_tombstone_same_day(string revived, string cleared)
    {
        var user = await AddUserAsync();
        await PushAsync(user, 0, [Subject()], [Entry(revived, At(8), At(8)), Entry(cleared, At(8))]);

        var push = await PushAsync(user, 1, entries: [Entry(revived, At(9)), Entry(cleared, At(9), At(9))]);

        Assert.Equal(2, push!.SyncVersion);
        Assert.Equal(revived, Assert.Single((await StateAsync(user)).Entries, e => e.DeletedAt is null).Id);
    }

    [Fact]
    public async Task Reviving_an_entry_under_another_subject_id_still_keeps_one_live_entry()
    {
        var user = await AddUserAsync();
        await PushAsync(user, 0, [Subject(), Subject("s2")], [Entry("a", At(8), At(8)), Entry("z", At(8))]);

        await PushAsync(user, 1, entries: [Entry("a", At(9), subjectId: "s2")]);

        var live = Assert.Single((await StateAsync(user)).Entries, e => e.DeletedAt is null);
        Assert.Equal(("a", "s1"), (live.Id, live.SubjectId));
    }

    [Fact]
    public async Task First_upload_can_exceed_the_sql_parameter_limit()
    {
        var user = await AddUserAsync();
        var entries = Enumerable.Range(0, 33_000)
            .Select(i => Entry($"e{i}") with { Date = SyncConstants.MinDate.AddDays(i) }).ToArray();

        var push = await PushAsync(user, 0, [Subject()], entries);

        Assert.Empty(push!.Entries);
        Assert.Equal(entries.Length, (await StateAsync(user)).Entries.Count);
    }

    [Fact]
    public async Task Goal_dates_can_be_added_changed_and_removed_together()
    {
        var user = await AddUserAsync();
        await PushAsync(user, 0, [Subject() with { GoalHistory = [new(Day, 1), new(Day.AddDays(1), 2)] }]);

        SyncGoal[] goals = [new(Day.AddDays(1), 5), new(Day.AddDays(2), 6)];
        await PushAsync(user, 1, [Subject(updated: At(9)) with { GoalHistory = goals }]);

        Assert.Equal(goals, Assert.Single((await StateAsync(user)).Subjects).GoalHistory);
    }

    [Fact]
    public async Task Deleting_a_subject_tombstones_stored_entries()
    {
        var user = await AddUserAsync();
        await PushAsync(user, 0, [Subject()], [Entry()]);

        await PushAsync(user, 1, [Subject(updated: At(9), deleted: At(9))]);

        Assert.NotNull(Assert.Single((await StateAsync(user)).Entries).DeletedAt);
    }

    [Fact]
    public async Task Purges_only_this_users_old_tombstones()
    {
        var user = await AddUserAsync();
        var other = await AddUserAsync();
        var old = Now.AddDays(-91);
        var recent = Now.AddDays(-89);
        SyncEntry[] entries = [Entry("old", old, old), Entry("recent", recent, recent)];
        // Written at the time of deletion, so that this push does not purge them itself.
        await PushAsync(user, 0, [Subject(), Subject("gone", old, old)], entries, now: recent);
        await PushAsync(other, 0, [Subject()], entries, now: recent);

        await PushAsync(user, 1);

        var state = await StateAsync(user);
        Assert.Equal("s1", Assert.Single(state.Subjects).Id);
        Assert.Equal("recent", Assert.Single(state.Entries).Id);
        Assert.Equal(2, (await StateAsync(other)).Entries.Count);
    }

    [Fact]
    public async Task Time_zone_is_saved_and_unknown_is_ignored()
    {
        var user = await AddUserAsync();
        Task<string?> Zone() => InScopeAsync(s => s.GetRequiredService<AppDbContext>().Users
            .Where(u => u.Id == user).Select(u => u.TimeZoneId).SingleAsync());

        await PushAsync(user, 0, timeZoneId: "Asia/Ho_Chi_Minh");
        Assert.Equal("Asia/Ho_Chi_Minh", await Zone());

        await PushAsync(user, 1, timeZoneId: "Nowhere/None");
        Assert.Equal("Asia/Ho_Chi_Minh", await Zone());
    }

    [Fact]
    public async Task Missing_user_has_no_state() => Assert.Null(await InScopeAsync(s =>
        s.GetRequiredService<ISyncStore>().GetStateAsync("nobody", CancellationToken.None)));
}
