using Microsoft.EntityFrameworkCore;
using Streak.Modules.Reminders;

namespace Streak.Modules.Persistence;

public sealed class EfReminderStore(AppDbContext db) : IReminderStore
{
    public Task<TimeOnly?> GetTimeAsync(string userId, CancellationToken cancellationToken) =>
        db.ReminderSettings.Where(s => s.UserId == userId).Select(s => (TimeOnly?)s.Time).SingleOrDefaultAsync(cancellationToken);

    public async Task<bool> SetTimeAsync(string userId, TimeOnly time, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (!await db.Users.AnyAsync(u => u.Id == userId, cancellationToken))
            return false;

        var settings = await db.ReminderSettings.SingleOrDefaultAsync(s => s.UserId == userId, cancellationToken);
        if (settings?.Time == time)
            return true;
        if (settings is null)
            db.ReminderSettings.Add(settings = new ReminderSettings { UserId = userId });

        settings.Time = time;
        settings.LastHandledDate = await HandledAsync(userId, time, now, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    public async Task<TimeOnly?> SaveDeviceAsync(
        string userId, PushDevice device, string timeZoneId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var known = await db.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.TimeZoneId, timeZoneId), cancellationToken);
        if (known == 0)
            return null;

        var settings = await db.ReminderSettings.SingleOrDefaultAsync(s => s.UserId == userId, cancellationToken);
        if (settings is null)
            db.ReminderSettings.Add(settings = new ReminderSettings { UserId = userId, Time = ReminderConstants.DefaultTime });
        // Turning reminders on late in the evening must not send one at once.
        if (!await db.PushSubscriptions.AnyAsync(p => p.UserId == userId, cancellationToken))
            settings.LastHandledDate = await HandledAsync(userId, settings.Time, now, cancellationToken);

        var row = await db.PushSubscriptions.SingleOrDefaultAsync(p => p.Endpoint == device.Endpoint, cancellationToken);
        if (row is null)
            db.PushSubscriptions.Add(row = new PushSubscription
            {
                Id = Guid.NewGuid(), Endpoint = device.Endpoint, CreatedAt = now.UtcDateTime,
            });
        row.UserId = userId;
        row.P256dh = device.P256dh;
        row.Auth = device.Auth;
        row.LastSeenAt = now.UtcDateTime;
        await db.SaveChangesAsync(cancellationToken);

        var surplus = await db.PushSubscriptions.Where(p => p.UserId == userId && p.Id != row.Id)
            .OrderByDescending(p => p.LastSeenAt).Skip(ReminderConstants.MaxDevices - 1).Select(p => p.Id)
            .ToListAsync(cancellationToken);
        await db.PushSubscriptions.Where(p => surplus.Contains(p.Id)).ExecuteDeleteAsync(cancellationToken);

        await transaction.CommitAsync(cancellationToken);
        return settings.Time;
    }

    public Task RemoveDeviceAsync(string userId, string endpoint, CancellationToken cancellationToken) =>
        db.PushSubscriptions.Where(p => p.UserId == userId && p.Endpoint == endpoint).ExecuteDeleteAsync(cancellationToken);

    public Task DropDeviceAsync(string endpoint, CancellationToken cancellationToken) =>
        db.PushSubscriptions.Where(p => p.Endpoint == endpoint).ExecuteDeleteAsync(cancellationToken);

    public async Task<IReadOnlyList<ReminderAccount>> GetAccountsAsync(CancellationToken cancellationToken) =>
        await db.ReminderSettings
            .Where(s => db.PushSubscriptions.Any(p => p.UserId == s.UserId))
            .Join(db.Users.Where(u => u.TimeZoneId != null), s => s.UserId, u => u.Id,
                (s, u) => new ReminderAccount(s.UserId, s.Time, s.LastHandledDate, u.TimeZoneId!))
            .ToListAsync(cancellationToken);

    public async Task<bool> ClaimAsync(ReminderAccount account, DateOnly date, CancellationToken cancellationToken) =>
        await db.ReminderSettings
            .Where(s => s.UserId == account.UserId && s.Time == account.Time &&
                        (s.LastHandledDate == null || s.LastHandledDate != date))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastHandledDate, date), cancellationToken) == 1;

    public async Task<IReadOnlyList<string>> GetUnfinishedAsync(string userId, DateOnly date, CancellationToken cancellationToken)
    {
        var subjects = await db.Subjects.AsNoTracking().Include(s => s.Goals).Include(s => s.Pauses).AsSplitQuery()
            .Where(s => s.UserId == userId && s.DeletedAt == null).ToListAsync(cancellationToken);
        var entries = await db.Entries.AsNoTracking()
            .Where(e => e.UserId == userId && e.Date == date && e.DeletedAt == null).ToListAsync(cancellationToken);
        return ReminderRules.UnfinishedNames(subjects.Select(s => s.ToSync()), entries.Select(e => e.ToSync()), date);
    }

    public async Task<IReadOnlyList<PushDevice>> GetDevicesAsync(string userId, CancellationToken cancellationToken) =>
        await db.PushSubscriptions.Where(p => p.UserId == userId)
            .Select(p => new PushDevice(p.Endpoint, p.P256dh, p.Auth)).ToListAsync(cancellationToken);

    async Task<DateOnly?> HandledAsync(string userId, TimeOnly time, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var zone = await db.Users.Where(u => u.Id == userId).Select(u => u.TimeZoneId).SingleAsync(cancellationToken);
        return zone is not null && ReminderRules.ToLocal(now, zone) is { } local
            ? ReminderRules.HandledAfterChange(time, local)
            : null;
    }
}
