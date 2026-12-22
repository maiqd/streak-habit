using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Streak.Modules.Identity;

namespace Streak.Modules.Sync;

public static class SyncEndpointRouteBuilderExtensions
{
    static readonly PushRequestValidator Validator = new();

    public static IEndpointRouteBuilder MapSyncModule(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/sync", Pull).RequireAuthorization();
        endpoints.MapPost("/sync", Push).RequireAuthorization().RequireStreakHeader();
        return endpoints;
    }

    static async Task<IResult> Pull(
        HttpContext http, ClaimsPrincipal user, ISyncStore store,
        string? accountId, long? since, CancellationToken cancellationToken)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (user.GetUserId() is not { } userId)
            return Unauthorized();

        if (accountId == userId && since is not null &&
            await store.GetVersionAsync(userId, cancellationToken) == since)
            return Results.NoContent();

        var state = await store.GetStateAsync(userId, cancellationToken);
        return state is null ? Unauthorized() : Results.Json(state);
    }

    static async Task<IResult> Push(
        HttpContext http, ClaimsPrincipal user, ISyncStore store,
        [FromBody] PushRequest request, CancellationToken cancellationToken)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (user.GetUserId() is not { } userId || await store.GetVersionAsync(userId, cancellationToken) is null)
            return Unauthorized();

        var validation = Validator.Validate(request);
        if (!validation.IsValid)
            return Error(validation.Errors[0].ErrorMessage, StatusCodes.Status400BadRequest);

        // Two tabs share one cookie; without this, a tab still showing the previous account could upload into this one.
        if (request.AccountId != userId)
            return Error(SyncConstants.WrongAccount, StatusCodes.Status403Forbidden);

        var response = await store.PushAsync(userId, request, DateTimeOffset.UtcNow, cancellationToken);
        return response is null
            ? Error(SyncConstants.StaleVersion, StatusCodes.Status409Conflict)
            : Results.Json(response);
    }

    static IResult Unauthorized() => Error(AuthConstants.Unauthorized, StatusCodes.Status401Unauthorized);

    static IResult Error(string message, int statusCode) =>
        Results.Json(new { error = message }, statusCode: statusCode);
}
