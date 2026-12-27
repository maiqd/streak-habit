namespace Streak.Modules.Identity;

public static class AuthConstants
{
    public const string RequestHeaderName = "X-Streak-Request";
    public const string RequestHeaderValue = "1";
    public const string CorsPolicyName = "Pages";
    public const string JwtIssuer = "streak-api";
    public const string JwtAudience = "streak-clients";
    public const string AuthPolicyScheme = "StreakAuth";
    public const string BearerPrefix = "Bearer ";
    public const string SubjectClaim = "sub";
    public const string EmailClaim = "email";
    public const int AccessTokenLifetimeSeconds = 900;
    public const int AccessTokenClockSkewSeconds = 30;
    public const string ProductionCorsOrigin = "https://habit.datmai.net";
    public const string DevelopmentCorsOrigin = "http://localhost:5173";
    public const int RefreshTokenLifetimeDays = 90;
    public const int RefreshTokenGraceHours = 24;

    public const string MissingHeader = "Missing request header.";
    public const string InvalidCredentials = "Email or password is incorrect.";
    public const string DuplicateEmail = "An account with this email already exists.";
    public const string Unauthorized = "Unauthorized.";
    public const string EmailRequired = "Email is required.";
    public const string PasswordRequired = "Password is required.";
    public const string InvalidEmail = "Email is invalid.";
    public const string PasswordTooShort = "Password must be at least 8 characters.";
}