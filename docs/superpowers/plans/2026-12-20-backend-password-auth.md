# Password auth (cookie PWA + token API) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship password register/login/logout with a 90-day sliding PWA cookie session and a parallel access+refresh token API. Habits stay local.

**Architecture:** Persistence owns `AppDbContext` as `IdentityDbContext<ApplicationUser>` plus `RefreshToken`. Identity owns HTTP auth, cookie/JWT options, FluentValidation, and CORS/CSRF constants. Host registers Persistence then Identity, maps Identity endpoints, and fails fast without a JWT signing key. The PWA calls cookie routes with `credentials: 'include'` and never stores JWTs.

**Tech Stack:** .NET 10, ASP.NET Core Identity, JWT Bearer `10.0.x`, EF Core SQLite `10.0.16`, FluentValidation `12.2.0` (manual validation; do not use deprecated `FluentValidation.AspNetCore`), xUnit, `WebApplicationFactory<Program>`, Svelte 5, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-backend-password-auth-design.md`

## Global Constraints

- Runtime: C# / ASP.NET Core / `net10.0`. No Aspire. No Litestream. No sync, Google, passkey, email, or reminders.
- One SQLite database. Persistence owns migrations.
- UI origin: `https://habit.datmai.net`. API origin: `https://api.habit.datmai.net`. Local API: `http://localhost:5042`. Local Vite: `http://localhost:5173`.
- Cookie: `HttpOnly`, `Secure` in Production, `SameSite=Lax`, host-only, persistent, 90-day sliding.
- Access JWT: 15 minutes (`expiresIn` 900). Refresh token: 90-day sliding, hashed at rest, rotated on refresh.
- CSRF header: `X-Streak-Request: 1` on cookie register/login/logout.
- JWT signing key: `Authentication:Jwt:SigningKey`, minimum 32 characters, fail-fast if missing.
- Data Protection keys: `/app/data/keys` in container, `data/keys` locally. No certificate protection.
- Password: minimum 8 characters. No extra composition rules.
- Error JSON: `{ "error": "<message>" }` with the spec’s exact strings.
- EF mapping: Fluent API only. One `IEntityTypeConfiguration<T>` file per entity. `AppDbContext.OnModelCreating` only calls `base.OnModelCreating` and `builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly)`. No inline `builder.Entity<...>` mapping. No data annotations for keys, indexes, or column lengths.
- Keep `public partial class Program;`.
- `dotnet-ef` version `10.0.16`.
- Commands run from repo root unless a step says otherwise.
- Do not commit Data Protection key files or `*.db`.

## File map

| Path | Responsibility |
|---|---|
| `src/api/Streak.Modules.Identity/ApplicationUser.cs` | `IdentityUser` + `CreatedAt` |
| `src/api/Streak.Modules.Identity/AuthConstants.cs` | Header, CORS policy, JWT issuer/audience, error strings |
| `src/api/Streak.Modules.Identity/IRefreshTokenStore.cs` | Refresh-token persistence contract |
| `src/api/Streak.Modules.Identity/AuthContracts.cs` | Request/response DTOs + static mappers |
| `src/api/Streak.Modules.Identity/AuthValidators.cs` | FluentValidation for email/password and refresh body |
| `src/api/Streak.Modules.Identity/IdentityServiceCollectionExtensions.cs` | Identity, cookie, JWT, validators, Data Protection, CORS |
| `src/api/Streak.Modules.Identity/IdentityEndpointRouteBuilderExtensions.cs` | Cookie + token routes + `/auth/me` |
| `src/api/Streak.Modules.Identity/JwtTokenService.cs` | Issue access JWT |
| `src/api/Streak.Modules.Persistence/RefreshToken.cs` | Refresh token row |
| `src/api/Streak.Modules.Persistence/Configurations/ApplicationUserConfiguration.cs` | Fluent map for `ApplicationUser.CreatedAt` |
| `src/api/Streak.Modules.Persistence/Configurations/RefreshTokenConfiguration.cs` | Fluent map for `RefreshToken` keys and indexes |
| `src/api/Streak.Modules.Persistence/EfRefreshTokenStore.cs` | `IRefreshTokenStore` |
| `src/api/Streak.Modules.Persistence/AppDbContext.cs` | `IdentityDbContext<ApplicationUser>` + `ApplyConfigurationsFromAssembly` |
| `src/api/Streak.Modules.Persistence/PersistenceServiceCollectionExtensions.cs` | DbContext, Identity stores, refresh store |
| `src/api/Streak.Modules.Persistence/Migrations/` | `IdentityAndRefreshTokens` |
| `src/api/Streak.Api/Program.cs` | CORS, auth middleware, `MapIdentityModule` |
| `src/api/Streak.Api/appsettings.Development.json` | Local JWT key + keys path |
| `src/api/Streak.Api.Tests/StreakApiFactory.cs` | Temp DB, JWT key, keys path |
| `src/api/Streak.Api.Tests/CookieAuthTests.cs` | Cookie register/login/logout/me/CSRF/CORS |
| `src/api/Streak.Api.Tests/TokenAuthTests.cs` | Token register/login/refresh/logout/Bearer `/auth/me` |
| `src/api/Streak.Api.Tests/StartupFailFastTests.cs` | Missing JWT key |
| `src/web/src/lib/api.ts` | API base URL + credentialed fetch helpers |
| `src/web/src/lib/auth.svelte.ts` | Session email state |
| `src/web/src/routes/Login.svelte` | Email/password sign-in and create account |
| `src/web/src/routes/Settings.svelte` | Signed-in email + Sign out |
| `src/web/src/main.ts` | Non-blocking `/auth/me` |
| `.env.example`, `README.md`, `CLAUDE.md`, `docs/cli/README.md` | JWT key, keys path, auth commands |
| `.gitignore` | Ignore `**/data/keys/` |

