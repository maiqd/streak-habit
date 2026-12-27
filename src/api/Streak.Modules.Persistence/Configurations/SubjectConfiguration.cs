using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Identity;
using Streak.Modules.Sync;

namespace Streak.Modules.Persistence.Configurations;

public sealed class SubjectConfiguration : IEntityTypeConfiguration<Subject>
{
    public void Configure(EntityTypeBuilder<Subject> builder)
    {
        // Keyed per user: one habit id can reach two accounts through export and import.
        builder.HasKey(x => new { x.UserId, x.Id });
        builder.HasIndex(x => new { x.UserId, x.SortOrder });
        builder.Property(x => x.UserId).HasMaxLength(450);
        builder.Property(x => x.Id).HasMaxLength(SyncConstants.MaxIdLength);
        builder.Property(x => x.Name).HasMaxLength(SyncConstants.MaxNameLength).IsRequired();
        builder.Property(x => x.Unit).HasMaxLength(SyncConstants.MaxUnitLength);
        builder.Property(x => x.CreatedAt).HasConversion<UtcDateTimeConverter>();
        builder.Property(x => x.UpdatedAt).HasConversion<UtcDateTimeConverter>();
        builder.Property(x => x.DeletedAt).HasConversion<UtcDateTimeConverter>();
        builder.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Goals).WithOne()
            .HasForeignKey(x => new { x.UserId, x.SubjectId }).OnDelete(DeleteBehavior.Cascade);
        builder.HasMany(x => x.Pauses).WithOne()
            .HasForeignKey(x => new { x.UserId, x.SubjectId }).OnDelete(DeleteBehavior.Cascade);
    }
}
