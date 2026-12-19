using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Streak.Modules.Platform;

namespace Streak.Api.Tests;

public sealed class UnreadyProbeFactory : WebApplicationFactory<Program>
{
    public string DbPath { get; } = Path.Combine(Path.GetTempPath(), $"streak-unready-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={DbPath}");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IReadinessProbe>();
            services.AddScoped<IReadinessProbe, AlwaysUnreadyProbe>();
        });
    }

    sealed class AlwaysUnreadyProbe : IReadinessProbe
    {
        public Task<bool> IsReadyAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(false);
    }
}