`Streak.Modules.Persistence` references `Streak.Modules.Identity`. Identity does not reference Persistence.

---

### Task 1: Identity schema on the shared DbContext

**Files:**
- Create: `src/api/Streak.Modules.Identity/ApplicationUser.cs`
- Create: `src/api/Streak.Modules.Persistence/RefreshToken.cs`
- Create: `src/api/Streak.Modules.Persistence/Configurations/ApplicationUserConfiguration.cs`
- Create: `src/api/Streak.Modules.Persistence/Configurations/RefreshTokenConfiguration.cs`
- Modify: `src/api/Streak.Modules.Identity/Streak.Modules.Identity.csproj`
- Modify: `src/api/Streak.Modules.Persistence/Streak.Modules.Persistence.csproj`
- Modify: `src/api/Streak.Modules.Persistence/AppDbContext.cs`
- Modify: `src/api/Streak.Api.Tests/ReadyzTests.cs`
- Create: migration `IdentityAndRefreshTokens`

**Interfaces:**
- Produces: `ApplicationUser` with `DateTimeOffset CreatedAt`; `RefreshToken` with `Guid Id`, `string UserId`, `string TokenHash`, `DateTimeOffset ExpiresAt`, `DateTimeOffset CreatedAt`, `DateTimeOffset? RevokedAt`; `AppDbContext : IdentityDbContext<ApplicationUser>` with `DbSet<RefreshToken> RefreshTokens`

- [ ] **Step 1: Write the failing schema test**

Add to `ReadyzTests.cs`:

```csharp
[Fact]
public async Task Migrate_creates_identity_and_refresh_tables()
{
    using var factory = new StreakApiFactory();
    _ = factory.CreateClient();
    await using var connection = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={factory.DbPath}");
    await connection.OpenAsync();
    await using var command = connection.CreateCommand();
    command.CommandText = "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('AspNetUsers','RefreshTokens')";
    var count = (long)(await command.ExecuteScalarAsync())!;
    Assert.Equal(2, count);
}
```

- [ ] **Step 2: Run the test and confirm it fails**

Run: `dotnet test src/api --filter FullyQualifiedName~ReadyzTests.Migrate_creates_identity_and_refresh_tables`
Expected: FAIL (`count` is 0)

- [ ] **Step 3: Add packages, types, context, and migration**

Identity csproj — keep `Microsoft.NET.Sdk` and add:

```xml
<ItemGroup>
  <PackageReference Include="Microsoft.Extensions.Identity.Stores" Version="10.0.0" />
</ItemGroup>
```

If restore fails, use the latest `10.0.*` that restore accepts.

