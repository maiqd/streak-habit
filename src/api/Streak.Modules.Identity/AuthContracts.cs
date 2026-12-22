namespace Streak.Modules.Identity;

public sealed record EmailPasswordRequest(string Email, string Password)
{
    public ApplicationUser ToNewUser()
    {
        var trimmed = Email.Trim();
        return new ApplicationUser
        {
            UserName = trimmed,
            Email = trimmed,
            EmailConfirmed = true,
            CreatedAt = DateTimeOffset.UtcNow,
        };
    }
}

public sealed record AuthEmailResponse(string Email);

public sealed record RefreshTokenRequest(string? RefreshToken);

public sealed record TokenResponse(string AccessToken, string RefreshToken, int ExpiresIn, string Email);
