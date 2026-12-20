namespace Streak.Modules.Identity;

public interface IRefreshTokenStore
{
    Task<string> IssueAsync(string userId, CancellationToken cancellationToken);
    Task<(string UserId, string NewRawToken)?> RotateAsync(string rawRefreshToken, CancellationToken cancellationToken);
    Task RevokeAsync(string rawRefreshToken, CancellationToken cancellationToken);
}