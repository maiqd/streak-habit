using Streak.Modules.Sync;

namespace Streak.Modules.Persistence;

public sealed class Subject
{
    public string UserId { get; set; } = "";
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public SubjectType Type { get; set; }
    public string? Unit { get; set; }
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? DeletedAt { get; set; }
    public List<SubjectGoal> Goals { get; set; } = [];
    public List<SubjectPause> Pauses { get; set; } = [];
}
