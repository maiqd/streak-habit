using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Streak.Modules.Identity;
using Streak.Modules.Sync;

namespace Streak.Modules.Reminders;

public static class RemindersEndpointRouteBuilderExtensions
{
    // GET and POST only: the CORS policy allows no other methods.
    public static IEndpointRouteBuilder MapRemindersModule(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/reminders").RequireAuthorization().AddEndpointFilter(async (context, next) =>
        {
            context.HttpContext.Response.Headers.CacheControl = "no-store";
            return await next(context);
        });
        group.MapGet("", GetStatus);
        group.MapPost("", SetTime).RequireStreakHeader();
        group.MapPost("/device", SaveDevice).RequireStreakHeader();
        group.MapPost("/device/remove", RemoveDevice).RequireStreakHeader();
        return endpoints;
    }

    static async Task<IResult> GetStatus(
        ClaimsPrincipal user, IReminderStore store, PushConfiguration push, CancellationToken cancellationToken)
    {
        if (user.GetUserId() is not { } userId)
            return Unauthorized();
        var time = await store.GetTimeAsync(userId, cancellationToken);
        return Results.Json(new ReminderStatusResponse(push.Keys is not null, push.Keys?.PublicKey, time is { } t ? Format(t) : null));
    }

    static async Task<IResult> SetTime(
        ClaimsPrincipal user, IReminderStore store, TimeProvider clock,
        [FromBody] ReminderTimeRequest request, CancellationToken cancellationToken)
    {
        if (!TimeOnly.TryParseExact(request.Time, ReminderConstants.TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time))
            return Error(ReminderConstants.InvalidTime, StatusCodes.Status400BadRequest);
        return user.GetUserId() is { } userId && await store.SetTimeAsync(userId, time, clock.GetUtcNow(), cancellationToken)
            ? Results.Json(new ReminderTimeResponse(Format(time)))
            : Unauthorized();
    }

    static async Task<IResult> SaveDevice(
        ClaimsPrincipal user, IReminderStore store, IPushSender sender, PushConfiguration push, TimeProvider clock,
        [FromBody] DeviceRequest request, CancellationToken cancellationToken)
    {
        if (push.Keys is null)
            return Error(ReminderConstants.Unavailable, StatusCodes.Status503ServiceUnavailable);
        if (!PushEndpoint.IsAllowed(request.Endpoint) || !PushEndpoint.AreKeys(request.P256dh, request.Auth))
            return Error(ReminderConstants.UnsupportedDevice, StatusCodes.Status400BadRequest);
        if (request.TimeZoneId is not { Length: > 0 and <= SyncConstants.MaxTimeZoneIdLength } zone ||
            !TimeZoneInfo.TryFindSystemTimeZoneById(zone, out _))
            return Error(ReminderConstants.UnsupportedTimeZone, StatusCodes.Status400BadRequest);

        var device = new PushDevice(request.Endpoint!, request.P256dh!, request.Auth!);
        if (user.GetUserId() is not { } userId ||
            await store.SaveDeviceAsync(userId, device, zone, clock.GetUtcNow(), cancellationToken) is not { } time)
            return Unauthorized();

        var sent = request.Confirm &&
            await sender.SendAsync(device, ReminderMessages.Confirmation(time), cancellationToken) == PushResult.Sent;
        return Results.Json(new DeviceResponse(Format(time), sent));
    }

    static async Task<IResult> RemoveDevice(
        ClaimsPrincipal user, IReminderStore store, [FromBody] RemoveDeviceRequest request, CancellationToken cancellationToken)
    {
        if (user.GetUserId() is not { } userId)
            return Unauthorized();
        if (request.Endpoint is { } endpoint)
            await store.RemoveDeviceAsync(userId, endpoint, cancellationToken);
        return Results.NoContent();
    }

    static string Format(TimeOnly time) => time.ToString(ReminderConstants.TimeFormat, CultureInfo.InvariantCulture);

    static IResult Unauthorized() => Error(AuthConstants.Unauthorized, StatusCodes.Status401Unauthorized);

    static IResult Error(string message, int statusCode) => Results.Json(new { error = message }, statusCode: statusCode);
}
