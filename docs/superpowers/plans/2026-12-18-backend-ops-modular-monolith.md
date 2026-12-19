# Backend ops foundation (modular monolith + SQLite) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an ops-first ASP.NET Core API as a modular monolith with one SQLite database, `/healthz` + `/readyz`, fail-fast migrations, and an API-only Docker image.

**Architecture:** `Streak.Api` is a thin host. Feature code lives in module projects that expose `AddX` / `MapX`. Persistence owns the single `AppDbContext` and SQLite file. Platform maps liveness/readiness. Identity, Sync, and Reminders compile as no-op shells. Aspire, Litestream, auth, and sync stay out of this slice.

**Tech Stack:** .NET 10, ASP.NET Core, EF Core SQLite `10.0.16`, xUnit, `WebApplicationFactory<Program>`, Docker.

**Spec:** `docs/superpowers/specs/2026-12-18-backend-ops-modular-monolith-design.md`

## Global Constraints

- Runtime: C# / ASP.NET Core / `net10.0` only. No Aspire packages. No Litestream.
- One SQLite database for the whole app. Do not create a DB file per module.
- Connection string key: `ConnectionStrings:Default`. Container path: `Data Source=/app/data/streak.db`.
- Local `dotnet run` path: `Data Source=data/streak.dev.db` relative to the API working directory (`src/api/Streak.Api`). Gitignore already covers `*.db`.
- `GET /healthz` → `200` + plain `ok` (no DB). `GET /readyz` → `200` + `ok` or `503` + `unavailable`.
- Missing/empty connection string or migrate failure → process exits; do not listen.
- API-only image: do not copy `src/web/dist` into the API. Pages UI stays unchanged.
- Keep `public partial class Program;` so `WebApplicationFactory<Program>` works.
- No Identity/Sync/Reminders endpoints, no FluentValidation, no domain tables in this slice.
- First migration may be empty except `__EFMigrationsHistory`.
- `dotnet-ef` tooling version must match EF packages: `10.0.16`.
- Commands run from repo root unless a step says otherwise.

## File map

| Path | Responsibility |
|---|---|
| `src/api/Streak.Api/Program.cs` | Host: Urls, `AddX`, `MigratePersistenceAsync`, `MapPlatform` |
| `src/api/Streak.Api/appsettings.Development.json` | Local SQLite connection string |
| `src/api/Streak.Api/appsettings.json` | Logging only; production CS comes from env |
| `src/api/Streak.Modules.Platform/IReadinessProbe.cs` | Readiness contract |
| `src/api/Streak.Modules.Platform/PlatformServiceCollectionExtensions.cs` | `AddPlatform` |
| `src/api/Streak.Modules.Platform/PlatformEndpointRouteBuilderExtensions.cs` | `MapPlatform` (`/healthz`, `/readyz`) |
| `src/api/Streak.Modules.Persistence/AppDbContext.cs` | Shared empty context |
| `src/api/Streak.Modules.Persistence/AppDbContextFactory.cs` | `dotnet ef` design-time factory |
| `src/api/Streak.Modules.Persistence/PersistenceServiceCollectionExtensions.cs` | `AddPersistence`, `MigratePersistenceAsync`, directory create |
| `src/api/Streak.Modules.Persistence/SqliteReadinessProbe.cs` | `IReadinessProbe` via `CanConnectAsync` |
| `src/api/Streak.Modules.Persistence/Migrations/` | `InitialCreate` |
| `src/api/Streak.Modules.Identity/IdentityServiceCollectionExtensions.cs` | `AddIdentityModule` no-op |
| `src/api/Streak.Modules.Sync/SyncServiceCollectionExtensions.cs` | `AddSyncModule` no-op |
| `src/api/Streak.Modules.Reminders/RemindersServiceCollectionExtensions.cs` | `AddRemindersModule` no-op |
| `src/api/Streak.Api.Tests/StreakApiFactory.cs` | Temp SQLite `WebApplicationFactory` |
| `src/api/Streak.Api.Tests/HealthzTests.cs` | Existing liveness test, factory swapped |
| `src/api/Streak.Api.Tests/ReadyzTests.cs` | Ready + 503 + fail-fast |
| `Dockerfile` | API-only publish; `/app/data`; volume |
| `.env.example` | Uncomment `ConnectionStrings__Default` |
| `README.md`, `CLAUDE.md`, `docs/cli/README.md` | Local/Docker commands |
| Delete later: `src/api/Streak.Api/wwwroot/` | API no longer serves the SPA |

