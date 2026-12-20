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

        if (ValidateEmailPassword(request) is { } validationFail)
            return validationFail;

        var email = request.Email.Trim();
        if (await userManager.FindByEmailAsync(email) is not null)
            return Results.Json(new { error = AuthConstants.DuplicateEmail }, statusCode: StatusCodes.Status409Conflict);

        var user = request.ToNewUser();
        var create = await userManager.CreateAsync(user, request.Password);
        if (!create.Succeeded)
        {
            if (create.Errors.Any(e => e.Code is "DuplicateUserName" or "DuplicateEmail"))
                return Results.Json(new { error = AuthConstants.DuplicateEmail }, statusCode: StatusCodes.Status409Conflict);
            return Results.Json(new { error = create.Errors.First().Description }, statusCode: StatusCodes.Status400BadRequest);
        }

        await signInManager.SignInAsync(user, isPersistent: true);
        return Results.Json(new AuthEmailResponse(email));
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
            return Results.Json(new { error = AuthConstants.InvalidCredentials }, statusCode: StatusCodes.Status401Unauthorized);

        return Results.Json(new AuthEmailResponse(email));
    }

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
            return Results.Json(new { error = AuthConstants.Unauthorized }, statusCode: StatusCodes.Status401Unauthorized);

        var user = await userManager.GetUserAsync(http.User);
        if (user?.Email is null)
            return Results.Json(new { error = AuthConstants.Unauthorized }, statusCode: StatusCodes.Status401Unauthorized);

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