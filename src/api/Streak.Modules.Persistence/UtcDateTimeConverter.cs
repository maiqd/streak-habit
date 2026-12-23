using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Streak.Modules.Persistence;

// SQLite returns DateTime without a kind; unmarked values would serialize without "Z" and read as local time.
public sealed class UtcDateTimeConverter() : ValueConverter<DateTime, DateTime>(
    v => v.ToUniversalTime(),
    v => DateTime.SpecifyKind(v, DateTimeKind.Utc));
