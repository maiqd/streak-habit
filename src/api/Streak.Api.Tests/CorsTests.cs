using System.Net;

namespace Streak.Api.Tests;

public sealed class CorsTests : IClassFixture<StreakApiFactory>, IClassFixture<CorsTests.ProductionFactory>
{
    public sealed class ProductionFactory : StreakApiFactory
    {
        protected override string EnvironmentName => "Production";
    }

    readonly HttpClient _client;
    readonly HttpClient _productionClient;

    public CorsTests(StreakApiFactory factory, ProductionFactory production)
    {
        _client = factory.CreateClient();
        _productionClient = production.CreateClient();
    }

    static HttpRequestMessage Preflight(string origin, string path = "/auth/login")
    {
        var request = new HttpRequestMessage(HttpMethod.Options, path);
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,x-streak-request");
        return request;
    }

    [Fact]
    public async Task Preflight_from_pages_origin_allows_credentials_and_csrf_header()
    {
        var response = await _client.SendAsync(Preflight("https://habit.datmai.net"));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("https://habit.datmai.net", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", response.Headers.GetValues("Access-Control-Allow-Credentials").Single());
    }

    [Fact]
    public async Task Development_allows_localhost_origin()
    {
        var response = await _client.SendAsync(Preflight("http://localhost:5173"));

        Assert.Equal("http://localhost:5173", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
    }

    [Fact]
    public async Task Production_allows_pages_origin_only()
    {
        var pages = await _productionClient.SendAsync(Preflight("https://habit.datmai.net"));
        Assert.Equal("https://habit.datmai.net", pages.Headers.GetValues("Access-Control-Allow-Origin").Single());

        var localhost = await _productionClient.SendAsync(Preflight("http://localhost:5173"));
        Assert.False(localhost.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Sync_preflight_is_cached_for_an_hour()
    {
        var response = await _client.SendAsync(Preflight("https://habit.datmai.net", "/sync"));

        Assert.Equal("3600", response.Headers.GetValues("Access-Control-Max-Age").Single());
    }
}
