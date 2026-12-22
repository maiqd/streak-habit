using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Identity;
using Streak.Modules.Sync;

namespace Streak.Modules.Persistence.Configurations;

public sealed class ApplicationUserConfiguration : IEntityTypeConfiguration<ApplicationUser>
{
    public void Configure(EntityTypeBuilder<ApplicationUser> builder)
    {
        builder.Property(x => x.CreatedAt).IsRequired();
        builder.Property(x => x.TimeZoneId).HasMaxLength(SyncConstants.MaxTimeZoneIdLength);
        // Identity updates write every column, so a sign-in overlapping a sync would restore an old version.
        // Only ExecuteUpdate may change it.
        builder.Property(x => x.SyncVersion).HasDefaultValue(0L)
            .Metadata.SetAfterSaveBehavior(PropertySaveBehavior.Ignore);
    }
}