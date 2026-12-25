using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Streak.Modules.Reminders;
using static Streak.Api.Tests.PushTestData;

namespace Streak.Api.Tests;

public sealed class ReminderServiceTests
{
    static (ReminderService Service, Func<int> Passes, Task ThirdPass) Start(PushKeys? keys)
    {
        var passes = 0;
        var third = new TaskCompletionSource();
        // Every pass fails, as it would with a locked database.
        var services = new ServiceCollection().AddScoped<IReminderStore>(_ =>
        {
            if (Interlocked.Increment(ref passes) == 3) third.TrySetResult();
            throw new InvalidOperationException("database is locked");
        }).BuildServiceProvider();
        var time = new InstantTimeProvider();
        var runner = new ReminderRunner(services.GetRequiredService<IServiceScopeFactory>(), new FakePushSender(), time,
            NullLogger<ReminderRunner>.Instance);
        return (new ReminderService(runner, new PushConfiguration(keys, "problem"), time, NullLogger<ReminderService>.Instance),
            () => passes, third.Task);
    }

    [Fact]
    public async Task A_failed_pass_does_not_end_the_schedule()
    {
        var (service, _, thirdPass) = Start(NewKeys());
        await service.StartAsync(CancellationToken.None);
        await thirdPass.WaitAsync(TimeSpan.FromSeconds(10));
        await service.StopAsync(CancellationToken.None);
    }

    [Fact]
    public async Task Without_keys_nothing_is_checked()
    {
        var (service, passes, _) = Start(null);
        await service.StartAsync(CancellationToken.None);
        await service.ExecuteTask!.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(0, passes());
    }
}
