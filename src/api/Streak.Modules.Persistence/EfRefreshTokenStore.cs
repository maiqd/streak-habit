using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Streak.Modules.Identity;

namespace Streak.Modules.Persistence;

public sealed class EfRefreshTokenStore(AppDbContext db) : IRefreshTokenStore
{
    const int RawTokenBytes = 32;

    public async Task<string> IssueAsync(string userId, CancellationToken cancellationToken)
    {
        var raw = Base64UrlTextEncoder.Encode(RandomNumberGenerator.GetBytes(RawTokenBytes));
        var now = DateTimeOffset.UtcNow;
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            TokenHash = Hash(raw),
            CreatedAt = now,
            ExpiresAt = now.AddDays(AuthConstants.RefreshTokenLifetimeDays),
        });
        await db.SaveChangesAsync(cancellationToken);
        return raw;
    }

    public async Task<(string UserId, string NewRawToken)?> RotateAsync(
        string rawRefreshToken, CancellationToken cancellationToken)
    {
        var hash = Hash(rawRefreshToken);
        var token = await db.RefreshTokens.AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null || token.RevokedAt is not null || token.ExpiresAt <= DateTimeOffset.UtcNow)
            return null;

        var revoked = await db.RefreshTokens
            .Where(t => t.Id == token.Id && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), cancellationToken);
        if (revoked == 0)
            return null;

        return (token.UserId, await IssueAsync(token.UserId, cancellationToken));
    }

    public async Task RevokeAsync(string rawRefreshToken, CancellationToken cancellationToken)
    {
        var hash = Hash(rawRefreshToken);
        await db.RefreshTokens
            .Where(t => t.TokenHash == hash && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), cancellationToken);
    }

    static string Hash(string raw) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();
}
