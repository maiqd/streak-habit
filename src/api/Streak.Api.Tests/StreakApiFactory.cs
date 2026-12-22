using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Streak.Api.Tests;

public class StreakApiFactory : WebApplicationFactory<Program>
{
    protected virtual string EnvironmentName => "Development";

    public string DbPath { get; } = Path.Combine(Path.GetTempPath(), $"streak-test-{Guid.NewGuid():N}.db");
    public string KeysPath { get; } = Path.Combine(Path.GetTempPath(), $"streak-keys-{Guid.NewGuid():N}");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={DbPath}");
        builder.UseSetting("Authentication:Jwt:SigningKey", "test-signing-key-32-characters!!");
        builder.UseSetting("DataProtection:KeysPath", KeysPath);
        builder.UseEnvironment(EnvironmentName);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        TryDelete(DbPath);
        TryDelete(DbPath + "-shm");
        TryDelete(DbPath + "-wal");
        TryDeleteDirectory(KeysPath);
    }

    static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); }
        catch (IOException) { }
    }

    static void TryDeleteDirectory(string path)
    {
        try { if (Directory.Exists(path)) Directory.Delete(path, recursive: true); }
        catch (IOException) { }
    }
}