using System.Net;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Streak.Modules.Reminders;
using static Streak.Api.Tests.PushTestData;

namespace Streak.Api.Tests;

public sealed class WebPushSenderTests
{
    sealed class Handler(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return Task.FromResult(answer(request));
        }
    }

    sealed class ListLogger : ILogger<WebPushSender>
    {
        public List<string> Lines { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Add(formatter(state, exception) + exception);
    }

    static readonly PushText Text = ReminderMessages.Daily(["Read"], new(2026, 12, 22, 20, 0, 0));

    static Task<PushResult> SendAsync(HttpMessageHandler handler, PushDevice? device = null, ILogger<WebPushSender>? logger = null) =>
        new WebPushSender(new HttpClient(handler), NewKeys(), logger ?? NullLogger<WebPushSender>.Instance)
            .SendAsync(device ?? NewDevice(), Text, CancellationToken.None);

    [Theory]
    [InlineData(HttpStatusCode.Created, PushResult.Sent)]
    [InlineData(HttpStatusCode.NotFound, PushResult.Gone)]
    [InlineData(HttpStatusCode.Gone, PushResult.Gone)]
    [InlineData(HttpStatusCode.TooManyRequests, PushResult.Retry)]
    [InlineData(HttpStatusCode.ServiceUnavailable, PushResult.Retry)]
    [InlineData(HttpStatusCode.BadRequest, PushResult.Refused)]
    [InlineData(HttpStatusCode.Forbidden, PushResult.Refused)]
    [InlineData(HttpStatusCode.Redirect, PushResult.Refused)]
    public async Task Each_answer_has_one_meaning(HttpStatusCode status, PushResult expected) =>
        Assert.Equal(expected, await SendAsync(new Handler(_ => new(status))));

    [Fact]
    public async Task Network_failure_and_timeout_are_retried()
    {
        Assert.Equal(PushResult.Retry, await SendAsync(new Handler(_ => throw new HttpRequestException("down"))));
        Assert.Equal(PushResult.Retry, await SendAsync(new Handler(_ => throw new TaskCanceledException("timeout"))));
    }

    [Fact]
    public async Task Unusable_device_keys_are_refused_not_thrown()
    {
        var handler = new Handler(_ => new(HttpStatusCode.Created));
        Assert.Equal(PushResult.Refused, await SendAsync(handler, NewDevice() with { P256dh = "AAAA" }));
        Assert.Empty(handler.Requests);
    }

    [Fact]
    public async Task Request_is_signed_encrypted_and_urgent()
    {
        var handler = new Handler(_ => new(HttpStatusCode.Created));
        var device = NewDevice();

        await SendAsync(handler, device);

        var request = Assert.Single(handler.Requests);
        Assert.Equal(device.Endpoint, request.RequestUri!.ToString());
        Assert.Equal("vapid", request.Headers.Authorization!.Scheme);
        Assert.Equal("14400", request.Headers.GetValues("TTL").Single());
        Assert.Equal("high", request.Headers.GetValues("Urgency").Single());
        Assert.Equal("daily-reminder", request.Headers.GetValues("Topic").Single());
        Assert.Equal("aes128gcm", request.Content!.Headers.ContentEncoding.Single());
    }

    [Fact]
    public async Task Signature_is_reused_because_Apple_limits_new_ones()
    {
        var handler = new Handler(_ => new(HttpStatusCode.Created));
        var sender = new WebPushSender(new HttpClient(handler), NewKeys(), NullLogger<WebPushSender>.Instance);

        await sender.SendAsync(NewDevice(), Text, CancellationToken.None);
        await Task.Delay(1100); // the token's expiry has whole seconds, so a new one would differ
        await sender.SendAsync(NewDevice(), Text, CancellationToken.None);

        Assert.Single(handler.Requests.Select(r => r.Headers.Authorization!.Parameter).Distinct());
    }

    [Fact]
    public async Task Logs_leave_out_the_endpoint_and_the_text()
    {
        var logger = new ListLogger();
        var device = NewDevice();

        await SendAsync(new Handler(_ => new(HttpStatusCode.BadRequest)), device, logger);
        await SendAsync(new Handler(_ => throw new HttpRequestException(device.Endpoint)), device, logger);

        Assert.Equal(2, logger.Lines.Count);
        Assert.All(logger.Lines, line =>
        {
            Assert.DoesNotContain(new Uri(device.Endpoint).AbsolutePath, line);
            Assert.DoesNotContain("Read", line);
        });
    }
}
