using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Streak.Modules.Reminders;
using static Streak.Api.Tests.PushTestData;

namespace Streak.Api.Tests;

public sealed class ReminderEndpointTests(ReminderEndpointTests.KeyedFactory factory, ReminderEndpointTests.BadKeyFactory badKeys)
    : IClassFixture<ReminderEndpointTests.KeyedFactory>, IClassFixture<ReminderEndpointTests.BadKeyFactory>
{
    const string Zone = "Asia/Ho_Chi_Minh";

    public sealed class KeyedFactory : StreakApiFactory
    {
        public string PublicKey { get; }
        readonly string _privateKey;
        internal FakePushSender Sender { get; } = new();

        public KeyedFactory() => (PublicKey, _privateKey) = NewKeyPair();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("Vapid:PublicKey", PublicKey);
            builder.UseSetting("Vapid:PrivateKey", _privateKey);
            builder.UseSetting("Vapid:Subject", "mailto:me@example.com");
            builder.ConfigureTestServices(services =>
            {
                services.Replace(ServiceDescriptor.Singleton<IPushSender>(Sender));
                // The schedule has its own tests; here it could claim a day at the real time.
                services.Remove(services.Single(s => s.ServiceType == typeof(IHostedService) && s.ImplementationType == typeof(ReminderService)));
            });
        }
    }

    public sealed class BadKeyFactory : StreakApiFactory
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            builder.UseSetting("Vapid:PublicKey", "typo");
            builder.UseSetting("Vapid:PrivateKey", "typo");
            builder.UseSetting("Vapid:Subject", "mailto:me@example.com");
        }
    }

    static HttpRequestMessage Write(string path, object body, bool header = true)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body) };
        if (header)
            request.Headers.Add("X-Streak-Request", "1");
        return request;
    }

    static async Task<HttpClient> SignUpAsync(StreakApiFactory factory)
    {
        var client = factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true });
        (await client.SendAsync(Write("/auth/register",
            new { email = $"{Guid.NewGuid():N}@example.com", password = "password1" }))).EnsureSuccessStatusCode();
        return client;
    }

    static object Body(PushDevice device, bool confirm = false, string? zone = Zone) =>
        new { endpoint = device.Endpoint, p256dh = device.P256dh, auth = device.Auth, timeZoneId = zone, confirm };

    static async Task AssertErrorAsync(HttpResponseMessage response, HttpStatusCode status, string error)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal(error, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
    }

    static async Task<string?> TimeAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<JsonElement>("/reminders")).GetProperty("time").GetString();

    int SentTo(PushDevice device) => factory.Sender.Sent.Count(s => s.Device == device);

    [Fact]
    public async Task Without_session_returns_401()
    {
        var client = factory.CreateClient();
        await AssertErrorAsync(await client.GetAsync("/reminders"), HttpStatusCode.Unauthorized, "Unauthorized.");
        foreach (var path in new[] { "/reminders", "/reminders/device", "/reminders/device/remove" })
            await AssertErrorAsync(await client.SendAsync(Write(path, new { })), HttpStatusCode.Unauthorized, "Unauthorized.");
    }

    [Fact]
    public async Task Writes_without_the_header_return_400()
    {
        var client = await SignUpAsync(factory);
        foreach (var path in new[] { "/reminders", "/reminders/device", "/reminders/device/remove" })
            await AssertErrorAsync(await client.SendAsync(Write(path, new { }, header: false)),
                HttpStatusCode.BadRequest, "Missing request header.");
    }

    [Fact]
    public async Task New_account_gets_the_key_and_no_time()
    {
        var response = await (await SignUpAsync(factory)).GetAsync("/reminders");
        Assert.True(response.Headers.CacheControl!.NoStore);
        var status = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(status.GetProperty("available").GetBoolean());
        Assert.Equal(factory.PublicKey, status.GetProperty("publicKey").GetString());
        Assert.Equal(JsonValueKind.Null, status.GetProperty("time").ValueKind);
    }

    [Fact]
    public async Task Turning_on_confirms_once_and_opening_the_app_again_stays_quiet()
    {
        var client = await SignUpAsync(factory);
        var device = NewDevice();

        var on = await (await client.SendAsync(Write("/reminders/device", Body(device, confirm: true)))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("20:00", on.GetProperty("time").GetString());
        Assert.True(on.GetProperty("sent").GetBoolean());

        var again = await (await client.SendAsync(Write("/reminders/device", Body(device)))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(again.GetProperty("sent").GetBoolean());
        Assert.Equal(1, SentTo(device));
        Assert.Contains("Reminders are on", factory.Sender.Sent.Single(s => s.Device == device).Text.Json);
    }

    [Fact]
    public async Task A_confirmation_that_fails_is_reported()
    {
        var client = await SignUpAsync(factory);
        var device = NewDevice();
        factory.Sender.Answer = d => d == device ? PushResult.Refused : PushResult.Sent;

        var on = await (await client.SendAsync(Write("/reminders/device", Body(device, confirm: true)))).Content.ReadFromJsonAsync<JsonElement>();

        Assert.False(on.GetProperty("sent").GetBoolean());
    }

    [Fact]
    public async Task The_time_can_be_changed_and_read_back()
    {
        var client = await SignUpAsync(factory);
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(Write("/reminders", new { time = "07:05" }))).StatusCode);
        Assert.Equal("07:05", await TimeAsync(client));
    }

    [Theory]
    [InlineData("24:00")]
    [InlineData("7pm")]
    [InlineData("")]
    [InlineData(null)]
    public async Task An_invalid_time_returns_400(string? time) =>
        await AssertErrorAsync(await (await SignUpAsync(factory)).SendAsync(Write("/reminders", new { time })),
            HttpStatusCode.BadRequest, "Choose a time between 00:00 and 23:59.");

    [Fact]
    public async Task Removing_a_device_keeps_the_time()
    {
        var client = await SignUpAsync(factory);
        var device = NewDevice();
        await client.SendAsync(Write("/reminders/device", Body(device)));

        Assert.Equal(HttpStatusCode.NoContent,
            (await client.SendAsync(Write("/reminders/device/remove", new { endpoint = device.Endpoint }))).StatusCode);

        using var scope = factory.Services.CreateScope();
        var accounts = await scope.ServiceProvider.GetRequiredService<IReminderStore>().GetAccountsAsync(CancellationToken.None);
        var me = (await client.GetFromJsonAsync<JsonElement>("/sync")).GetProperty("accountId").GetString();
        Assert.DoesNotContain(accounts, a => a.UserId == me);
        Assert.Equal("20:00", await TimeAsync(client));
    }

    [Theory]
    [InlineData("https://web.push.apple.com/abc")]
    [InlineData("https://updates.push.services.mozilla.com/wpush/v2/abc")]
    [InlineData("https://wns2-pn1p.notify.windows.com/w/?token=abc")]
    [InlineData("https://fcm.googleapis.com/fcm/send/abc")]
    public async Task Accepts_the_known_push_services(string endpoint) =>
        Assert.Equal(HttpStatusCode.OK,
            (await (await SignUpAsync(factory)).SendAsync(Write("/reminders/device", Body(NewDevice(endpoint))))).StatusCode);

    [Theory]
    [InlineData("http://web.push.apple.com/abc")]
    [InlineData("https://web.push.apple.com:8443/abc")]
    [InlineData("https://127.0.0.1/abc")]
    [InlineData("https://localhost/abc")]
    [InlineData("https://streak-api:8080/")]
    [InlineData("https://push.apple.com.evil.com/abc")]
    [InlineData("https://evilpush.apple.com/abc")]
    [InlineData("https://fcm.googleapis.com@evil.com/abc")]
    [InlineData("https://evil.com\\@fcm.googleapis.com/abc")]
    [InlineData("https://user:pass@fcm.googleapis.com/abc")]
    [InlineData("/abc")]
    [InlineData(null)]
    public async Task Refuses_addresses_that_are_not_push_services(string? endpoint) =>
        await AssertErrorAsync(
            await (await SignUpAsync(factory)).SendAsync(Write("/reminders/device", Body(NewDevice() with { Endpoint = endpoint! }, confirm: true))),
            HttpStatusCode.BadRequest, "This browser's notifications aren't supported.");

    [Fact]
    public async Task Refuses_an_address_that_is_too_long() =>
        await AssertErrorAsync(
            await (await SignUpAsync(factory)).SendAsync(Write("/reminders/device",
                Body(NewDevice("https://fcm.googleapis.com/" + new string('a', 2048))))),
            HttpStatusCode.BadRequest, "This browser's notifications aren't supported.");

    [Fact]
    public async Task Refuses_unusable_device_keys_and_unknown_zones()
    {
        var client = await SignUpAsync(factory);
        var good = NewDevice();
        foreach (var bad in new[] { good with { P256dh = "AAAA" }, good with { Auth = "AAAA" }, good with { P256dh = null! }, good with { Auth = "%" } })
            await AssertErrorAsync(await client.SendAsync(Write("/reminders/device", Body(bad))),
                HttpStatusCode.BadRequest, "This browser's notifications aren't supported.");
        foreach (var zone in new[] { "Mars/Olympus", "", null })
            await AssertErrorAsync(await client.SendAsync(Write("/reminders/device", Body(good, zone: zone))),
                HttpStatusCode.BadRequest, "Your time zone isn't supported.");
    }

    [Fact]
    public async Task A_typo_in_the_keys_only_turns_reminders_off()
    {
        var client = await SignUpAsync(badKeys);

        var status = await client.GetFromJsonAsync<JsonElement>("/reminders");
        Assert.False(status.GetProperty("available").GetBoolean());
        Assert.Equal(JsonValueKind.Null, status.GetProperty("publicKey").ValueKind);
        await AssertErrorAsync(await client.SendAsync(Write("/reminders/device", Body(NewDevice()))),
            HttpStatusCode.ServiceUnavailable, "Reminders aren't available right now.");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/healthz")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/sync")).StatusCode);
    }
}
