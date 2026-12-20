using System.Text;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Streak.Modules.Identity;

public sealed class JwtTokenService
{
    readonly SigningCredentials _credentials;
    readonly JsonWebTokenHandler _handler = new();

    public JwtTokenService(string signingKey) =>
        _credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey)),
            SecurityAlgorithms.HmacSha256);

    public string CreateAccessToken(ApplicationUser user)
    {
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = AuthConstants.JwtIssuer,
            Audience = AuthConstants.JwtAudience,
            Expires = DateTime.UtcNow.AddSeconds(AuthConstants.AccessTokenLifetimeSeconds),
            SigningCredentials = _credentials,
            Claims = new Dictionary<string, object>
            {
                [AuthConstants.SubjectClaim] = user.Id,
                [AuthConstants.EmailClaim] = user.Email ?? "",
            },
        };
        return _handler.CreateToken(descriptor);
    }
}
