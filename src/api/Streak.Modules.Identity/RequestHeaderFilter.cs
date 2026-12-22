using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;

namespace Streak.Modules.Identity;

/// <summary>CSRF guard: other sites cannot send a custom header without passing the CORS preflight.</summary>
public static class RequestHeaderFilter
{
    public static RouteHandlerBuilder RequireStreakHeader(this RouteHandlerBuilder builder) =>
        builder.AddEndpointFilter(async (context, next) => Check(context.HttpContext.Request) ?? await next(context));

    static IResult? Check(HttpRequest request)
    {
        if (!request.Headers.TryGetValue(AuthConstants.RequestHeaderName, out var value) ||
            value != AuthConstants.RequestHeaderValue)
            return Results.Json(new { error = AuthConstants.MissingHeader }, statusCode: StatusCodes.Status400BadRequest);
        return null;
    }
}