`Streak.Modules.Platform` must not reference Persistence. Persistence references Platform and registers `IReadinessProbe`. Host references every module.

---

### Task 1: Scaffold module projects and empty shells

**Files:**
- Create: `src/api/Streak.Modules.Platform/Streak.Modules.Platform.csproj`
- Create: `src/api/Streak.Modules.Persistence/Streak.Modules.Persistence.csproj`
- Create: `src/api/Streak.Modules.Identity/Streak.Modules.Identity.csproj`
- Create: `src/api/Streak.Modules.Sync/Streak.Modules.Sync.csproj`
- Create: `src/api/Streak.Modules.Reminders/Streak.Modules.Reminders.csproj`
- Create: `src/api/Streak.Modules.Identity/IdentityServiceCollectionExtensions.cs`
- Create: `src/api/Streak.Modules.Sync/SyncServiceCollectionExtensions.cs`
- Create: `src/api/Streak.Modules.Reminders/RemindersServiceCollectionExtensions.cs`
- Modify: `src/api/Streak.sln`
- Modify: `src/api/Streak.Api/Streak.Api.csproj`

**Interfaces:**
- Produces: solution builds; `AddIdentityModule`, `AddSyncModule`, `AddRemindersModule` each `(IServiceCollection, IConfiguration) → IServiceCollection`

- [ ] **Step 1: Create class libraries and add them to the solution**

```bash
cd src/api
dotnet new classlib -n Streak.Modules.Platform -o Streak.Modules.Platform -f net10.0 --force
dotnet new classlib -n Streak.Modules.Persistence -o Streak.Modules.Persistence -f net10.0 --force
dotnet new classlib -n Streak.Modules.Identity -o Streak.Modules.Identity -f net10.0 --force
dotnet new classlib -n Streak.Modules.Sync -o Streak.Modules.Sync -f net10.0 --force
dotnet new classlib -n Streak.Modules.Reminders -o Streak.Modules.Reminders -f net10.0 --force
dotnet sln Streak.sln add \
  Streak.Modules.Platform/Streak.Modules.Platform.csproj \
  Streak.Modules.Persistence/Streak.Modules.Persistence.csproj \
  Streak.Modules.Identity/Streak.Modules.Identity.csproj \
  Streak.Modules.Sync/Streak.Modules.Sync.csproj \
  Streak.Modules.Reminders/Streak.Modules.Reminders.csproj
rm Streak.Modules.Platform/Class1.cs \
   Streak.Modules.Persistence/Class1.cs \
   Streak.Modules.Identity/Class1.cs \
   Streak.Modules.Sync/Class1.cs \
   Streak.Modules.Reminders/Class1.cs
```

- [ ] **Step 2: Set Platform and Persistence csproj files**

`src/api/Streak.Modules.Platform/Streak.Modules.Platform.csproj`:

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>
  <ItemGroup>
    <FrameworkReference Include="Microsoft.AspNetCore.App" />
  </ItemGroup>
</Project>
```

`src/api/Streak.Modules.Persistence/Streak.Modules.Persistence.csproj`:

```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>
  <ItemGroup>
    <FrameworkReference Include="Microsoft.AspNetCore.App" />
    <PackageReference Include="Microsoft.EntityFrameworkCore.Sqlite" Version="10.0.16" />
    <PackageReference Include="Microsoft.EntityFrameworkCore.Design" Version="10.0.16">
      <PrivateAssets>all</PrivateAssets>
      <IncludeAssets>runtime; build; native; contentfiles; analyzers; buildtransitive</IncludeAssets>
    </PackageReference>
  </ItemGroup>
  <ItemGroup>
    <ProjectReference Include="..\Streak.Modules.Platform\Streak.Modules.Platform.csproj" />
  </ItemGroup>
