using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;

namespace Streak.Modules.Identity;

public static class IdentityServiceCollectionExtensions
{
    public const string JwtSigningKeyConfigPath = "Authentication:Jwt:SigningKey";
    public const string DataProtectionKeysPathConfigPath = "DataProtection:KeysPath";

    public static IServiceCollection AddIdentityModule(
        this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        var signingKey = configuration[JwtSigningKeyConfigPath];
        if (string.IsNullOrWhiteSpace(signingKey) || signingKey.Length < 32)
            throw new InvalidOperationException($"{JwtSigningKeyConfigPath} must be at least 32 characters.");

        var isDevelopment = environment.IsDevelopment();

        var keysPath = configuration[DataProtectionKeysPathConfigPath];
        if (string.IsNullOrWhiteSpace(keysPath))
            keysPath = isDevelopment ? "data/keys" : "/app/data/keys";

        Directory.CreateDirectory(keysPath);
        services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(keysPath));

        services.Configure<IdentityOptions>(options =>
        {
            options.Password.RequiredLength = 8;
            options.Password.RequireDigit = false;
            options.Password.RequireLowercase = false;
            options.Password.RequireUppercase = false;
            options.Password.RequireNonAlphanumeric = false;
            options.User.RequireUniqueEmail = true;
            options.SignIn.RequireConfirmedEmail = false;
        });

        var securePolicy = isDevelopment ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.ExpireTimeSpan = TimeSpan.FromDays(90);
            options.SlidingExpiration = true;
            options.Cookie.SecurePolicy = securePolicy;
            options.Events.OnRedirectToLogin = context => WriteJsonStatus(context.Response, StatusCodes.Status401Unauthorized);
            options.Events.OnRedirectToAccessDenied = context => WriteJsonStatus(context.Response, StatusCodes.Status403Forbidden);
        });

        services
            .AddAuthentication(options =>
            {
                options.DefaultScheme = AuthConstants.AuthPolicyScheme;
                options.DefaultSignInScheme = IdentityConstants.ApplicationScheme;
            })
            .AddPolicyScheme(AuthConstants.AuthPolicyScheme, displayName: null, options =>
            {
                options.ForwardDefaultSelector = context =>
                    context.Request.Headers.Authorization.ToString()
                        .StartsWith(AuthConstants.BearerPrefix, StringComparison.OrdinalIgnoreCase)
                        ? JwtBearerDefaults.AuthenticationScheme
                        : IdentityConstants.ApplicationScheme;
            })
            .AddCookie(IdentityConstants.ApplicationScheme)
            .AddJwtBearer(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    ClockSkew = TimeSpan.FromSeconds(AuthConstants.AccessTokenClockSkewSeconds),
                    ValidIssuer = AuthConstants.JwtIssuer,
                    ValidAudience = AuthConstants.JwtAudience,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
                };
            });

        services.AddSingleton(new JwtTokenService(signingKey));
        services.AddAuthorization();

        var corsOrigins = isDevelopment
            ? new[] { AuthConstants.ProductionCorsOrigin, AuthConstants.DevelopmentCorsOrigin }
            : new[] { AuthConstants.ProductionCorsOrigin };

        services.AddCors(options =>
        {
            options.AddPolicy(AuthConstants.CorsPolicyName, policy =>
            {
                policy
                    .WithOrigins(corsOrigins)
                    .WithHeaders("Content-Type", AuthConstants.RequestHeaderName)
                    .WithMethods("GET", "POST", "OPTIONS")
                    // A sync sent while the app is closing should not have to wait for a preflight.
                    .SetPreflightMaxAge(TimeSpan.FromHours(1))
                    .AllowCredentials();
            });
        });

        return services;
    }

    static Task WriteJsonStatus(HttpResponse response, int statusCode)
    {
        response.StatusCode = statusCode;
        return response.WriteAsJsonAsync(new { error = AuthConstants.Unauthorized });
    }
}