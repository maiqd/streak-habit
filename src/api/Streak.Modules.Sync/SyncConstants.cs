namespace Streak.Modules.Sync;

public static class SyncConstants
{
    public const int SchemaVersion = 1;
    public const int MaxIdLength = 64;
    public const int MaxNameLength = 60;
    public const int MaxUnitLength = 12;
    public const int MaxTimeZoneIdLength = 64;
    public const double MaxValue = 1_000_000;
    public const int TombstoneDays = 90;
    public static readonly DateOnly MinDate = new(2000, 1, 1);

    public const string StaleVersion = "Your data changed on another device.";
    public const string WrongAccount = "This device is linked to a different account.";
    public const string UnsupportedSchema = "Update the app to keep syncing.";
    public const string MissingLists = "Subjects and entries are required.";
    public const string InvalidId = "A row has an invalid id.";
    public const string InvalidName = "A habit name must be at most 60 characters.";
    public const string InvalidUnit = "A unit must be at most 12 characters.";
    public const string InvalidType = "A habit has an invalid type.";
    public const string InvalidDate = "A date is out of range.";
    public const string InvalidGoal = "A goal is invalid.";
    public const string InvalidPause = "A pause is invalid.";
    public const string InvalidValue = "An entry value must be from 0 to 1000000.";
    public const string DuplicateIds = "Row ids must be unique.";
}
