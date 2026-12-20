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

    [Fact]
    public void Host_fails_when_jwt_signing_key_missing()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default", $"Data Source={Path.Combine(Path.GetTempPath(), $"streak-jwt-{Guid.NewGuid():N}.db")}");
            builder.UseSetting("Authentication:Jwt:SigningKey", "");
            builder.UseSetting("DataProtection:KeysPath", Path.Combine(Path.GetTempPath(), $"streak-keys-{Guid.NewGuid():N}"));
        });

        var ex = Assert.ThrowsAny<Exception>(() => factory.CreateClient());
        Assert.Contains("Authentication:Jwt:SigningKey", Flatten(ex));
    }

    static string Flatten(Exception ex)
    {
        var parts = new List<string>();
        for (var current = ex; current is not null; current = current.InnerException)
            parts.Add(current.Message);
        return string.Join(" | ", parts);
    }
}