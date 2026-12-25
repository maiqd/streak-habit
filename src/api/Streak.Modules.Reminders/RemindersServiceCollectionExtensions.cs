using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;

namespace Streak.Modules.Reminders;

public static class RemindersServiceCollectionExtensions
{
    static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(10);
    // Long-lived connections would otherwise keep an old address forever.
    static readonly TimeSpan ConnectionLifetime = TimeSpan.FromMinutes(15);

    public static IServiceCollection AddRemindersModule(this IServiceCollection services, IConfiguration configuration)
    {
        var keys = PushKeys.TryCreate(
            configuration["Vapid:PublicKey"], configuration["Vapid:PrivateKey"], configuration["Vapid:Subject"], out var problem);
        services.AddSingleton(new PushConfiguration(keys, problem));
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<IPushSender>(provider => keys is null
            ? new NoPushSender()
            : new WebPushSender(NewHttpClient(), keys, provider.GetRequiredService<ILogger<WebPushSender>>()));
        services.AddSingleton<ReminderRunner>();
        services.AddHostedService<ReminderService>();
        return services;
    }

    // No redirects: a push service must not be able to point this server at another address.
    static HttpClient NewHttpClient() =>
        new(new SocketsHttpHandler { AllowAutoRedirect = false, PooledConnectionLifetime = ConnectionLifetime }) { Timeout = SendTimeout };

    sealed class NoPushSender : IPushSender
    {
        public Task<PushResult> SendAsync(PushDevice device, PushText text, CancellationToken cancellationToken) =>
            Task.FromResult(PushResult.Refused);
    }
}
