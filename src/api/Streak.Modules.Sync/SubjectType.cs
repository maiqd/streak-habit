using System.Text.Json.Serialization;

namespace Streak.Modules.Sync;

[JsonConverter(typeof(JsonStringEnumConverter<SubjectType>))]
public enum SubjectType
{
    [JsonStringEnumMemberName("check")] Check = 0,
    [JsonStringEnumMemberName("quantity")] Quantity = 1,
}
