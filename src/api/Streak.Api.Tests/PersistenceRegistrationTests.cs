using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Streak.Modules.Persistence;

namespace Streak.Api.Tests;

public sealed class PersistenceRegistrationTests
{
    [Fact]
    public void AddPersistence_throws_when_connection_string_missing()
    {
        var services = new ServiceCollection();
        var config = new ConfigurationBuilder().AddInMemoryCollection().Build();

        var ex = Assert.Throws<InvalidOperationException>(() => services.AddPersistence(config));

        Assert.Equal("ConnectionStrings:Default is required.", ex.Message);
    }

    [Fact]
    public void AddPersistence_throws_when_connection_string_blank()
    {
        var services = new ServiceCollection();
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Default"] = "   ",
            })
            .Build();

        var ex = Assert.Throws<InvalidOperationException>(() => services.AddPersistence(config));

        Assert.Equal("ConnectionStrings:Default is required.", ex.Message);
    }
}