Persistence csproj — add:

```xml
<ItemGroup>
  <PackageReference Include="Microsoft.AspNetCore.Identity.EntityFrameworkCore" Version="10.0.0" />
  <ProjectReference Include="..\Streak.Modules.Identity\Streak.Modules.Identity.csproj" />
</ItemGroup>
```

`ApplicationUser.cs`:

```csharp
using Microsoft.AspNetCore.Identity;

namespace Streak.Modules.Identity;

public sealed class ApplicationUser : IdentityUser
{
    public DateTimeOffset CreatedAt { get; set; }
}
```

`RefreshToken.cs`:

```csharp
namespace Streak.Modules.Persistence;

public sealed class RefreshToken
{
    public Guid Id { get; set; }
    public string UserId { get; set; } = "";
    public string TokenHash { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}
```

`Configurations/ApplicationUserConfiguration.cs`:

```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Identity;

namespace Streak.Modules.Persistence.Configurations;

public sealed class ApplicationUserConfiguration : IEntityTypeConfiguration<ApplicationUser>
{
    public void Configure(EntityTypeBuilder<ApplicationUser> builder)
    {
        builder.Property(x => x.CreatedAt).IsRequired();
    }
}
```

`Configurations/RefreshTokenConfiguration.cs`:

```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Streak.Modules.Persistence.Configurations;

public sealed class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshToken>
{
    public void Configure(EntityTypeBuilder<RefreshToken> builder)
    {
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => x.TokenHash).IsUnique();
        builder.HasIndex(x => x.UserId);
        builder.Property(x => x.UserId).HasMaxLength(450).IsRequired();
        builder.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
        builder.Property(x => x.ExpiresAt).IsRequired();
        builder.Property(x => x.CreatedAt).IsRequired();
    }
}
```

`AppDbContext.cs`:

```csharp
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Streak.Modules.Identity;

namespace Streak.Modules.Persistence;

public sealed class AppDbContext : IdentityDbContext<ApplicationUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}
```

Create the migration from `src/api`:

```bash
dotnet ef migrations add IdentityAndRefreshTokens --project Streak.Modules.Persistence --startup-project Streak.Api --output-dir Migrations
```

Confirm the new migration creates Identity tables and `RefreshTokens`. Do not add Subjects/Entries/SyncVersion.

- [ ] **Step 4: Run API tests**

Run: `dotnet test src/api`
Expected: PASS, including the new schema test and existing health/ready tests.

- [ ] **Step 5: Commit**

```bash
git add src/api
git commit -m "feat(api): add Identity and RefreshTokens schema"
```

---

### Task 2: JWT fail-fast, Data Protection keys, CORS, test host settings

**Files:**
- Create: `src/api/Streak.Modules.Identity/AuthConstants.cs`
- Modify: `src/api/Streak.Modules.Identity/IdentityServiceCollectionExtensions.cs`
- Modify: `src/api/Streak.Modules.Identity/Streak.Modules.Identity.csproj`
- Modify: `src/api/Streak.Modules.Persistence/PersistenceServiceCollectionExtensions.cs`
- Modify: `src/api/Streak.Api/Program.cs`
- Modify: `src/api/Streak.Api/appsettings.Development.json`
- Modify: `src/api/Streak.Api.Tests/StreakApiFactory.cs`
- Modify: `src/api/Streak.Api.Tests/StartupFailFastTests.cs`
- Create: `src/api/Streak.Api.Tests/CorsTests.cs`
- Modify: `.gitignore`

**Interfaces:**
- Produces: `AuthConstants.RequestHeaderName = "X-Streak-Request"`, `AuthConstants.RequestHeaderValue = "1"`, `AuthConstants.CorsPolicyName = "Pages"`, `AuthConstants.JwtIssuer = "streak-api"`, `AuthConstants.JwtAudience = "streak-clients"`. Host fails when `Authentication:Jwt:SigningKey` is missing or shorter than 32 chars.

- [ ] **Step 1: Write failing tests**

`StartupFailFastTests.cs` — add:

```csharp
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
```

`CorsTests.cs`:

