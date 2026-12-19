using Microsoft.EntityFrameworkCore;

namespace Streak.Modules.Persistence;

public sealed class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }
}