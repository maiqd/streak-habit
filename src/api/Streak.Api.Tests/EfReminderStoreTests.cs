using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Identity;
using Streak.Modules.Persistence;
using Streak.Modules.Reminders;
using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class EfReminderStoreTests : IClassFixture<StreakApiFactory>
{
    const string Utc = "Etc/UTC";
    static readonly TimeOnly Eight = new(20, 0);
    static readonly CancellationToken None = CancellationToken.None;

    readonly StreakApiFactory _factory;

    public EfReminderStoreTests(StreakApiFactory factory)
    {
        _factory = factory;
        _ = factory.CreateClient();
    }

    async Task<T> InScopeAsync<T>(Func<IServiceProvider, Task<T>> run)
    {
        using var scope = _factory.Services.CreateScope();
        return await run(scope.ServiceProvider);
    }

    Task<T> StoreAsync<T>(Func<IReminderStore, Task<T>> run) => InScopeAsync(s => run(s.GetRequiredService<IReminderStore>()));

    Task StoreAsync(Func<IReminderStore, Task> run) => StoreAsync(async s => { await run(s); return true; });

    Task<string> AddUserAsync() => InScopeAsync(async services =>
    {
        var user = new ApplicationUser { UserName = $"{Guid.NewGuid():N}@example.com", Email = $"{Guid.NewGuid():N}@example.com" };
        Assert.True((await services.GetRequiredService<UserManager<ApplicationUser>>().CreateAsync(user, "password1")).Succeeded);
        return user.Id;
    });

    static PushDevice NewDevice() => new($"https://fcm.googleapis.com/fcm/send/{Guid.NewGuid():N}", "key", "auth");

    Task<TimeOnly?> SaveAsync(string user, PushDevice device, DateTimeOffset now, string zone = Utc) =>
        StoreAsync(s => s.SaveDeviceAsync(user, device, zone, now, None));

    async Task<ReminderAccount> AccountAsync(string user) =>
        (await StoreAsync(s => s.GetAccountsAsync(None))).Single(a => a.UserId == user);

    [Fact]
    public async Task First_device_starts_reminders_at_eight()
    {
        var user = await AddUserAsync();
        Assert.Null(await StoreAsync(s => s.GetTimeAsync(user, None)));

        var device = NewDevice();
        Assert.Equal(Eight, await SaveAsync(user, device, At(10)));

        Assert.Equal(new ReminderAccount(user, Eight, null, Utc), await AccountAsync(user));
        Assert.Equal(device, Assert.Single(await StoreAsync(s => s.GetDevicesAsync(user, None))));
    }

    [Fact]
    public async Task First_device_after_the_time_starts_tomorrow()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(21));
        Assert.Equal(Day, (await AccountAsync(user)).Handled);
    }

    [Fact]
    public async Task Turning_on_again_after_the_time_starts_tomorrow()
    {
        var user = await AddUserAsync();
        var device = NewDevice();
        await SaveAsync(user, device, At(10).AddDays(-3));
        await StoreAsync(s => s.RemoveDeviceAsync(user, device.Endpoint, None));

        await SaveAsync(user, device, At(21));

        Assert.Equal(Day, (await AccountAsync(user)).Handled);
    }

    [Fact]
    public async Task Registering_again_keeps_the_time_and_updates_keys_and_zone()
    {
        var user = await AddUserAsync();
        var device = NewDevice();
        await SaveAsync(user, device, At(10));
        await StoreAsync(s => s.SetTimeAsync(user, new(21, 30), At(10), None));

        Assert.Equal(new TimeOnly(21, 30), await SaveAsync(user, device with { Auth = "new" }, At(21, 40), "Asia/Ho_Chi_Minh"));

        Assert.Equal(new ReminderAccount(user, new(21, 30), null, "Asia/Ho_Chi_Minh"), await AccountAsync(user));
        Assert.Equal("new", Assert.Single(await StoreAsync(s => s.GetDevicesAsync(user, None))).Auth);
    }

    [Fact]
    public async Task Moving_the_time_later_allows_another_today()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        Assert.True(await StoreAsync(async s => await s.ClaimAsync(await AccountAsync(user), Day, None)));

        Assert.True(await StoreAsync(s => s.SetTimeAsync(user, new(22, 0), At(20, 5), None)));

        Assert.Equal(new ReminderAccount(user, new(22, 0), null, Utc), await AccountAsync(user));
    }

    [Fact]
    public async Task Moving_the_time_into_the_past_does_not_send_today()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        await StoreAsync(s => s.SetTimeAsync(user, new(9, 0), At(10), None));
        Assert.Equal(Day, (await AccountAsync(user)).Handled);
    }

    [Fact]
    public async Task Saving_the_same_time_again_changes_nothing()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        await StoreAsync(s => s.SetTimeAsync(user, Eight, At(20, 0), None));
        Assert.Null((await AccountAsync(user)).Handled);
    }

    [Fact]
    public async Task The_time_can_be_set_before_any_device()
    {
        var user = await AddUserAsync();
        Assert.True(await StoreAsync(s => s.SetTimeAsync(user, new(7, 0), At(10), None)));
        Assert.Equal(new TimeOnly(7, 0), await SaveAsync(user, NewDevice(), At(6)));
        Assert.Null((await AccountAsync(user)).Handled);
    }

    [Fact]
    public async Task Overlapping_claims_give_the_day_to_one()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        var account = await AccountAsync(user);

        var claims = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => StoreAsync(s => s.ClaimAsync(account, Day, None))));

        Assert.Single(claims, won => won);
        Assert.True(await StoreAsync(s => s.ClaimAsync(account, Day.AddDays(1), None)));
    }

    [Fact]
    public async Task A_claim_with_an_old_time_fails()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        var account = await AccountAsync(user);
        await StoreAsync(s => s.SetTimeAsync(user, new(22, 0), At(19), None));
        Assert.False(await StoreAsync(s => s.ClaimAsync(account, Day, None)));
    }

    [Fact]
    public async Task An_endpoint_belongs_to_the_last_account_that_registered_it()
    {
        var (first, second, device) = (await AddUserAsync(), await AddUserAsync(), NewDevice());
        await SaveAsync(first, device, At(10));
        await SaveAsync(second, device, At(11));

        Assert.Empty(await StoreAsync(s => s.GetDevicesAsync(first, None)));
        Assert.Single(await StoreAsync(s => s.GetDevicesAsync(second, None)));
        Assert.DoesNotContain(await StoreAsync(s => s.GetAccountsAsync(None)), a => a.UserId == first);
    }

    [Fact]
    public async Task The_eleventh_device_replaces_the_one_unseen_longest()
    {
        var user = await AddUserAsync();
        var devices = Enumerable.Range(0, 11).Select(_ => NewDevice()).ToList();
        for (var i = 0; i < 10; i++)
            await SaveAsync(user, devices[i], At(8, i));
        await SaveAsync(user, devices[0], At(9));
        await SaveAsync(user, devices[10], At(10));

        var kept = (await StoreAsync(s => s.GetDevicesAsync(user, None))).Select(d => d.Endpoint).ToHashSet();

        Assert.Equal(10, kept.Count);
        Assert.Contains(devices[0].Endpoint, kept);
        Assert.DoesNotContain(devices[1].Endpoint, kept);
    }

    [Fact]
    public async Task Only_the_owner_removes_a_device_but_a_dead_one_is_dropped()
    {
        var (owner, other, device) = (await AddUserAsync(), await AddUserAsync(), NewDevice());
        await SaveAsync(owner, device, At(10));

        await StoreAsync(s => s.RemoveDeviceAsync(other, device.Endpoint, None));
        Assert.Single(await StoreAsync(s => s.GetDevicesAsync(owner, None)));

        await StoreAsync(s => s.DropDeviceAsync(device.Endpoint, None));
        Assert.Empty(await StoreAsync(s => s.GetDevicesAsync(owner, None)));
    }

    [Fact]
    public async Task Unfinished_habits_come_from_synced_rows()
    {
        var user = await AddUserAsync();
        await InScopeAsync(s => s.GetRequiredService<ISyncStore>().PushAsync(user, Push(user, 0,
            [
                Subject("s1"), Subject("s2") with { Name = "Walk" },
                Subject("s3") with { Name = "Run", Type = SubjectType.Quantity, GoalHistory = [new(Day, 5)] },
            ],
            [Entry(), Entry("e3", subjectId: "s3") with { Value = 4.99 }]), Now, None));

        Assert.Equal(["Walk", "Run"], await StoreAsync(s => s.GetUnfinishedAsync(user, Day, None)));
        Assert.Equal(["Read", "Walk", "Run"], await StoreAsync(s => s.GetUnfinishedAsync(user, Day.AddDays(1), None)));
    }

    [Fact]
    public async Task Paused_habits_are_left_out_until_the_day_of_resuming()
    {
        var user = await AddUserAsync();
        await InScopeAsync(s => s.GetRequiredService<ISyncStore>().PushAsync(user, Push(user, 0,
            [Subject() with { Pauses = [new(Day, Day.AddDays(2))] }]), Now, None));

        Assert.Empty(await StoreAsync(s => s.GetUnfinishedAsync(user, Day.AddDays(1), None)));
        Assert.Equal(["Read"], await StoreAsync(s => s.GetUnfinishedAsync(user, Day.AddDays(2), None)));
    }

    [Fact]
    public async Task Deleting_the_user_deletes_settings_and_devices()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        await InScopeAsync(async s =>
        {
            var users = s.GetRequiredService<UserManager<ApplicationUser>>();
            return await users.DeleteAsync((await users.FindByIdAsync(user))!);
        });

        Assert.Null(await StoreAsync(s => s.GetTimeAsync(user, None)));
        Assert.Empty(await StoreAsync(s => s.GetDevicesAsync(user, None)));
        Assert.Null(await SaveAsync(user, NewDevice(), At(10)));
        Assert.False(await StoreAsync(s => s.SetTimeAsync(user, Eight, At(10), None)));
    }

    [Fact]
    public async Task Identity_updates_do_not_undo_the_time_zone()
    {
        var user = await AddUserAsync();
        await SaveAsync(user, NewDevice(), At(10));
        await InScopeAsync(async s =>
        {
            var users = s.GetRequiredService<UserManager<ApplicationUser>>();
            var stale = (await users.FindByIdAsync(user))!;
            await SaveAsync(user, NewDevice(), At(11), "Asia/Ho_Chi_Minh");
            return await users.AccessFailedAsync(stale);
        });
        Assert.Equal("Asia/Ho_Chi_Minh", (await AccountAsync(user)).TimeZoneId);
    }
}