```csharp
using System.Net;

namespace Streak.Api.Tests;

public sealed class CorsTests : IClassFixture<StreakApiFactory>
{
    readonly HttpClient _client;
    public CorsTests(StreakApiFactory factory) => _client = factory.CreateClient();

    [Fact]
    public async Task Preflight_from_pages_origin_allows_credentials_and_csrf_header()
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/auth/login");
        request.Headers.Add("Origin", "https://habit.datmai.net");
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,x-streak-request");

        var response = await _client.SendAsync(request);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal("https://habit.datmai.net", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", response.Headers.GetValues("Access-Control-Allow-Credentials").Single());
    }
}
```

- [ ] **Step 2: Run tests and confirm they fail**

Run: `dotnet test src/api --filter "FullyQualifiedName~Host_fails_when_jwt_signing_key_missing|FullyQualifiedName~CorsTests"`
Expected: FAIL

- [ ] **Step 3: Implement host plumbing**

Identity csproj packages:

```xml
<PackageReference Include="FluentValidation" Version="12.2.0" />
<PackageReference Include="Microsoft.AspNetCore.Authentication.JwtBearer" Version="10.0.0" />
```

Use latest `10.0.*` if `10.0.0` does not restore.

`AuthConstants.cs` — include all spec error strings as constants (`MissingHeader`, `InvalidCredentials`, `DuplicateEmail`, `Unauthorized`, `InvalidEmail`, `PasswordTooShort`).

`AddIdentityModule` must:

1. Read `Authentication:Jwt:SigningKey`. If null/whitespace or length &lt; 32, throw `InvalidOperationException` whose message contains `Authentication:Jwt:SigningKey`.
2. Resolve `DataProtection:KeysPath`. Default Development: `data/keys`. Default otherwise: `/app/data/keys`. `Directory.CreateDirectory`. `AddDataProtection().PersistKeysToFileSystem(...)`.
3. `AddIdentity<ApplicationUser, IdentityRole>(options => { options.Password.RequiredLength = 8; options.Password.RequireDigit = false; options.Password.RequireLowercase = false; options.Password.RequireUppercase = false; options.Password.RequireNonAlphanumeric = false; options.User.RequireUniqueEmail = true; options.SignIn.RequireConfirmedEmail = false; })`.
4. Cookie: `HttpOnly = true`, `SameSite = SameSiteMode.Lax`, `ExpireTimeSpan = TimeSpan.FromDays(90)`, `SlidingExpiration = true`, `Cookie.SecurePolicy = Secure` in Production and `SameAsRequest` in Development. Do not set `Cookie.Domain`.
5. JWT bearer: issuer `streak-api`, audience `streak-clients`, symmetric key from the signing key, `MapInboundClaims = false`.
6. CORS policy `Pages`: origins `https://habit.datmai.net` and `http://localhost:5173`, `AllowCredentials()`, headers `Content-Type` and `X-Streak-Request`, methods `GET` `POST` `OPTIONS`.

Host registration order stays `AddPersistence` then `AddIdentityModule`.

`AddPersistence` after `AddDbContext` registers Identity stores (Persistence already references Identity, so it can see `AppDbContext`):

```csharp
services.AddIdentityCore<ApplicationUser>()
    .AddRoles<IdentityRole>()
    .AddEntityFrameworkStores<AppDbContext>()
    .AddSignInManager()
    .AddDefaultTokenProviders();
```

Do not register `IRefreshTokenStore` in this task. Task 4 adds `services.AddScoped<IRefreshTokenStore, EfRefreshTokenStore>();` to `AddPersistence`.

`AddIdentityModule` configures password options, `IdentityConstants.ApplicationScheme` cookie flags, JWT bearer, Data Protection, CORS, and signing-key fail-fast. It must not call `AddEntityFrameworkStores`. Do not call `AddIdentity` in both modules.

`Program.cs` after `Build`:

```csharp
app.UseCors(AuthConstants.CorsPolicyName);
app.UseAuthentication();
app.UseAuthorization();
app.MapPlatform();
app.MapIdentityModule();
```

Add `MapIdentityModule` as an empty mapper in this task so the host compiles; Task 3 fills routes.

`StreakApiFactory.ConfigureWebHost`:

