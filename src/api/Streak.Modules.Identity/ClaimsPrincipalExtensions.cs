using System.Security.Claims;

namespace Streak.Modules.Identity;

public static class ClaimsPrincipalExtensions
{
    /// <summary>Works for both the access token ("sub") and the cookie (name identifier).</summary>
    public static string? GetUserId(this ClaimsPrincipal user) =>
        user.FindFirstValue(AuthConstants.SubjectClaim) ?? user.FindFirstValue(ClaimTypes.NameIdentifier);
}
