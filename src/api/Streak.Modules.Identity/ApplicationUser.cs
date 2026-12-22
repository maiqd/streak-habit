using Microsoft.AspNetCore.Identity;

namespace Streak.Modules.Identity;

public sealed class ApplicationUser : IdentityUser
{
    public DateTimeOffset CreatedAt { get; set; }
    public string? TimeZoneId { get; set; }
    public long SyncVersion { get; set; }
}