```csharp
builder.UseSetting("ConnectionStrings:Default", $"Data Source={DbPath}");
builder.UseSetting("Authentication:Jwt:SigningKey", "test-signing-key-32-characters!!");
builder.UseSetting("DataProtection:KeysPath", KeysPath);
builder.UseSetting("ASPNETCORE_ENVIRONMENT", "Development");
```

`appsettings.Development.json` add:

```json
"Authentication": { "Jwt": { "SigningKey": "dev-signing-key-32-characters!!!" } },
"DataProtection": { "KeysPath": "data/keys" }
```

`.gitignore` add:

```
**/data/keys/
```

- [ ] **Step 4: Run API tests**

Run: `dotnet test src/api`
Expected: PASS. Existing connection-string fail-fast still passes. Factory still creates clients because the test signing key is set.

- [ ] **Step 5: Commit**

```bash
git add src/api .gitignore
git commit -m "feat(api): add auth host plumbing, CORS, and JWT fail-fast"
```

---

### Task 3: Cookie register, login, logout, and `/auth/me`

**Files:**
- Create: `src/api/Streak.Modules.Identity/AuthContracts.cs`
- Create: `src/api/Streak.Modules.Identity/AuthValidators.cs`
- Create: `src/api/Streak.Modules.Identity/IRefreshTokenStore.cs` (interface only; implementation in Task 4)
- Create: `src/api/Streak.Modules.Identity/IdentityEndpointRouteBuilderExtensions.cs`
- Create: `src/api/Streak.Api.Tests/CookieAuthTests.cs`

**Interfaces:**
- Consumes: `ApplicationUser`, `AuthConstants`, Identity `UserManager`/`SignInManager`
- Produces: `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` (cookie). `EmailPasswordRequest(string Email, string Password)` with `ToNewUser()` setting `UserName` and `Email` to the trimmed email and `CreatedAt = DateTimeOffset.UtcNow`. `AuthEmailResponse(string Email)`.

- [ ] **Step 1: Write failing cookie tests**

`CookieAuthTests.cs` uses `StreakApiFactory` with `CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = true })`. Helper:

```csharp
static HttpRequestMessage CookieWrite(HttpMethod method, string path, object? body = null)
{
    var request = new HttpRequestMessage(method, path);
    request.Headers.Add("X-Streak-Request", "1");
    if (body is not null)
        request.Content = JsonContent.Create(body);
    return request;
}
```

Tests:

1. `Register_sets_cookie_and_me_returns_email` — POST `/auth/register` `{ email: "a@example.com", password: "password1" }` → 200, body email, GET `/auth/me` → 200 same email, response has `Set-Cookie`.
2. `Login_without_csrf_header_returns_400` — POST `/auth/login` with body and no header → 400, body contains `Missing request header.`
3. `Duplicate_register_returns_409`
4. `Bad_password_returns_401` with `Email or password is incorrect.`
5. `Logout_then_me_returns_401`
6. `Short_password_returns_400`

- [ ] **Step 2: Run tests and confirm they fail**

Run: `dotnet test src/api --filter FullyQualifiedName~CookieAuthTests`
Expected: FAIL (404)

- [ ] **Step 3: Implement cookie routes**

Validators: email required + email format; password minimum 8.

On validation failure return `Results.Json(new { error = firstMessage }, statusCode: 400)`.

CSRF: if header `X-Streak-Request` is not `1`, return 400 `{ error: "Missing request header." }` **before** Identity calls. Apply to register, login, logout. Do not apply to GET `/auth/me`.

Register:

- Duplicate email → 409 `{ error: "An account with this email already exists." }`
- `CreateAsync`, set `EmailConfirmed = true` if needed, `SignInAsync` with `isPersistent: true`
- 200 `{ email }`

Login:

- `PasswordSignInAsync(email, password, isPersistent: true, lockoutOnFailure: true)`
- failure → 401 `{ error: "Email or password is incorrect." }`
- success → 200 `{ email }`

Logout: `SignOutAsync`, 204.

`GET /auth/me`: if `User.Identity?.IsAuthenticated != true` → 401 `{ error: "Unauthorized." }`. Else 200 `{ email }` from `UserManager.GetUserAsync`.

Map routes in `MapIdentityModule`.

- [ ] **Step 4: Run cookie tests**

