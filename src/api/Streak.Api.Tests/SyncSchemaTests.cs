using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Identity;
using Streak.Modules.Persistence;
using Streak.Modules.Sync;

namespace Streak.Api.Tests;

public sealed class SyncSchemaTests : IClassFixture<StreakApiFactory>
{
    static readonly DateTime Now = new(2026, 12, 22, 10, 0, 0, DateTimeKind.Utc);
    static readonly DateOnly Day = new(2026, 12, 22);

    readonly StreakApiFactory _factory;

    public SyncSchemaTests(StreakApiFactory factory)
    {
        _factory = factory;
        _ = factory.CreateClient();
    }

    static AppDbContext Db(IServiceScope scope) => scope.ServiceProvider.GetRequiredService<AppDbContext>();

    async Task<string> AddUserAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var email = $"{Guid.NewGuid():N}@example.com";
        var user = new ApplicationUser { UserName = email, Email = email, CreatedAt = Now };
        Db(scope).Users.Add(user);
        await Db(scope).SaveChangesAsync();
        return user.Id;
    }

    static Subject NewSubject(string userId, string id = "s1") =>
        new() { UserId = userId, Id = id, Name = "Read", Type = SubjectType.Check, CreatedAt = Now, UpdatedAt = Now };

    static Entry NewEntry(string userId, string id, DateTime? deletedAt = null) =>
        new() { UserId = userId, Id = id, SubjectId = "s1", Date = Day, Value = 1, CreatedAt = Now, UpdatedAt = Now, DeletedAt = deletedAt };

    [Fact]
    public async Task Identity_update_does_not_roll_back_sync_version()
    {
        var id = await AddUserAsync();
        using var a = _factory.Services.CreateScope();
        using var b = _factory.Services.CreateScope();
        var users = a.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = (await users.FindByIdAsync(id))!;

        await Db(b).Users.Where(u => u.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.SyncVersion, u => u.SyncVersion + 1));
        user.AccessFailedCount = 1;
        Assert.True((await users.UpdateAsync(user)).Succeeded);

        var reloaded = await Db(b).Users.AsNoTracking().SingleAsync(u => u.Id == id);
        Assert.Equal(1, reloaded.AccessFailedCount);
        Assert.Equal(1, reloaded.SyncVersion);
    }

    [Fact]
    public async Task One_live_entry_per_day()
    {
        var id = await AddUserAsync();
        using var ok = _factory.Services.CreateScope();
        Db(ok).AddRange(NewSubject(id), NewEntry(id, "e1"), NewEntry(id, "e2", Now));
        await Db(ok).SaveChangesAsync();

        using var clash = _factory.Services.CreateScope();
        Db(clash).Add(NewEntry(id, "e3"));
        await Assert.ThrowsAsync<DbUpdateException>(() => Db(clash).SaveChangesAsync());
    }

    [Fact]
    public async Task Same_ids_in_two_accounts_coexist()
    {
        var a = await AddUserAsync();
        var b = await AddUserAsync();
        using var scope = _factory.Services.CreateScope();
        Db(scope).AddRange(NewSubject(a), NewEntry(a, "e1"), NewSubject(b), NewEntry(b, "e1"));
        await Db(scope).SaveChangesAsync();

        Assert.Equal(2, await Db(scope).Entries.CountAsync(e => e.Id == "e1" && (e.UserId == a || e.UserId == b)));
    }

    [Fact]
    public async Task Timestamps_read_back_as_utc()
    {
        var id = await AddUserAsync();
        using (var write = _factory.Services.CreateScope())
        {
            Db(write).AddRange(NewSubject(id), NewEntry(id, "e1", Now));
            await Db(write).SaveChangesAsync();
        }

        using var read = _factory.Services.CreateScope();
        var entry = await Db(read).Entries.SingleAsync(e => e.UserId == id);
        Assert.Equal(Now, entry.UpdatedAt);
        Assert.Equal(DateTimeKind.Utc, entry.UpdatedAt.Kind);
        Assert.Equal(DateTimeKind.Utc, entry.DeletedAt!.Value.Kind);
    }
}
