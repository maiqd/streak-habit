using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Streak.Api.Tests;

public sealed class CookieAuthTests : IClassFixture<StreakApiFactory>
{
    readonly HttpClient _client;

    public CookieAuthTests(StreakApiFactory factory) =>
        _client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });

    static HttpRequestMessage CookieWrite(HttpMethod method, string path, object? body = null)
    {
        var request = new HttpRequestMessage(method, path);
        request.Headers.Add("X-Streak-Request", "1");
        if (body is not null)
            request.Content = JsonContent.Create(body);
        return request;
    }

    [Fact]
    public async Task Register_sets_cookie_and_me_returns_email()
    {
        var register = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register",
            new { email = "a@example.com", password = "password1" }));

        Assert.Equal(HttpStatusCode.OK, register.StatusCode);
        Assert.Contains(register.Headers.GetValues("Set-Cookie"),
            c => c.Contains("Identity.Application", StringComparison.Ordinal));

        var registerBody = await register.Content.ReadFromJsonAsync<EmailBody>();
        Assert.NotNull(registerBody);
        Assert.Equal("a@example.com", registerBody.Email);

        var me = await _client.GetAsync("/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var meBody = await me.Content.ReadFromJsonAsync<EmailBody>();
        Assert.NotNull(meBody);
        Assert.Equal("a@example.com", meBody.Email);
    }

    [Fact]
    public async Task Login_without_csrf_header_returns_400()
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/auth/login")
        {
            Content = JsonContent.Create(new { email = "a@example.com", password = "password1" })
        };

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Missing request header.", body);
    }

    [Fact]
    public async Task Duplicate_register_returns_409()
    {
        var payload = new { email = "dup@example.com", password = "password1" };
        var first = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register", payload));
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);

        var second = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register", payload));
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        var body = await second.Content.ReadAsStringAsync();
        Assert.Contains("An account with this email already exists.", body);
    }

    [Fact]
    public async Task Bad_password_returns_401()
    {
        await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register",
            new { email = "badpw@example.com", password = "password1" }));

        var login = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/login",
            new { email = "badpw@example.com", password = "wrongpassword" }));

        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
        var body = await login.Content.ReadAsStringAsync();
        Assert.Contains("Email or password is incorrect.", body);
    }

    [Fact]
    public async Task Logout_then_me_returns_401()
    {
        await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register",
            new { email = "logout@example.com", password = "password1" }));

        var logout = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/logout"));
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);

        var me = await _client.GetAsync("/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        var body = await me.Content.ReadAsStringAsync();
        Assert.Contains("Unauthorized.", body);
    }

    [Fact]
    public async Task Short_password_returns_400()
    {
        var response = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/register",
            new { email = "short@example.com", password = "short" }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Logout_without_session_returns_401_json_not_redirect()
    {
        var response = await _client.SendAsync(CookieWrite(HttpMethod.Post, "/auth/logout"));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Null(response.Headers.Location);
        Assert.Contains("Unauthorized.", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("/auth/register")]
    [InlineData("/auth/login")]
    public async Task Missing_password_returns_400(string path)
    {
        var response = await _client.SendAsync(CookieWrite(HttpMethod.Post, path,
            new { email = "nopw@example.com" }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("Password is required.", await response.Content.ReadAsStringAsync());
    }

    sealed record EmailBody(string Email);
}