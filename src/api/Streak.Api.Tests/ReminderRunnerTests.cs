using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Streak.Modules.Reminders;
using static Streak.Api.Tests.PushTestData;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class ReminderRunnerTests
{
    sealed class Store : IReminderStore
    {
        public ConcurrentDictionary<string, ReminderAccount> Accounts { get; } = [];
        public Dictionary<string, List<PushDevice>> Devices { get; } = [];
        public Dictionary<string, List<string>> Unfinished { get; } = [];
        public ConcurrentBag<string> Dropped { get; } = [];
        public string? Broken { get; set; }

        public Store Add(string user, string[] unfinished, params PushDevice[] devices)
        {
            Accounts[user] = new(user, new(20, 0), null, "Etc/UTC");
            Unfinished[user] = [.. unfinished];
            Devices[user] = [.. devices];
            return this;
        }

        public Task<IReadOnlyList<ReminderAccount>> GetAccountsAsync(CancellationToken c) =>
            Task.FromResult<IReadOnlyList<ReminderAccount>>([.. Accounts.Values.OrderBy(a => a.UserId)]);
        public Task<bool> ClaimAsync(ReminderAccount account, DateOnly date, CancellationToken c)
        {
            if (Accounts[account.UserId].Handled == date) return Task.FromResult(false);
            Accounts[account.UserId] = account with { Handled = date };
            return Task.FromResult(true);
        }
        public Task<IReadOnlyList<string>> GetUnfinishedAsync(string user, DateOnly date, CancellationToken c) =>
            user == Broken ? throw new InvalidOperationException("broken") : Task.FromResult<IReadOnlyList<string>>(Unfinished[user]);
        public Task<IReadOnlyList<PushDevice>> GetDevicesAsync(string user, CancellationToken c) =>
            Task.FromResult<IReadOnlyList<PushDevice>>(Devices[user]);
        public Task DropDeviceAsync(string endpoint, CancellationToken c) { Dropped.Add(endpoint); return Task.CompletedTask; }

        public Task<TimeOnly?> GetTimeAsync(string u, CancellationToken c) => throw new NotSupportedException();
        public Task<bool> SetTimeAsync(string u, TimeOnly t, DateTimeOffset n, CancellationToken c) => throw new NotSupportedException();
        public Task<TimeOnly?> SaveDeviceAsync(string u, PushDevice d, string z, DateTimeOffset n, CancellationToken c) => throw new NotSupportedException();
        public Task RemoveDeviceAsync(string u, string e, CancellationToken c) => throw new NotSupportedException();
    }

    readonly Store _store = new();
    readonly FakePushSender _sender = new();
    readonly InstantTimeProvider _time = new();

    Task RunAsync(DateTimeOffset now)
    {
        var services = new ServiceCollection().AddScoped<IReminderStore>(_ => _store).BuildServiceProvider();
        return new ReminderRunner(services.GetRequiredService<IServiceScopeFactory>(), _sender, _time, NullLogger<ReminderRunner>.Instance)
            .RunAsync(now, CancellationToken.None);
    }

    [Fact]
    public async Task Sends_to_every_device_when_habits_are_left()
    {
        var (phone, laptop) = (NewDevice(), NewDevice());
        _store.Add("a", ["Read"], phone, laptop);

        await RunAsync(At(20));

        Assert.Equal(new[] { phone, laptop }.ToHashSet(), _sender.Sent.Select(s => s.Device).ToHashSet());
        Assert.All(_sender.Sent, s => Assert.Contains("1 habit left today", s.Text.Json));
    }

    [Fact]
    public async Task Sends_nothing_before_the_time()
    {
        _store.Add("a", ["Read"], NewDevice());
        await RunAsync(At(19, 59));
        Assert.Empty(_sender.Sent);
        Assert.Null(_store.Accounts["a"].Handled);
    }

    [Fact]
    public async Task Finished_means_silence_for_the_rest_of_the_day()
    {
        _store.Add("a", [], NewDevice());
        await RunAsync(At(20));
        _store.Unfinished["a"].Add("Added later");
        await RunAsync(At(20, 5));
        Assert.Empty(_sender.Sent);
    }

    [Fact]
    public async Task A_second_run_sends_nothing()
    {
        _store.Add("a", ["Read"], NewDevice());
        await RunAsync(At(20));
        await RunAsync(At(20, 1));
        Assert.Single(_sender.Sent);
    }

    [Fact]
    public async Task A_device_that_is_gone_is_dropped()
    {
        var device = NewDevice();
        _store.Add("a", ["Read"], device);
        _sender.Answer = _ => PushResult.Gone;
        await RunAsync(At(20));
        Assert.Equal([device.Endpoint], _store.Dropped);
        Assert.Single(_sender.Sent);
    }

    [Fact]
    public async Task A_busy_service_is_tried_three_times()
    {
        _store.Add("a", ["Read"], NewDevice());
        _sender.Answer = _ => PushResult.Retry;
        await RunAsync(At(20));
        Assert.Equal(3, _sender.Sent.Count);
        Assert.Equal([TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30)], _time.Delays);
        Assert.Empty(_store.Dropped);
    }

    [Fact]
    public async Task One_failure_does_not_stop_the_others()
    {
        var (bad, good) = (NewDevice(), NewDevice());
        _store.Add("a", ["Read"], NewDevice()).Add("b", ["Read"], bad).Add("c", ["Read"], good);
        _store.Broken = "a";
        _sender.Answer = d => d == bad ? throw new InvalidOperationException("sender") : PushResult.Sent;

        await RunAsync(At(20));

        Assert.Contains(_sender.Sent, s => s.Device == good);
    }

    [Fact]
    public async Task An_unknown_zone_is_skipped()
    {
        _store.Add("a", ["Read"], NewDevice());
        _store.Accounts["a"] = _store.Accounts["a"] with { TimeZoneId = "Mars/Olympus" };
        await RunAsync(At(20));
        Assert.Empty(_sender.Sent);
    }
}
