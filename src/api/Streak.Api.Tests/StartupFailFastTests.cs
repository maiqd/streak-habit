using Microsoft.AspNetCore.Mvc.Testing;

namespace Streak.Api.Tests;

public sealed class StartupFailFastTests
{
    [Fact]
    public void Host_fails_when_connection_string_missing()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default", "");
        });

        var ex = Assert.ThrowsAny<Exception>(() => factory.CreateClient());
        Assert.Contains("ConnectionStrings:Default is required.", Flatten(ex));
    }

    static string Flatten(Exception ex)
    {
        var parts = new List<string>();
        for (var current = ex; current is not null; current = current.InnerException)
            parts.Add(current.Message);
        return string.Join(" | ", parts);
    }
}