</Project>
```

Shell csproj files stay `Microsoft.NET.Sdk` + `net10.0` + nullable + implicit usings, plus:

```xml
<ItemGroup>
  <FrameworkReference Include="Microsoft.AspNetCore.App" />
</ItemGroup>
```

- [ ] **Step 3: Write no-op shell extensions**

`src/api/Streak.Modules.Identity/IdentityServiceCollectionExtensions.cs`:

```csharp
namespace Streak.Modules.Identity;

public static class IdentityServiceCollectionExtensions
{
    public static IServiceCollection AddIdentityModule(this IServiceCollection services, IConfiguration configuration) =>
        services;
}
```

`src/api/Streak.Modules.Sync/SyncServiceCollectionExtensions.cs`:

```csharp
namespace Streak.Modules.Sync;

public static class SyncServiceCollectionExtensions
{
    public static IServiceCollection AddSyncModule(this IServiceCollection services, IConfiguration configuration) =>
        services;
}
```

`src/api/Streak.Modules.Reminders/RemindersServiceCollectionExtensions.cs`:

```csharp
namespace Streak.Modules.Reminders;

public static class RemindersServiceCollectionExtensions
{
    public static IServiceCollection AddRemindersModule(this IServiceCollection services, IConfiguration configuration) =>
        services;
}
```

- [ ] **Step 4: Reference modules from the host**

In `src/api/Streak.Api/Streak.Api.csproj`, add:

```xml
  <ItemGroup>
    <ProjectReference Include="..\Streak.Modules.Platform\Streak.Modules.Platform.csproj" />
    <ProjectReference Include="..\Streak.Modules.Persistence\Streak.Modules.Persistence.csproj" />
    <ProjectReference Include="..\Streak.Modules.Identity\Streak.Modules.Identity.csproj" />
    <ProjectReference Include="..\Streak.Modules.Sync\Streak.Modules.Sync.csproj" />
    <ProjectReference Include="..\Streak.Modules.Reminders\Streak.Modules.Reminders.csproj" />
  </ItemGroup>
```

Keep the existing OpenApi package.

- [ ] **Step 5: Build**

```bash
cd src/api && dotnet build --configuration Release
```

Expected: Build succeeded.

- [ ] **Step 6: Commit**

```bash
git add src/api
git commit -m "chore(api): scaffold modular monolith projects and empty shells"
```

---

### Task 2: Persistence — fail-fast connection string, context, migrate

**Files:**
- Create: `src/api/Streak.Modules.Persistence/AppDbContext.cs`
- Create: `src/api/Streak.Modules.Persistence/AppDbContextFactory.cs`
- Create: `src/api/Streak.Modules.Persistence/PersistenceServiceCollectionExtensions.cs`
- Create: `src/api/Streak.Api.Tests/PersistenceRegistrationTests.cs`

**Interfaces:**
- Consumes: `ConnectionStrings:Default`
- Produces:
  - `AddPersistence(this IServiceCollection, IConfiguration) → IServiceCollection`
  - `MigratePersistenceAsync(this WebApplication) → Task`
  - `AppDbContext`
  - Throws `InvalidOperationException` with message `ConnectionStrings:Default is required.` when the value is missing or whitespace

- [ ] **Step 1: Write the failing test**

`src/api/Streak.Api.Tests/PersistenceRegistrationTests.cs`:

```csharp
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Persistence;

namespace Streak.Api.Tests;

public sealed class PersistenceRegistrationTests
{
    [Fact]
    public void AddPersistence_throws_when_connection_string_missing()
    {
        var services = new ServiceCollection();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();

        var ex = Assert.Throws<InvalidOperationException>(() => services.AddPersistence(config));

        Assert.Equal("ConnectionStrings:Default is required.", ex.Message);
    }

