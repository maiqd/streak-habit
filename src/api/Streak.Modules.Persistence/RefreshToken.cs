namespace Streak.Modules.Persistence;

public sealed class RefreshToken
{
    public Guid Id { get; set; }
    // The token this one replaced, or null after a sign-in.
    public Guid? ParentId { get; set; }
    public string UserId { get; set; } = "";
    public string TokenHash { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}