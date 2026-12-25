using System.Collections.Concurrent;
using Microsoft.Extensions.Logging;

namespace Streak.Modules.Reminders;

/// <summary>One pass over all accounts: claim whoever is due, then send.</summary>
public sealed class ReminderRunner(
    IServiceScopeFactory scopes, IPushSender sender, TimeProvider time, ILogger<ReminderRunner> logger)
{
    const int ParallelSends = 16;
    static readonly TimeSpan[] RetryAfter = [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30)];

    public async Task RunAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IReminderStore>();

        var outbox = new List<(PushDevice Device, PushText Text)>();
        foreach (var account in await store.GetAccountsAsync(cancellationToken))
        {
            try
            {
                outbox.AddRange(await ClaimAsync(store, account, now, cancellationToken));
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "Reminder check failed for one account");
            }
        }

        var gone = new ConcurrentBag<string>();
        await Parallel.ForEachAsync(outbox,
            new ParallelOptions { MaxDegreeOfParallelism = ParallelSends, CancellationToken = cancellationToken },
            async (message, token) =>
            {
                try
                {
                    if (await DeliverAsync(message.Device, message.Text, token) == PushResult.Gone)
                        gone.Add(message.Device.Endpoint);
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    logger.LogError("Reminder send failed with {Error}", e.GetType().Name);
                }
            });
        foreach (var endpoint in gone)
            await store.DropDeviceAsync(endpoint, cancellationToken);
    }

    // Claiming first means a crash loses one reminder, where sending first could repeat it.
    static async Task<IEnumerable<(PushDevice, PushText)>> ClaimAsync(
        IReminderStore store, ReminderAccount account, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (ReminderRules.ToLocal(now, account.TimeZoneId) is not { } local ||
            !ReminderRules.IsDue(account.Time, account.Handled, local))
            return [];
        var today = DateOnly.FromDateTime(local);
        if (!await store.ClaimAsync(account, today, cancellationToken))
            return [];

        var names = await store.GetUnfinishedAsync(account.UserId, today, cancellationToken);
        if (names.Count == 0)
            return [];
        var text = ReminderMessages.Daily(names, local);
        return (await store.GetDevicesAsync(account.UserId, cancellationToken)).Select(device => (device, text));
    }

    async Task<PushResult> DeliverAsync(PushDevice device, PushText text, CancellationToken cancellationToken)
    {
        var result = await sender.SendAsync(device, text, cancellationToken);
        foreach (var delay in RetryAfter)
        {
            if (result != PushResult.Retry)
                break;
            await Task.Delay(delay, time, cancellationToken);
            result = await sender.SendAsync(device, text, cancellationToken);
        }
        return result;
    }
}
