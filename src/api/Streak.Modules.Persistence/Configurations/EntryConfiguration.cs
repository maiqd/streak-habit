using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Streak.Modules.Sync;

namespace Streak.Modules.Persistence.Configurations;

public sealed class EntryConfiguration : IEntityTypeConfiguration<Entry>
{
    public void Configure(EntityTypeBuilder<Entry> builder)
    {
        builder.HasKey(x => new { x.UserId, x.Id });
        builder.HasIndex(x => new { x.UserId, x.SubjectId, x.Date })
            .IsUnique()
            .HasDatabaseName("UX_Entries_UserId_SubjectId_Date")
            .HasFilter("\"DeletedAt\" IS NULL");
        builder.Property(x => x.Id).HasMaxLength(SyncConstants.MaxIdLength);
        builder.Property(x => x.CreatedAt).HasConversion<UtcDateTimeConverter>();
        builder.Property(x => x.UpdatedAt).HasConversion<UtcDateTimeConverter>();
        builder.Property(x => x.DeletedAt).HasConversion<UtcDateTimeConverter>();
        builder.HasOne<Subject>().WithMany()
            .HasForeignKey(x => new { x.UserId, x.SubjectId }).OnDelete(DeleteBehavior.Cascade);
    }
}
