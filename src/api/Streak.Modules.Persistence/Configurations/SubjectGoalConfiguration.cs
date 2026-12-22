using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Streak.Modules.Persistence.Configurations;

public sealed class SubjectGoalConfiguration : IEntityTypeConfiguration<SubjectGoal>
{
    public void Configure(EntityTypeBuilder<SubjectGoal> builder) =>
        builder.HasKey(x => new { x.UserId, x.SubjectId, x.EffectiveFrom });
}
