using System.Collections.Concurrent;
using System.Net;
using Lib.Net.Http.WebPush;
using Lib.Net.Http.WebPush.Authentication;
using Microsoft.Extensions.Logging;

namespace Streak.Modules.Reminders;

public sealed class WebPushSender : IPushSender
{
    readonly PushServiceClient _client;
    readonly ILogger<WebPushSender> _logger;

    public WebPushSender(HttpClient http, PushKeys keys, ILogger<WebPushSender> logger)
    {
        _logger = logger;
        _client = new PushServiceClient(http)
        {
            DefaultAuthentication = new VapidAuthentication(keys.PublicKey, keys.PrivateKey)
            {
                Subject = keys.Subject, TokenCache = new TokenCache(),
            },
            DefaultAuthenticationScheme = VapidAuthenticationScheme.Vapid,
            AutoRetryAfter = false, // the runner owns retries
        };
    }

    public async Task<PushResult> SendAsync(PushDevice device, PushText text, CancellationToken cancellationToken)
    {
        // The endpoint is a secret address and the text names habits, so logs get only the host and the outcome.
        var host = new Uri(device.Endpoint).Host;
        try
        {
            var subscription = new PushSubscription { Endpoint = device.Endpoint };
            subscription.SetKey(PushEncryptionKeyName.P256DH, device.P256dh);
            subscription.SetKey(PushEncryptionKeyName.Auth, device.Auth);
            await _client.RequestPushMessageDeliveryAsync(subscription, new PushMessage(text.Json)
            {
                Topic = ReminderConstants.Topic,
                TimeToLive = (int)text.TimeToLive.TotalSeconds,
                Urgency = PushMessageUrgency.High,
            }, cancellationToken);
            return PushResult.Sent;
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (PushServiceClientException e)
        {
            var result = Meaning(e.StatusCode);
            if (result != PushResult.Gone)
                _logger.LogWarning("Push to {Host} answered {Status}", host, (int)e.StatusCode);
            return result;
        }
        catch (Exception e)
        {
            _logger.LogWarning("Push to {Host} failed with {Error}", host, e.GetType().Name);
            return e is HttpRequestException or OperationCanceledException ? PushResult.Retry : PushResult.Refused;
        }
    }

    static PushResult Meaning(HttpStatusCode status) => status switch
    {
        HttpStatusCode.NotFound or HttpStatusCode.Gone => PushResult.Gone,
        HttpStatusCode.TooManyRequests or >= HttpStatusCode.InternalServerError => PushResult.Retry,
        _ => PushResult.Refused,
    };

    // Apple refuses servers that sign a new token more than once an hour.
    sealed class TokenCache : IVapidTokenCache
    {
        static readonly TimeSpan Margin = TimeSpan.FromMinutes(5);
        readonly ConcurrentDictionary<string, (DateTimeOffset Expires, string Token)> _tokens = [];

        public string? Get(string audience) =>
            _tokens.TryGetValue(audience, out var entry) && entry.Expires - Margin > DateTimeOffset.UtcNow ? entry.Token : null;

        public void Put(string audience, DateTimeOffset expiration, string token) => _tokens[audience] = (expiration, token);
    }
}
