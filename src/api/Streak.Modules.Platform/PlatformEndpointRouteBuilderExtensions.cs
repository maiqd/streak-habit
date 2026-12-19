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