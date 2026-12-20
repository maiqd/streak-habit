using System.Net;
using Microsoft.Data.Sqlite;

namespace Streak.Api.Tests;

public sealed class ReadyzTests : IClassFixture<StreakApiFactory>
{
    readonly StreakApiFactory _factory;
    readonly HttpClient _client;

    public ReadyzTests(StreakApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Readyz_returns_ok_after_migrate()
    {
        Assert.True(File.Exists(_factory.DbPath));

        var response = await _client.GetAsync("/readyz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Migrate_creates_identity_and_refresh_tables()
    {
        using var factory = new StreakApiFactory();
        _ = factory.CreateClient();
        await using var connection = new SqliteConnection($"Data Source={factory.DbPath}");
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('AspNetUsers','RefreshTokens')";
        var count = (long)(await command.ExecuteScalarAsync())!;
        Assert.Equal(2, count);
    }
}

public sealed class ReadyzCorruptDatabaseTests : IClassFixture<StreakApiFactory>
{
    readonly StreakApiFactory _factory;
    readonly HttpClient _client;

    public ReadyzCorruptDatabaseTests(StreakApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Readyz_returns_503_when_database_file_is_corrupt()
    {
        Assert.True(File.Exists(_factory.DbPath));

        SqliteConnection.ClearAllPools();
        await File.WriteAllBytesAsync(_factory.DbPath, "not-a-sqlite-database"u8.ToArray());
        TryDeleteSidecar(_factory.DbPath + "-wal");
        TryDeleteSidecar(_factory.DbPath + "-shm");
        SqliteConnection.ClearAllPools();

        var ready = await _client.GetAsync("/readyz");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, ready.StatusCode);
        Assert.Equal("unavailable", await ready.Content.ReadAsStringAsync());

        var health = await _client.GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal("ok", await health.Content.ReadAsStringAsync());
    }

    static void TryDeleteSidecar(string path)
    {
        try
        {
            if (File.Exists(path))
                File.Delete(path);
        }
        catch (IOException)
        {
        }
    }
}

public sealed class ReadyzUnavailableTests : IClassFixture<UnreadyProbeFactory>
{
    readonly HttpClient _client;

    public ReadyzUnavailableTests(UnreadyProbeFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Readyz_returns_503_when_probe_fails()
    {
        var response = await _client.GetAsync("/readyz");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("unavailable", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Healthz_still_ok_when_not_ready()
    {
        var response = await _client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", await response.Content.ReadAsStringAsync());
    }
}