using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;

namespace Streak.Modules.Identity;

public static class IdentityEndpointRouteBuilderExtensions
{
    static readonly EmailPasswordRequestValidator EmailPasswordValidator = new();

    public static IEndpointRouteBuilder MapIdentityModule(this IEndpointRouteBuilder endpoints)
    {
        var auth = endpoints.MapGroup("/auth");

        auth.MapPost("/register", Register);
        auth.MapPost("/login", Login);
        auth.MapPost("/logout", Logout).RequireAuthorization();
        auth.MapGet("/me", Me);

        auth.MapPost("/token/register", TokenRegister);
        auth.MapPost("/token", TokenLogin);
        auth.MapPost("/token/refresh", TokenRefresh);
        auth.MapPost("/token/logout", TokenLogout);

        return endpoints;
    }

    static async Task<IResult> Register(
        HttpContext http,
        [FromBody] EmailPasswordRequest request,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager)
    {
        if (RequireCsrf(http.Request) is { } csrfFail)
            return csrfFail;

        var (user, fail) = await CreateUserAsync(request, userManager);
        if (fail is not null)
            return fail;

        await signInManager.SignInAsync(user!, isPersistent: true);
        return Results.Json(new AuthEmailResponse(user!.Email!));
    }

    static async Task<IResult> Login(
        HttpContext http,
        [FromBody] EmailPasswordRequest request,
        SignInManager<ApplicationUser> signInManager)
    {
        if (RequireCsrf(http.Request) is { } csrfFail)
            return csrfFail;

        if (ValidateEmailPassword(request) is { } validationFail)
            return validationFail;

        var email = request.Email.Trim();
        var signIn = await signInManager.PasswordSignInAsync(
            email, request.Password, isPersistent: true, lockoutOnFailure: true);

        if (!signIn.Succeeded)
            return InvalidCredentials();

        return Results.Json(new AuthEmailResponse(email));
    }

    static async Task<IResult> TokenRegister(
        [FromBody] EmailPasswordRequest request,
        UserManager<ApplicationUser> userManager,
        JwtTokenService jwt,
        IRefreshTokenStore refreshTokens,
        CancellationToken cancellationToken)
    {
        var (user, fail) = await CreateUserAsync(request, userManager);
        if (fail is not null)
            return fail;

        return await IssueTokensAsync(user!, jwt, refreshTokens, cancellationToken);
    }

    static async Task<IResult> TokenLogin(
        [FromBody] EmailPasswordRequest request,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        JwtTokenService jwt,
        IRefreshTokenStore refreshTokens,
        CancellationToken cancellationToken)
    {
        if (ValidateEmailPassword(request) is { } validationFail)
            return validationFail;

        var user = await userManager.FindByEmailAsync(request.Email.Trim());
        if (user is null)
            return InvalidCredentials();

        var check = await signInManager.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
        if (!check.Succeeded)
            return InvalidCredentials();

        return await IssueTokensAsync(user, jwt, refreshTokens, cancellationToken);
    }

    static async Task<IResult> TokenRefresh(
        [FromBody] RefreshTokenRequest request,
        UserManager<ApplicationUser> userManager,
        JwtTokenService jwt,
        IRefreshTokenStore refreshTokens,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.RefreshToken))
            return UnauthorizedResult();

        var rotated = await refreshTokens.RotateAsync(request.RefreshToken, cancellationToken);
        if (rotated is null)
            return UnauthorizedResult();

        var user = await userManager.FindByIdAsync(rotated.Value.UserId);
        if (user?.Email is null)
            return UnauthorizedResult();

        return Results.Json(NewTokenResponse(user, jwt, rotated.Value.NewRawToken));
    }

    static async Task<IResult> TokenLogout(
        [FromBody] RefreshTokenRequest request,
        IRefreshTokenStore refreshTokens,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(request.RefreshToken))
            await refreshTokens.RevokeAsync(request.RefreshToken, cancellationToken);

        return Results.NoContent();
    }

    static async Task<(ApplicationUser? User, IResult? Fail)> CreateUserAsync(
        EmailPasswordRequest request, UserManager<ApplicationUser> userManager)
    {
        if (ValidateEmailPassword(request) is { } validationFail)
            return (null, validationFail);

        var email = request.Email.Trim();
        if (await userManager.FindByEmailAsync(email) is not null)
            return (null, DuplicateEmail());

        var user = request.ToNewUser();
        var create = await userManager.CreateAsync(user, request.Password);
        if (create.Succeeded)
            return (user, null);

        if (create.Errors.Any(e => e.Code is "DuplicateUserName" or "DuplicateEmail"))
            return (null, DuplicateEmail());
        return (null, Results.Json(new { error = create.Errors.First().Description }, statusCode: StatusCodes.Status400BadRequest));
    }

    static async Task<IResult> IssueTokensAsync(
        ApplicationUser user, JwtTokenService jwt, IRefreshTokenStore refreshTokens, CancellationToken cancellationToken)
    {
        var refresh = await refreshTokens.IssueAsync(user.Id, cancellationToken);
        return Results.Json(NewTokenResponse(user, jwt, refresh));
    }

    static TokenResponse NewTokenResponse(ApplicationUser user, JwtTokenService jwt, string refreshToken) =>
        new(jwt.CreateAccessToken(user), refreshToken, AuthConstants.AccessTokenLifetimeSeconds, user.Email!);

    static IResult DuplicateEmail() =>
        Results.Json(new { error = AuthConstants.DuplicateEmail }, statusCode: StatusCodes.Status409Conflict);

    static IResult InvalidCredentials() =>
        Results.Json(new { error = AuthConstants.InvalidCredentials }, statusCode: StatusCodes.Status401Unauthorized);

    static IResult UnauthorizedResult() =>
        Results.Json(new { error = AuthConstants.Unauthorized }, statusCode: StatusCodes.Status401Unauthorized);

    static async Task<IResult> Logout(
        HttpContext http,
        SignInManager<ApplicationUser> signInManager)
    {
        if (RequireCsrf(http.Request) is { } csrfFail)
            return csrfFail;

        await signInManager.SignOutAsync();
        return Results.NoContent();
    }

    static async Task<IResult> Me(
        HttpContext http,
        UserManager<ApplicationUser> userManager)
    {
        if (http.User.Identity?.IsAuthenticated != true)
            return UnauthorizedResult();

        var userId = http.User.FindFirstValue(AuthConstants.SubjectClaim)
            ?? http.User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (userId is null)
            return UnauthorizedResult();

        var user = await userManager.FindByIdAsync(userId);
        if (user?.Email is null)
            return UnauthorizedResult();

        return Results.Json(new AuthEmailResponse(user.Email));
    }

    static IResult? RequireCsrf(HttpRequest request)
    {
        if (!request.Headers.TryGetValue(AuthConstants.RequestHeaderName, out var value) ||
            value != AuthConstants.RequestHeaderValue)
            return Results.Json(new { error = AuthConstants.MissingHeader }, statusCode: StatusCodes.Status400BadRequest);
        return null;
    }

    static IResult? ValidateEmailPassword(EmailPasswordRequest request)
    {
        var result = EmailPasswordValidator.Validate(request);
        if (result.IsValid)
            return null;
        return Results.Json(new { error = result.Errors[0].ErrorMessage }, statusCode: StatusCodes.Status400BadRequest);
    }
}