using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Identity;
using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class SyncEndpointTests(StreakApiFactory factory) : IClassFixture<StreakApiFactory>
{
    static HttpRequestMessage Write(string path, object body, bool header = true)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        if (header)
            request.Headers.Add("X-Streak-Request", "1");
        return request;
    }

    HttpClient NewClient() => factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });

    async Task<(HttpClient Client, string AccountId)> SignUpAsync()
    {
        var client = NewClient();
        var response = await client.SendAsync(Write("/auth/register",
            new { email = $"{Guid.NewGuid():N}@example.com", password = "password1" }));
        response.EnsureSuccessStatusCode();
        return (client, (await StateAsync(client)).AccountId);
    }

    static async Task<SyncStateResponse> StateAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<SyncStateResponse>("/sync"))!;

    static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string error)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(error, body.GetProperty("error").GetString());
    }

    [Fact]
    public async Task Without_session_returns_401()
    {
        await AssertErrorAsync(await NewClient().GetAsync("/sync"), HttpStatusCode.Unauthorized, "Unauthorized.");
        await AssertErrorAsync(await NewClient().SendAsync(Write("/sync", Push("a", 0))), HttpStatusCode.Unauthorized, "Unauthorized.");
    }

    [Fact]
    public async Task New_account_is_empty_and_not_cached()
    {
        var (client, _) = await SignUpAsync();

        var response = await client.GetAsync("/sync");

        Assert.True(response.Headers.CacheControl!.NoStore);
        var state = (await response.Content.ReadFromJsonAsync<SyncStateResponse>())!;
        Assert.NotEmpty(state.AccountId);
        Assert.Equal(0, state.SyncVersion);
        Assert.Empty(state.Subjects);
        Assert.Empty(state.Entries);
    }

    [Fact]
    public async Task Pauses_use_the_documented_json()
    {
        var (client, account) = await SignUpAsync();
        const string row = "\"name\":\"Read\",\"type\":\"check\",\"unit\":null,\"goalHistory\":[],\"sortOrder\":0," +
            "\"createdAt\":\"2026-12-01T01:02:03.456Z\",\"updatedAt\":\"2026-12-01T01:02:03.456Z\",\"deletedAt\":null";
        var body = $$"""
            {"schemaVersion":1,"accountId":"{{account}}","baseVersion":0,"entries":[],"subjects":[
            {"id":"a",{{row}}},
            {"id":"b",{{row}},"pauses":[{"from":"2026-12-20","to":"2026-12-22"},{"from":"2026-12-28","to":null}]}]}
            """;
        var request = Write("/sync", new { });
        request.Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json");

        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(request)).StatusCode);

        var subjects = (await client.GetFromJsonAsync<JsonElement>("/sync")).GetProperty("subjects").EnumerateArray()
            .ToDictionary(s => s.GetProperty("id").GetString()!, s => s.GetProperty("pauses").GetRawText());
        Assert.Equal("[]", subjects["a"]);
        Assert.Equal("[{\"from\":\"2026-12-20\",\"to\":\"2026-12-22\"},{\"from\":\"2026-12-28\",\"to\":null}]", subjects["b"]);
    }

    [Fact]
    public async Task Push_then_get_uses_the_documented_json()
    {
        var (client, account) = await SignUpAsync();

        var push = await client.SendAsync(Write("/sync", new
        {
            schemaVersion = 1, accountId = account, baseVersion = 0, timeZoneId = "Asia/Ho_Chi_Minh",
            subjects = new[] { new { id = "s1", name = "Run", type = "quantity", unit = "km", sortOrder = 0,
                goalHistory = new[] { new { from = "2026-12-01", goal = 5 } },
                createdAt = "2026-12-01T01:02:03.456Z", updatedAt = "2026-12-01T01:02:03.456Z", deletedAt = (string?)null } },
            entries = new[] { new { id = "e1", subjectId = "s1", date = "2026-12-22", value = 2.55, isFireFilled = false,
                createdAt = "2026-12-01T01:02:03.456Z", updatedAt = "2026-12-01T01:02:03.456Z", deletedAt = (string?)null } },
        }));

        Assert.Equal(HttpStatusCode.OK, push.StatusCode);
        Assert.True(push.Headers.CacheControl!.NoStore);
        Assert.Equal(1, (await push.Content.ReadFromJsonAsync<PushResponse>())!.SyncVersion);

        var state = await client.GetFromJsonAsync<JsonElement>("/sync");
        var subject = state.GetProperty("subjects")[0];
        Assert.Equal("quantity", subject.GetProperty("type").GetString());
        Assert.Equal("2026-12-01", subject.GetProperty("goalHistory")[0].GetProperty("from").GetString());
        var entry = state.GetProperty("entries")[0];
        Assert.Equal("2026-12-22", entry.GetProperty("date").GetString());
        Assert.Equal(2.55, entry.GetProperty("value").GetDouble());
        Assert.EndsWith("+00:00", entry.GetProperty("updatedAt").GetString());
        Assert.Equal(DateTimeOffset.Parse("2026-12-01T01:02:03.456Z"), entry.GetProperty("updatedAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task Get_since_current_version_returns_204_only_for_the_same_account()
    {
        var (client, account) = await SignUpAsync();
        await client.SendAsync(Write("/sync", Push(account, 0, [Subject()])));

        Assert.Equal(HttpStatusCode.NoContent, (await client.GetAsync($"/sync?accountId={account}&since=1")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/sync?accountId={account}&since=0")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/sync?accountId=other&since=1")).StatusCode);
    }

    [Fact]
    public async Task Push_without_header_returns_400()
    {
        var (client, account) = await SignUpAsync();
        await AssertErrorAsync(await client.SendAsync(Write("/sync", Push(account, 0), header: false)),
            HttpStatusCode.BadRequest, "Missing request header.");
    }

    [Fact]
    public async Task Push_with_stale_base_returns_409()
    {
        var (client, account) = await SignUpAsync();
        await client.SendAsync(Write("/sync", Push(account, 0, [Subject()])));

        await AssertErrorAsync(await client.SendAsync(Write("/sync", Push(account, 0, [Subject("s2")]))),
            HttpStatusCode.Conflict, "Your data changed on another device.");
        Assert.Single((await StateAsync(client)).Subjects);
    }

    [Fact]
    public async Task Push_for_another_account_returns_403()
    {
        var (client, _) = await SignUpAsync();
        await AssertErrorAsync(await client.SendAsync(Write("/sync", Push("someone-else", 0, [Subject()]))),
            HttpStatusCode.Forbidden, "This device is linked to a different account.");
        Assert.Empty((await StateAsync(client)).Subjects);
    }

    [Fact]
    public async Task Push_with_newer_schema_or_invalid_row_returns_400()
    {
        var (client, account) = await SignUpAsync();
        await AssertErrorAsync(await client.SendAsync(Write("/sync", Push(account, 0) with { SchemaVersion = 2 })),
            HttpStatusCode.BadRequest, "Update the app to keep syncing.");
        await AssertErrorAsync(await client.SendAsync(Write("/sync", Push(account, 0, entries: [Entry() with { Value = -1 }]))),
            HttpStatusCode.BadRequest, "An entry value must be from 0 to 1000000.");
    }

    [Fact]
    public async Task Accounts_with_the_same_row_ids_stay_separate()
    {
        var (a, accountA) = await SignUpAsync();
        var (b, accountB) = await SignUpAsync();
        await a.SendAsync(Write("/sync", Push(accountA, 0, [Subject()], [Entry()])));

        var push = await b.SendAsync(Write("/sync",
            Push(accountB, 0, [Subject(updated: At(9)) with { Name = "Mine" }], [Entry(updated: At(9)) with { Value = 9 }])));

        Assert.Equal(HttpStatusCode.OK, push.StatusCode);
        var stateA = await StateAsync(a);
        Assert.Equal("Read", Assert.Single(stateA.Subjects).Name);
        Assert.Equal(1, Assert.Single(stateA.Entries).Value);
        Assert.Equal("Mine", Assert.Single((await StateAsync(b)).Subjects).Name);
    }

    [Fact]
    public async Task Bearer_token_works_until_the_user_is_deleted()
    {
        var client = NewClient();
        var email = $"{Guid.NewGuid():N}@example.com";
        var tokens = await (await client.PostAsJsonAsync("/auth/token/register", new { email, password = "password1" }))
            .Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.GetProperty("accessToken").GetString());

        var account = (await StateAsync(client)).AccountId;
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(Write("/sync", Push(account, 0, [Subject()])))).StatusCode);

        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        Assert.True((await users.DeleteAsync((await users.FindByIdAsync(account))!)).Succeeded);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/sync")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.SendAsync(Write("/sync", Push(account, 1)))).StatusCode);
    }
}
