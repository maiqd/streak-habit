using System.Net;

namespace Streak.Api.Tests;

public sealed class HealthzTests : IClassFixture<StreakApiFactory>
{
    readonly HttpClient _client;

    public HealthzTests(StreakApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Healthz_returns_ok()
    {
        var response = await _client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal("ok", body);
    }
}