    [Fact]
    public void AddPersistence_throws_when_connection_string_blank()
    {
        var services = new ServiceCollection();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Default"] = "   ",
            })
            .Build();

        var ex = Assert.Throws<InvalidOperationException>(() => services.AddPersistence(config));

        Assert.Equal("ConnectionStrings:Default is required.", ex.Message);
    }
}
```

`Streak.Api.Tests` needs a project reference to Persistence so the test compiles:

```bash
cd src/api && dotnet add Streak.Api.Tests/Streak.Api.Tests.csproj reference Streak.Modules.Persistence/Streak.Modules.Persistence.csproj
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd src/api && dotnet test --filter "FullyQualifiedName~PersistenceRegistrationTests" --configuration Release
```

Expected: FAIL (`AddPersistence` not found).

- [ ] **Step 3: Implement context, factory, and registration**

`src/api/Streak.Modules.Persistence/AppDbContext.cs`:

```csharp
using Microsoft.EntityFrameworkCore;

namespace Streak.Modules.Persistence;

public sealed class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }
}
```

`src/api/Streak.Modules.Persistence/AppDbContextFactory.cs`:

```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Streak.Modules.Persistence;

public sealed class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite("Data Source=streak.design.db")
            .Options;
        return new AppDbContext(options);
    }
}
```

`src/api/Streak.Modules.Persistence/PersistenceServiceCollectionExtensions.cs`:

```csharp
using Microsoft.AspNetCore.Builder;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Streak.Modules.Persistence;

public static class PersistenceServiceCollectionExtensions
{
    public const string ConnectionStringName = "Default";
    public const string MissingConnectionStringMessage = "ConnectionStrings:Default is required.";