Run: `dotnet test src/api --filter FullyQualifiedName~CookieAuthTests`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/api
git commit -m "feat(api): add cookie register, login, logout, and me"
```

---

### Task 4: Token register, login, refresh, logout, Bearer `/auth/me`

**Files:**
- Create: `src/api/Streak.Modules.Identity/JwtTokenService.cs`
- Create: `src/api/Streak.Modules.Persistence/EfRefreshTokenStore.cs`
- Modify: `src/api/Streak.Modules.Identity/IRefreshTokenStore.cs`
- Modify: `src/api/Streak.Modules.Identity/IdentityEndpointRouteBuilderExtensions.cs`
- Modify: `src/api/Streak.Modules.Identity/AuthContracts.cs`
- Create: `src/api/Streak.Api.Tests/TokenAuthTests.cs`

**Interfaces:**
- Produces: `TokenResponse(string AccessToken, string RefreshToken, int ExpiresIn, string Email)` with `ExpiresIn = 900`
- Produces: `IRefreshTokenStore.IssueAsync(string userId, CancellationToken)`, `RotateAsync(string rawRefreshToken, CancellationToken)` → `(string UserId, string NewRawToken)?`, `RevokeAsync(string rawRefreshToken, CancellationToken)`
- Raw refresh token: 32 random bytes, base64url. Store SHA-256 hex in `TokenHash`. Never store the raw token.

- [ ] **Step 1: Write failing token tests**

1. Token register returns access+refresh+expiresIn 900+email and **no** `Set-Cookie` containing `Identity.Application`.
2. `GET /auth/me` with `Authorization: Bearer {access}` returns email.
3. Refresh returns a new pair; old refresh then 401.
4. Token logout then refresh with that token → 401.
5. Token login with bad password → 401 same message as cookie login.

- [ ] **Step 2: Run tests and confirm they fail**

Run: `dotnet test src/api --filter FullyQualifiedName~TokenAuthTests`
Expected: FAIL (404)

- [ ] **Step 3: Implement store, JWT, and routes**

`JwtTokenService.CreateAccessToken(ApplicationUser user)` writes `sub` = user.Id, `email` = user.Email, exp now+15 minutes.

`EfRefreshTokenStore.IssueAsync`: create raw token, save hash, expiry now+90 days.

`RotateAsync`: find by hash, reject if missing/revoked/expired, set `RevokedAt`, issue a new row, return new raw token.

Token routes do not check CSRF and do not call `SignInAsync`.

`GET /auth/me` must succeed for cookie **or** Bearer. Configure authentication so both schemes are tried. Easiest: default authenticate scheme a policy scheme that forwards to Bearer when `Authorization` starts with `Bearer `, otherwise cookie.

- [ ] **Step 4: Run all API tests**

Run: `dotnet test src/api`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/api
git commit -m "feat(api): add token register, refresh, and Bearer me"
```

---

### Task 5: PWA auth client and Login page

**Files:**
- Create: `src/web/src/lib/api.ts`
- Create: `src/web/src/lib/auth.svelte.ts`
- Modify: `src/web/src/routes/Login.svelte`
- Modify: `src/web/src/routes/Login.test.ts`

**Interfaces:**
- Produces: `API_BASE` = `import.meta.env.DEV ? 'http://localhost:5042' : 'https://api.habit.datmai.net'`
- Produces: `authRequest(path, init)` always sets `credentials: 'include'` and `X-Streak-Request: 1` on POST
- Produces: `auth.email: string | null`, `auth.refresh()`, `auth.login(email, password)`, `auth.register(email, password)`, `auth.logout()`

- [ ] **Step 1: Write failing Login tests**

Replace the disabled-controls test with:

```ts
it('enables email and password, keeps Google and passkey disabled', () => {
  render(Login)
  expect(screen.getByLabelText(/^email$/i)).not.toBeDisabled()
  expect(screen.getByLabelText(/password/i)).not.toBeDisabled()
  expect(screen.getByRole('button', { name: /google/i })).toBeDisabled()
  expect(screen.getByRole('button', { name: /passkey/i })).toBeDisabled()
  expect(screen.queryByText('Accounts coming soon')).not.toBeInTheDocument()
})

it('signs in and navigates home', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (String(url).endsWith('/auth/me')) return new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })
    return new Response(JSON.stringify({ email: 'a@example.com' }), { status: 200 })
  }))
  render(Login)
  await fireEvent.input(screen.getByLabelText(/^email$/i), { target: { value: 'a@example.com' } })
  await fireEvent.input(screen.getByLabelText(/password/i), { target: { value: 'password1' } })
  await fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(router.path).toBe('/')
})
```

