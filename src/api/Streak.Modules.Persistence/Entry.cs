namespace Streak.Modules.Persistence;

public sealed class Entry
{
    public string UserId { get; set; } = "";
    public string Id { get; set; } = "";
    public string SubjectId { get; set; } = "";
    public DateOnly Date { get; set; }
    public double? Value { get; set; }
    public bool IsFireFilled { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? DeletedAt { get; set; }
}
