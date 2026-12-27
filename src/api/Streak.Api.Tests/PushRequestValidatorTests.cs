using Streak.Modules.Sync;
using static Streak.Api.Tests.SyncRows;

namespace Streak.Api.Tests;

public sealed class PushRequestValidatorTests
{
    static string? FirstError(PushRequest request)
    {
        var result = new PushRequestValidator().Validate(request);
        return result.IsValid ? null : result.Errors[0].ErrorMessage;
    }

    static PushRequest With(SyncSubject subject) => Push("a", 0, [subject]);
    static PushRequest With(SyncEntry entry) => Push("a", 0, entries: [entry]);

    [Fact]
    public void Accepts_everything_the_app_allows() => Assert.Null(FirstError(Push("a", 0,
        [Subject() with { Name = new string('x', 60), Unit = new string('u', 12), GoalHistory = [new(Day, null), new(Day.AddDays(1), 0.5)] },
            Subject("s2") with { Pauses = [] }, Subject("s3") with { Pauses = [new(Day.AddDays(-9), Day.AddDays(-8)), new(Day, null)] }],
        [Entry() with { Value = 1_000_000 }, Entry("e2") with { Value = null, IsFireFilled = true }])));

    public static TheoryData<PushRequest, string> Bad => new()
    {
        { Push("a", 0) with { SchemaVersion = 2 }, SyncConstants.UnsupportedSchema },
        { Push("a", 0) with { Subjects = null! }, SyncConstants.MissingLists },
        { Push("a", 0) with { Entries = null! }, SyncConstants.MissingLists },
        { Push("a", 0, [null!]), SyncConstants.MissingLists },
        { With(Subject("")), SyncConstants.InvalidId },
        { With(Subject(new string('x', 65))), SyncConstants.InvalidId },
        { With(Subject() with { Name = new string('x', 61) }), SyncConstants.InvalidName },
        { With(Subject() with { Unit = new string('x', 13) }), SyncConstants.InvalidUnit },
        { With(Subject() with { Type = (SubjectType)7 }), SyncConstants.InvalidType },
        { With(Subject() with { CreatedAt = default }), SyncConstants.InvalidDate },
        { With(Subject() with { GoalHistory = null! }), SyncConstants.InvalidGoal },
        { With(Subject() with { GoalHistory = [new(Day, 0)] }), SyncConstants.InvalidGoal },
        { With(Subject() with { GoalHistory = [new(new(1999, 12, 31), 1)] }), SyncConstants.InvalidGoal },
        { With(Subject() with { GoalHistory = [new(Day, 1), new(Day, 2)] }), SyncConstants.InvalidGoal },
        { With(Subject() with { Pauses = [null!] }), SyncConstants.InvalidPause },
        { With(Subject() with { Pauses = [new(Day, Day)] }), SyncConstants.InvalidPause },
        { With(Subject() with { Pauses = [new(Day, Day.AddDays(-1))] }), SyncConstants.InvalidPause },
        { With(Subject() with { Pauses = [new(new(1999, 12, 31), null)] }), SyncConstants.InvalidPause },
        { With(Subject() with { Pauses = [new(Day, Day.AddDays(1)), new(Day, null)] }), SyncConstants.InvalidPause },
        { With(Entry(new string('x', 65))), SyncConstants.InvalidId },
        { With(Entry(subjectId: "")), SyncConstants.InvalidId },
        { With(Entry() with { Date = new(1999, 12, 31) }), SyncConstants.InvalidDate },
        { With(Entry() with { Value = -1 }), SyncConstants.InvalidValue },
        { With(Entry() with { Value = 1_000_001 }), SyncConstants.InvalidValue },
        { Push("a", 0, [Subject(), Subject()]), SyncConstants.DuplicateIds },
        { Push("a", 0, entries: [Entry(), Entry()]), SyncConstants.DuplicateIds },
    };

    [Theory]
    [MemberData(nameof(Bad))]
    public void Rejects_bad_requests(PushRequest request, string error) => Assert.Equal(error, FirstError(request));
}
