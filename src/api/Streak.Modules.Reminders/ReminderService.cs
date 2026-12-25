using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Streak.Modules.Reminders;

/// <summary>Runs a pass every 30 seconds for as long as the API is up.</summary>
public sealed class ReminderService(
    ReminderRunner runner, PushConfiguration push, TimeProvider time, ILogger<ReminderService> logger) : BackgroundService
{
    static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (push.Keys is null)
        {
            logger.LogWarning("Reminders are off. {Problem}", push.Problem);
            return;
        }
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await runner.RunAsync(time.GetUtcNow(), stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Reminder check failed");
            }
            await Task.Delay(Interval, time, stoppingToken);
        }
    }
}
