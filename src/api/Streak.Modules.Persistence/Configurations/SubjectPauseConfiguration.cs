using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Streak.Modules.Persistence.Configurations;

public sealed class SubjectPauseConfiguration : IEntityTypeConfiguration<SubjectPause>
{
    public void Configure(EntityTypeBuilder<SubjectPause> builder) =>
        builder.HasKey(x => new { x.UserId, x.SubjectId, x.StartsOn });
}