    public static IServiceCollection AddPersistence(this IServiceCollection services, IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(ConnectionStringName);
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException(MissingConnectionStringMessage);

        EnsureDatabaseDirectory(connectionString);

        services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));
        return services;
    }

    public static async Task MigratePersistenceAsync(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.MigrateAsync();
    }

    static void EnsureDatabaseDirectory(string connectionString)
    {
        var builder = new SqliteConnectionStringBuilder(connectionString);
        var dataSource = builder.DataSource;
        if (string.IsNullOrWhiteSpace(dataSource) || dataSource is ":memory:")
            return;

        var directory = Path.GetDirectoryName(Path.GetFullPath(dataSource));
        if (!string.IsNullOrEmpty(directory))
            Directory.CreateDirectory(directory);
    }
}
```

- [ ] **Step 4: Run tests**

```bash
cd src/api && dotnet test --filter "FullyQualifiedName~PersistenceRegistrationTests" --configuration Release
```

Expected: PASS (2 tests). `MigratePersistenceAsync` is unused until Task 4; the solution still builds after Task 3 adds the migration.

- [ ] **Step 5: Commit**

```bash
git add src/api
git commit -m "feat(api): add SQLite persistence registration with fail-fast connection string"
```

---

### Task 3: Initial empty EF migration

**Files:**
- Create: `src/api/Streak.Modules.Persistence/Migrations/*`

**Interfaces:**
- Produces: migration `InitialCreate` that creates `__EFMigrationsHistory` only

- [ ] **Step 1: Install or update the EF tool**

```bash
dotnet tool update --global dotnet-ef --version 10.0.16 || dotnet tool install --global dotnet-ef --version 10.0.16
export PATH="$PATH:$HOME/.dotnet/tools"
```

- [ ] **Step 2: Add the migration**

```bash
cd src/api
dotnet ef migrations add InitialCreate \
  --project Streak.Modules.Persistence \
  --startup-project Streak.Modules.Persistence \
  --output-dir Migrations
```

If `--startup-project Streak.Modules.Persistence` fails because the class library is not a web host, retry with:

```bash
dotnet ef migrations add InitialCreate \
  --project Streak.Modules.Persistence \
  --startup-project Streak.Api \
  --output-dir Migrations
```

Expected: files under `Streak.Modules.Persistence/Migrations/`. The `Up` method must not create Subjects, Entries, or Identity tables.

- [ ] **Step 3: Build**

```bash
cd src/api && dotnet build --configuration Release
```

Expected: Build succeeded.

- [ ] **Step 4: Commit**

```bash
git add src/api/Streak.Modules.Persistence/Migrations
git commit -m "feat(api): add empty InitialCreate SQLite migration"
```

---

### Task 4: Platform endpoints

**Files:**
- Create: `src/api/Streak.Modules.Platform/IReadinessProbe.cs`
- Create: `src/api/Streak.Modules.Platform/PlatformServiceCollectionExtensions.cs`
- Create: `src/api/Streak.Modules.Platform/PlatformEndpointRouteBuilderExtensions.cs`
- Create: `src/api/Streak.Api.Tests/StreakApiFactory.cs`
- Create: `src/api/Streak.Api.Tests/ReadyzTests.cs`
- Modify: `src/api/Streak.Api/Program.cs`
- Modify: `src/api/Streak.Api/appsettings.Development.json`
- Modify: `src/api/Streak.Api.Tests/HealthzTests.cs`
- Modify: `src/api/Streak.Api.Tests/Streak.Api.Tests.csproj`

**Interfaces:**
- Consumes: `AddPersistence`, `MigratePersistenceAsync`, shell `AddX`
- Produces:
  - `IReadinessProbe.IsReadyAsync(CancellationToken) → Task<bool>`
  - `AddPlatform(this IServiceCollection) → IServiceCollection`
  - `MapPlatform(this IEndpointRouteBuilder) → IEndpointRouteBuilder`
  - Host still maps `/healthz` via `MapPlatform` (remove the inline `MapGet` in Program)

- [ ] **Step 1: Write failing host tests**

`src/api/Streak.Api.Tests/StreakApiFactory.cs`:

```csharp
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Streak.Api.Tests;

public sealed class StreakApiFactory : WebApplicationFactory<Program>
{
    public string DbPath { get; } = Path.Combine(Path.GetTempPath(), $"streak-test-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Default", $"Data Source={DbPath}");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        TryDelete(DbPath);
        TryDelete(DbPath + "-shm");
        TryDelete(DbPath + "-wal");
    }

    static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); }
        catch (IOException) { }
    }
}
```

Replace `src/api/Streak.Api.Tests/HealthzTests.cs` with:

```csharp
using System.Net;

namespace Streak.Api.Tests;

public sealed class HealthzTests : IClassFixture<StreakApiFactory>
{
    readonly HttpClient _client;

    public HealthzTests(StreakApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Healthz_returns_ok()
    {
        var response = await _client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal("ok", body);
    }
}
```

`src/api/Streak.Api.Tests/ReadyzTests.cs`:

```csharp
using System.Net;

namespace Streak.Api.Tests;

public sealed class ReadyzTests : IClassFixture<StreakApiFactory>
{
    readonly StreakApiFactory _factory;
    readonly HttpClient _client;

    public ReadyzTests(StreakApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Readyz_returns_ok_after_migrate()
    {
        Assert.True(File.Exists(_factory.DbPath));

        var response = await _client.GetAsync("/readyz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", await response.Content.ReadAsStringAsync());
    }
}
```

Add Platform reference:

```bash
cd src/api && dotnet add Streak.Api.Tests/Streak.Api.Tests.csproj reference Streak.Modules.Platform/Streak.Modules.Platform.csproj
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd src/api && dotnet test --filter "FullyQualifiedName~HealthzTests|FullyQualifiedName~ReadyzTests" --configuration Release
```

Expected: FAIL (`/readyz` 404, and/or host still starts without a connection string).

- [ ] **Step 3: Implement Platform + Persistence probe**

`src/api/Streak.Modules.Platform/IReadinessProbe.cs`:

```csharp
namespace Streak.Modules.Platform;

public interface IReadinessProbe
{
    Task<bool> IsReadyAsync(CancellationToken cancellationToken = default);
}
```

`src/api/Streak.Modules.Platform/PlatformServiceCollectionExtensions.cs`:

```csharp
namespace Streak.Modules.Platform;

public static class PlatformServiceCollectionExtensions
{
    public static IServiceCollection AddPlatform(this IServiceCollection services) => services;
}
```

`src/api/Streak.Modules.Platform/PlatformEndpointRouteBuilderExtensions.cs`:

```csharp
namespace Streak.Modules.Platform;

public static class PlatformEndpointRouteBuilderExtensions
{
    public static IEndpointRouteBuilder MapPlatform(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/healthz", () => Results.Text("ok"));
        endpoints.MapGet("/readyz", async (IReadinessProbe probe, CancellationToken ct) =>
        {
            if (await probe.IsReadyAsync(ct))
                return Results.Text("ok");
            return Results.Text("unavailable", statusCode: StatusCodes.Status503ServiceUnavailable);
        });
        return endpoints;
    }
}
```

`src/api/Streak.Modules.Persistence/SqliteReadinessProbe.cs`:

```csharp
using Streak.Modules.Platform;

namespace Streak.Modules.Persistence;

sealed class SqliteReadinessProbe : IReadinessProbe
{
    readonly AppDbContext _db;

    public SqliteReadinessProbe(AppDbContext db) => _db = db;

    public Task<bool> IsReadyAsync(CancellationToken cancellationToken = default) =>
        _db.Database.CanConnectAsync(cancellationToken);
}
```

In `AddPersistence`, after `AddDbContext`, register the probe:

```csharp
        services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));
        services.AddScoped<IReadinessProbe, SqliteReadinessProbe>();
        return services;
```

Add `using Streak.Modules.Platform;` to `PersistenceServiceCollectionExtensions.cs`.

- [ ] **Step 4: Thin the host**

Replace `src/api/Streak.Api/Program.cs` with:

```csharp
using Streak.Modules.Identity;
using Streak.Modules.Persistence;
using Streak.Modules.Platform;
using Streak.Modules.Reminders;
using Streak.Modules.Sync;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.UseUrls(builder.Configuration["Urls"] ?? "http://0.0.0.0:8080");

builder.Services.AddPlatform();
builder.Services.AddPersistence(builder.Configuration);
builder.Services.AddIdentityModule(builder.Configuration);
builder.Services.AddSyncModule(builder.Configuration);
builder.Services.AddRemindersModule(builder.Configuration);

var app = builder.Build();

await app.MigratePersistenceAsync();

app.MapPlatform();

app.Run();

public partial class Program;
```

Replace `src/api/Streak.Api/appsettings.Development.json` with:

```json
{
  "Logging": {
    "LogLevel": {
      "Default": "Information",
      "Microsoft.AspNetCore": "Warning"
    }
  },
  "ConnectionStrings": {
    "Default": "Data Source=data/streak.dev.db"
  }
}
```

Do **not** put a production connection string in `appsettings.json`. Container/env must supply `ConnectionStrings__Default`. For local `dotnet run` without Development environment, set the env var.

- [ ] **Step 5: Run tests**

```bash
cd src/api && dotnet test --configuration Release
```

Expected: all tests PASS, including `Healthz_returns_ok` and `Readyz_returns_ok_after_migrate`.

- [ ] **Step 6: Commit**

```bash
git add src/api
git commit -m "feat(api): map platform healthz/readyz and migrate SQLite on startup"
```

---

### Task 5: Readyz 503 and startup fail-fast

**Files:**
- Modify: `src/api/Streak.Api.Tests/ReadyzTests.cs`
- Create: `src/api/Streak.Api.Tests/StartupFailFastTests.cs`
- Create: `src/api/Streak.Api.Tests/UnreadyProbeFactory.cs`

**Interfaces:**
- Consumes: `StreakApiFactory`, `IReadinessProbe`
- Produces: tests for 503 and missing connection string at host start

- [ ] **Step 1: Write the failing tests**

`src/api/Streak.Api.Tests/UnreadyProbeFactory.cs`:

```csharp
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
```

Append to `ReadyzTests.cs` a new class (same file is fine):

```csharp
public sealed class ReadyzUnavailableTests : IClassFixture<UnreadyProbeFactory>
{
    readonly HttpClient _client;

    public ReadyzUnavailableTests(UnreadyProbeFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Readyz_returns_503_when_probe_fails()
    {
        var response = await _client.GetAsync("/readyz");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("unavailable", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Healthz_still_ok_when_not_ready()
    {
        var response = await _client.GetAsync("/healthz");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("ok", await response.Content.ReadAsStringAsync());
    }
}
```

`src/api/Streak.Api.Tests/StartupFailFastTests.cs`:

```csharp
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
```

- [ ] **Step 2: Run tests**

```bash
cd src/api && dotnet test --filter "FullyQualifiedName~Readyz|FullyQualifiedName~StartupFailFast" --configuration Release
```

Expected: PASS. If `Host_fails_when_connection_string_missing` does not throw because Development config still supplies a string, the `UseSetting` empty value must win; if it does not, set `builder.UseEnvironment("Production")` in that factory.

- [ ] **Step 3: Commit**

```bash
git add src/api/Streak.Api.Tests
git commit -m "test(api): cover readyz 503 and missing connection string fail-fast"
```

---

### Task 6: API-only host and Docker image

**Files:**
- Modify: `Dockerfile`
- Delete: `src/api/Streak.Api/wwwroot/.gitkeep` (and the empty `wwwroot` folder if unused)
- Modify: `src/api/Streak.Api/Streak.Api.http` (point at `/healthz` and `/readyz`)

**Interfaces:**
- Consumes: API-only `Program.cs` from Task 4
- Produces: image that answers `/healthz` and `/readyz` with a mounted `/app/data` volume

- [ ] **Step 1: Replace the Dockerfile**

`Dockerfile`:

```dockerfile
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src/api
COPY src/api/Streak.sln ./
COPY src/api/Streak.Api/Streak.Api.csproj Streak.Api/
COPY src/api/Streak.Api.Tests/Streak.Api.Tests.csproj Streak.Api.Tests/
COPY src/api/Streak.Modules.Platform/Streak.Modules.Platform.csproj Streak.Modules.Platform/
COPY src/api/Streak.Modules.Persistence/Streak.Modules.Persistence.csproj Streak.Modules.Persistence/
COPY src/api/Streak.Modules.Identity/Streak.Modules.Identity.csproj Streak.Modules.Identity/
COPY src/api/Streak.Modules.Sync/Streak.Modules.Sync.csproj Streak.Modules.Sync/
COPY src/api/Streak.Modules.Reminders/Streak.Modules.Reminders.csproj Streak.Modules.Reminders/
RUN dotnet restore
COPY src/api/ ./
RUN dotnet publish Streak.Api/Streak.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
ENV ASPNETCORE_URLS=http://0.0.0.0:8080
ENV ConnectionStrings__Default="Data Source=/app/data/streak.db"
COPY --from=api-build /app/publish .
RUN mkdir -p /app/data
VOLUME ["/app/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD curl -f http://localhost:8080/healthz || exit 1
ENTRYPOINT ["dotnet", "Streak.Api.dll"]
```

If the `aspnet:10.0` image runs as non-root `APP_UID`, chown `/app/data` to that user before `USER`. Verify with `docker run --rm --entrypoint id streak:local`. If uid is not 0, add:

```dockerfile
RUN mkdir -p /app/data && chown -R $APP_UID /app/data
USER $APP_UID
```

- [ ] **Step 2: Drop unused wwwroot and update the http file**

```bash
rm -rf src/api/Streak.Api/wwwroot
```

`src/api/Streak.Api/Streak.Api.http`:

```
@Streak.Api_HostAddress = http://localhost:8080

GET {{Streak.Api_HostAddress}}/healthz

###

GET {{Streak.Api_HostAddress}}/readyz
```

- [ ] **Step 3: Build and smoke the image**

```bash
docker build -t streak:local .
docker volume create streak-data-local
docker run --rm -d --name streak-api-smoke -p 8080:8080 -v streak-data-local:/app/data streak:local
sleep 3
curl -sf http://localhost:8080/healthz
curl -sf http://localhost:8080/readyz
curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/
docker stop streak-api-smoke
```

Expected:
- `/healthz` body `ok`
- `/readyz` body `ok`
- `/` is **not** `200` HTML (API-only; 404 is correct)

- [ ] **Step 4: Commit**

```bash
git add Dockerfile src/api/Streak.Api
git commit -m "build: publish an API-only image with SQLite on /app/data"
```

---

### Task 7: Ops docs

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `CLAUDE.md`
- Modify: `docs/cli/README.md`
- Modify: `docs/docker-compose.streak.example.yml` only if the healthcheck or volume story is wrong (it already mounts `streak_data:/app/data` and checks `/healthz`)

**Interfaces:**
- Produces: local/Docker instructions that match the new host

- [ ] **Step 1: Uncomment the connection string in `.env.example`**

```
# Used on VPS alongside docker-compose (ADR-0008). Never commit a real .env.
IMAGE_TAG=latest
ASPNETCORE_ENVIRONMENT=Production
ConnectionStrings__Default=Data Source=/app/data/streak.db
# Authentication__Google__ClientId=
# Authentication__Google__ClientSecret=
# Vapid__PublicKey=
# Vapid__PrivateKey=
# Vapid__Subject=mailto:you@example.com
```

- [ ] **Step 2: Update README.md Docker/verify section**

Keep web commands. Replace API/Docker bits so:

```bash
# API
cd src/api && ASPNETCORE_ENVIRONMENT=Development dotnet run --project Streak.Api
# GET http://localhost:8080/healthz → ok
# GET http://localhost:8080/readyz → ok  (creates Streak.Api/data/streak.dev.db)

# Docker (API-only)
docker build -t streak:local .
docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local
```

- [ ] **Step 3: Update CLAUDE.md overview and architecture**

State that this slice is an API-only modular monolith: `/healthz`, `/readyz`, SQLite via Persistence, UI still on Pages. Remove the sentence that the Dockerfile still copies the UI into `wwwroot`. Keep `Program.cs` partial note. Docker command must include the data volume.

- [ ] **Step 4: Append the session log in `docs/cli/README.md`**

```
| 2026-12-19 | Backend ops slice implemented: modular monolith, SQLite, /healthz + /readyz, API-only Docker. From `src/api`: `dotnet test`. From repo root: `docker build -t streak:local .` then `docker run --rm -p 8080:8080 -v streak-data:/app/data streak:local`. |
```

- [ ] **Step 5: Commit**

```bash
git add .env.example README.md CLAUDE.md docs/cli/README.md
git commit -m "docs: API-only modular host, SQLite volume, health and ready commands"
```

Do not commit `docs/` files the user did not ask for beyond this plan’s listed paths. `docs/cli/README.md` is the session CLI log the repo already maintains.

---

## Spec coverage

| Spec requirement | Task |
|---|---|
| Modular projects + shells | 1 |
| One SQLite DB, Persistence owns it | 2–4 |
| `ConnectionStrings:Default`, fail-fast | 2, 5 |
| `Migrate()` on startup | 3–4 |
| Empty first migration | 3 |
| `/healthz` liveness | 4 |
| `/readyz` 200/503 | 4–5 |
| API-only Dockerfile, no SPA fallback | 6 |
| `.env` + compose volume | 7 (compose example already correct) |
| Tests with temp SQLite | 4–5 |
| No Aspire / Litestream / auth / sync | all tasks (not added) |

## Execution handoff

Plan complete. After the user picks an execution mode, implement task-by-task. Do not start implementation until that choice is made.
