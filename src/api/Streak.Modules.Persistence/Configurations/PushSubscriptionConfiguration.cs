using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Identity;
using Streak.Modules.Reminders;

namespace Streak.Modules.Persistence.Configurations;

public sealed class PushSubscriptionConfiguration : IEntityTypeConfiguration<PushSubscription>
{
    public void Configure(EntityTypeBuilder<PushSubscription> builder)
    {
        builder.HasKey(x => x.Id);
        builder.HasIndex(x => x.Endpoint).IsUnique().HasDatabaseName("UX_PushSubscriptions_Endpoint");
        builder.HasIndex(x => x.UserId);
        builder.Property(x => x.Endpoint).HasMaxLength(ReminderConstants.MaxEndpointLength).IsRequired();
        builder.Property(x => x.P256dh).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Auth).HasMaxLength(100).IsRequired();
        builder.Property(x => x.CreatedAt).HasConversion<UtcDateTimeConverter>();
        builder.Property(x => x.LastSeenAt).HasConversion<UtcDateTimeConverter>();
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
