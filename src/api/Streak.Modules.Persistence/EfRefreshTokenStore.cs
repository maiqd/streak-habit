using System.Linq.Expressions;
using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Streak.Modules.Identity;

namespace Streak.Modules.Persistence;

public sealed class EfRefreshTokenStore(AppDbContext db) : IRefreshTokenStore
{
    const int RawTokenBytes = 32;

    public Task<string> IssueAsync(string userId, CancellationToken cancellationToken) =>
        IssueAsync(userId, parentId: null, cancellationToken);

    async Task<string> IssueAsync(string userId, Guid? parentId, CancellationToken cancellationToken)
    {
        var raw = Base64UrlTextEncoder.Encode(RandomNumberGenerator.GetBytes(RawTokenBytes));
        var now = DateTimeOffset.UtcNow;
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            ParentId = parentId,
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
        // Takes SQLite's write lock, so the revocation and the replacement are always seen together.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        var hash = Hash(rawRefreshToken);
        var now = DateTimeOffset.UtcNow;
        var token = await db.RefreshTokens.AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null || token.ExpiresAt <= now)
            return null;

        if (token.RevokedAt is null)
            await RevokeAsync(t => t.Id == token.Id, cancellationToken);
        else if (!await IsInGraceAsync(token, now, cancellationToken))
            return null;

        var next = await IssueAsync(token.UserId, token.Id, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (token.UserId, next);
    }

    // The answer to a refresh can get lost, which leaves the device with only the old token. That one keeps working
    // for a while, until a token that replaced it has been used or signed out.
    async Task<bool> IsInGraceAsync(RefreshToken token, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (token.RevokedAt <= now.AddHours(-AuthConstants.RefreshTokenGraceHours))
            return false;

        var replacements = await db.RefreshTokens.AsNoTracking()
            .Where(t => t.ParentId == token.Id).ToListAsync(cancellationToken);
        return replacements.Count > 0 && replacements.All(t => t.RevokedAt is null);
    }

    public async Task RevokeAsync(string rawRefreshToken, CancellationToken cancellationToken)
    {
        var hash = Hash(rawRefreshToken);
        var token = await db.RefreshTokens.AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, cancellationToken);
        if (token is null)
            return;

        // Also the tokens whose delivery was never confirmed: those that replaced this one, and those issued beside it.
        await RevokeAsync(
            t => t.Id == token.Id || t.ParentId == token.Id || (token.ParentId != null && t.ParentId == token.ParentId),
            cancellationToken);
    }

    Task<int> RevokeAsync(Expression<Func<RefreshToken, bool>> which, CancellationToken cancellationToken) =>
        db.RefreshTokens.Where(which).Where(t => t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTimeOffset.UtcNow), cancellationToken);

    static string Hash(string raw) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();
}
