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

    Task<HttpResponseMessage> RefreshAsync(string refreshToken) =>
        _client.PostAsJsonAsync("/auth/token/refresh", new { refreshToken });

    async Task<TokenBody> RefreshOkAsync(string refreshToken)
    {
        var response = await RefreshAsync(refreshToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<TokenBody>();
        Assert.NotNull(body);
        return body;
    }

    async Task AssertRejectedAsync(string refreshToken) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await RefreshAsync(refreshToken)).StatusCode);

    Task LogoutAsync(string refreshToken) =>
        _client.PostAsJsonAsync("/auth/token/logout", new { refreshToken });

    [Fact]
    public async Task Refresh_returns_new_pair_and_old_token_is_rejected_once_the_new_one_is_used()
    {
        var first = await RegisterAsync("tok3@example.com");

        var second = await RefreshOkAsync(first.RefreshToken);
        Assert.NotEqual(first.RefreshToken, second.RefreshToken);
        Assert.Equal(900, second.ExpiresIn);
        Assert.Equal("tok3@example.com", second.Email);

        await RefreshOkAsync(second.RefreshToken);
        await AssertRejectedAsync(first.RefreshToken);
    }

    [Fact]
    public async Task Refresh_works_again_when_the_answer_was_lost()
    {
        var first = await RegisterAsync("grace1@example.com");
        await RefreshOkAsync(first.RefreshToken);
        await RefreshOkAsync(first.RefreshToken);

        var received = await RefreshOkAsync(first.RefreshToken);

        await RefreshOkAsync(received.RefreshToken);
        await AssertRejectedAsync(first.RefreshToken);
    }

    [Fact]
    public async Task Refresh_with_a_replaced_token_is_rejected_after_the_grace_period()
    {
        var first = await RegisterAsync("grace2@example.com");
        await RefreshOkAsync(first.RefreshToken);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = await db.RefreshTokens.SingleAsync(t => t.TokenHash == Sha256Hex(first.RefreshToken));
            row.RevokedAt = DateTimeOffset.UtcNow.AddHours(-24).AddMinutes(-1);
            await db.SaveChangesAsync();
        }

        await AssertRejectedAsync(first.RefreshToken);
    }

    [Fact]
    public async Task Logout_also_ends_the_token_that_was_replaced()
    {
        var first = await RegisterAsync("grace3@example.com");
        var second = await RefreshOkAsync(first.RefreshToken);

        await LogoutAsync(second.RefreshToken);

        await AssertRejectedAsync(second.RefreshToken);
        await AssertRejectedAsync(first.RefreshToken);
    }

    [Fact]
    public async Task Logout_with_a_replaced_token_ends_its_replacements()
    {
        var first = await RegisterAsync("grace4@example.com");
        var second = await RefreshOkAsync(first.RefreshToken);
        var third = await RefreshOkAsync(first.RefreshToken);

        await LogoutAsync(first.RefreshToken);

        await AssertRejectedAsync(first.RefreshToken);
        await AssertRejectedAsync(second.RefreshToken);
        await AssertRejectedAsync(third.RefreshToken);
    }

    [Fact]
    public async Task Logout_ends_other_tokens_issued_for_the_same_lost_answer()
    {
        var first = await RegisterAsync("grace5@example.com");
        var lost = await RefreshOkAsync(first.RefreshToken);
        var received = await RefreshOkAsync(first.RefreshToken);

        await LogoutAsync(received.RefreshToken);

        await AssertRejectedAsync(lost.RefreshToken);
    }

    [Fact]
    public async Task Refreshing_twice_at_once_works_for_both()
    {
        var first = await RegisterAsync("grace6@example.com");

        var answers = await Task.WhenAll(RefreshAsync(first.RefreshToken), RefreshAsync(first.RefreshToken));

        Assert.All(answers, a => Assert.Equal(HttpStatusCode.OK, a.StatusCode));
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
