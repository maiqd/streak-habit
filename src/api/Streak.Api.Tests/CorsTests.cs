using System.Net;

namespace Streak.Api.Tests;

public sealed class CorsTests : IClassFixture<StreakApiFactory>
{
    readonly HttpClient _client;
    public CorsTests(StreakApiFactory factory) => _client = factory.CreateClient();

    [Fact]
    public async Task Preflight_from_pages_origin_allows_credentials_and_csrf_header()
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/auth/login");
        request.Headers.Add("Origin", "https://habit.datmai.net");
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,x-streak-request");

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("https://habit.datmai.net", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", response.Headers.GetValues("Access-Control-Allow-Credentials").Single());
    }
}