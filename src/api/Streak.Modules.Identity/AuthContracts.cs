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