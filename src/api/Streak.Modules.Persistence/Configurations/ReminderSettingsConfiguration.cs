using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Identity;

namespace Streak.Modules.Persistence.Configurations;

// Not columns on AspNetUsers: Identity updates write every column and could undo a handled day.
public sealed class ReminderSettingsConfiguration : IEntityTypeConfiguration<ReminderSettings>
{
    public void Configure(EntityTypeBuilder<ReminderSettings> builder)
    {
        builder.HasKey(x => x.UserId);
        builder.HasOne<ApplicationUser>().WithOne()
            .HasForeignKey<ReminderSettings>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
