using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;

namespace Streak.Modules.Identity;

public static class IdentityEndpointRouteBuilderExtensions
{
    public static IEndpointRouteBuilder MapIdentityModule(this IEndpointRouteBuilder endpoints) => endpoints;
}