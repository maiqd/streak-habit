using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Persistence;

namespace Streak.Api.Tests;

public sealed class TokenAuthTests : IClassFixture<StreakApiFactory>
{
    readonly StreakApiFactory _factory;
    readonly HttpClient _client;

    public TokenAuthTests(StreakApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    async Task<TokenBody> RegisterAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/auth/token/register",
            new { email, password = "password1" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<TokenBody>();
        Assert.NotNull(body);
        return body;
    }

    [Fact]
    public async Task Register_returns_tokens_without_auth_cookie()
    {
        var response = await _client.PostAsJsonAsync("/auth/token/register",
            new { email = "tok1@example.com", password = "password1" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        if (response.Headers.TryGetValues("Set-Cookie", out var cookies))
            Assert.DoesNotContain(cookies, c => c.Contains("Identity.Application", StringComparison.Ordinal));

        var body = await response.Content.ReadFromJsonAsync<TokenBody>();
        Assert.NotNull(body);
        Assert.False(string.IsNullOrEmpty(body.AccessToken));
        Assert.False(string.IsNullOrEmpty(body.RefreshToken));
        Assert.Equal(900, body.ExpiresIn);
        Assert.Equal("tok1@example.com", body.Email);
    }

    [Fact]
    public async Task Me_with_bearer_returns_email()
    {
        var tokens = await RegisterAsync("tok2@example.com");

        var request = new HttpRequestMessage(HttpMethod.Get, "/auth/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        var me = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var body = await me.Content.ReadFromJsonAsync<EmailBody>();
        Assert.NotNull(body);
        Assert.Equal("tok2@example.com", body.Email);
    }

    [Fact]
    public async Task Me_with_invalid_bearer_returns_401()
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/auth/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-jwt");

        var me = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }

    [Fact]
    public async Task Refresh_returns_new_pair_and_old_token_is_rejected()
    {
        var tokens = await RegisterAsync("tok3@example.com");

        var refreshed = await _client.PostAsJsonAsync("/auth/token/refresh",
            new { refreshToken = tokens.RefreshToken });
        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        var next = await refreshed.Content.ReadFromJsonAsync<TokenBody>();
        Assert.NotNull(next);
        Assert.NotEqual(tokens.RefreshToken, next.RefreshToken);
        Assert.Equal(900, next.ExpiresIn);
        Assert.Equal("tok3@example.com", next.Email);

        var replay = await _client.PostAsJsonAsync("/auth/token/refresh",
            new { refreshToken = tokens.RefreshToken });
        Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
    }

    [Fact]
    public async Task Refresh_with_unknown_token_returns_401()
    {
        var response = await _client.PostAsJsonAsync("/auth/token/refresh",
            new { refreshToken = "unknown" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Logout_revokes_refresh_token()
    {
        var tokens = await RegisterAsync("tok4@example.com");

        var logout = await _client.PostAsJsonAsync("/auth/token/logout",
            new { refreshToken = tokens.RefreshToken });
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);

        var refresh = await _client.PostAsJsonAsync("/auth/token/refresh",
            new { refreshToken = tokens.RefreshToken });
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
    }

    [Fact]
    public async Task Login_returns_tokens()
    {
        await RegisterAsync("tok5@example.com");

        var login = await _client.PostAsJsonAsync("/auth/token",
            new { email = "tok5@example.com", password = "password1" });

        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var body = await login.Content.ReadFromJsonAsync<TokenBody>();
        Assert.NotNull(body);
        Assert.Equal(900, body.ExpiresIn);
    }

    [Fact]
    public async Task Login_with_bad_password_returns_401_with_cookie_message()
    {
        await RegisterAsync("tok6@example.com");

        var login = await _client.PostAsJsonAsync("/auth/token",
            new { email = "tok6@example.com", password = "wrongpassword" });

        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
        Assert.Contains("Email or password is incorrect.", await login.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Duplicate_register_returns_409()
    {
        await RegisterAsync("tok7@example.com");

        var second = await _client.PostAsJsonAsync("/auth/token/register",
            new { email = "tok7@example.com", password = "password1" });

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
    }

    [Fact]
    public async Task Refresh_with_expired_token_returns_401()
    {
        var tokens = await RegisterAsync("tok8@example.com");
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = await db.RefreshTokens.SingleAsync(t => t.TokenHash == Sha256Hex(tokens.RefreshToken));
            row.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        var response = await _client.PostAsJsonAsync("/auth/token/refresh",
            new { refreshToken = tokens.RefreshToken });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Refresh_token_is_stored_only_as_hash()
    {
        var tokens = await RegisterAsync("tok9@example.com");

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hashes = await db.RefreshTokens.Select(t => t.TokenHash).ToListAsync();

        Assert.DoesNotContain(tokens.RefreshToken, hashes);
        Assert.Contains(Sha256Hex(tokens.RefreshToken), hashes);
    }

    static string Sha256Hex(string raw) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();

    sealed record TokenBody(string AccessToken, string RefreshToken, int ExpiresIn, string Email);

    sealed record EmailBody(string Email);
}
