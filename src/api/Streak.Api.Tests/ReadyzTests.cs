using System.Net;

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
}