Keep the Use without login test.

- [ ] **Step 2: Run web tests and confirm they fail**

Run: `cd src/web && npm test -- src/routes/Login.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement client and Login UI**

Login form: label **Email** (not “Email or username”), password, **Sign in**, **Create account**, disabled Google/passkey, **Use without login**. Show API `error` in `role="alert"`. On success `router.go('/')`.

If `/auth/me` returns 200 on mount, `router.go('/')`.

- [ ] **Step 4: Run Login tests and check**

Run: `cd src/web && npm test -- src/routes/Login.test.ts && npm run check`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/web
git commit -m "feat(web): enable password sign-in and register"
```

---

### Task 6: Settings sign-out and non-blocking session restore

**Files:**
- Modify: `src/web/src/routes/Settings.svelte`
- Modify: `src/web/src/lib/ui/settings.test.ts`
- Modify: `src/web/src/main.ts`
- Modify: `src/web/src/App.svelte` if Settings needs the auth store

**Interfaces:**
- Consumes: `auth.email`, `auth.logout()`, `auth.refresh()`
- Settings signed in: show email and button **Sign out**
- Settings signed out: **Sign in** still goes to `#/login`

- [ ] **Step 1: Write failing Settings tests**

```ts
it('shows Sign out when signed in', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ email: 'a@example.com' }), { status: 200 })))
  const { auth } = await import('../auth.svelte')
  await auth.refresh()
  setup(withSubject())
  expect(screen.getByText('a@example.com')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
})
```

- [ ] **Step 2: Run Settings tests and confirm they fail**

Run: `cd src/web && npm test -- src/lib/ui/settings.test.ts`
Expected: FAIL

- [ ] **Step 3: Wire Settings and startup**

`main.ts`: after creating the store, `void auth.refresh()`. Do not await before `mount`. Home still paints immediately.

Settings account section: if `auth.email`, show that email and Sign out; else existing Sign in button.

- [ ] **Step 4: Run web tests and check**

Run: `cd src/web && npm test && npm run check`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/web
git commit -m "feat(web): restore session and sign out from Settings"
```

---

### Task 7: Config and architecture docs

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `CLAUDE.md`
- Modify: `docs/cli/README.md`

**Interfaces:**
- Produces: documented local JWT key, keys path, and auth endpoints

- [ ] **Step 1: Update `.env.example`**

Add uncommented placeholders:

```
Authentication__Jwt__SigningKey=
DataProtection__KeysPath=/app/data/keys
```

- [ ] **Step 2: Update README and CLAUDE**

State that password auth exists: cookie routes for the PWA, token routes for a future native client, habits still local, UI calls `api.habit.datmai.net`. Identity is no longer an empty shell. Local `dotnet run` needs the Development signing key already in `appsettings.Development.json`.

- [ ] **Step 3: Update CLI session log**

Add a 2026-12-20 row: password auth implemented; local API `http://localhost:5042`; web `npm run dev` talks to that origin.

- [ ] **Step 4: Run full verification**

```bash
dotnet test src/api
cd src/web && npm test && npm run check
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add .env.example README.md CLAUDE.md docs/cli/README.md
git commit -m "docs: record password auth endpoints and config"
```

---

## Spec coverage

| Spec requirement | Task |
|---|---|
| Identity + RefreshTokens schema | 1 |
| JWT fail-fast, Data Protection keys, CORS, cookie flags | 2 |
| Cookie register/login/logout/me, CSRF, error strings | 3 |
| Token routes, refresh rotation, Bearer `/auth/me` | 4 |
| Login UI | 5 |
| Settings sign-out, non-blocking `/auth/me` | 6 |
| `.env.example`, deploy notes | 7 |
| Habits stay local / no `/sync` | all tasks (no sync files) |

## Execution handoff

Plan complete when this file is committed. Implementation starts only after the user chooses subagent-driven or inline execution.
