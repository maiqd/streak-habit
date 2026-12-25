using Streak.Modules.Reminders;
using static Streak.Api.Tests.PushTestData;

namespace Streak.Api.Tests;

public sealed class PushKeysTests
{
    const string Contact = "mailto:me@example.com";

    [Theory]
    [InlineData(Contact)]
    [InlineData("https://habit.datmai.net")]
    public void A_matching_pair_works(string subject)
    {
        var (publicKey, privateKey) = NewKeyPair();
        var keys = PushKeys.TryCreate(publicKey, privateKey, subject, out var problem);
        Assert.Null(problem);
        Assert.Equal(publicKey, keys!.PublicKey);
    }

    static void AssertRefused(string? publicKey, string? privateKey, string? subject)
    {
        Assert.Null(PushKeys.TryCreate(publicKey, privateKey, subject, out var problem));
        Assert.NotNull(problem);
        if (!string.IsNullOrEmpty(privateKey))
            Assert.DoesNotContain(privateKey, problem);
    }

    [Fact]
    public void Missing_or_malformed_keys_are_refused_without_repeating_them()
    {
        var (publicKey, privateKey) = NewKeyPair();
        AssertRefused(null, null, null);
        AssertRefused("", privateKey, Contact);
        AssertRefused(publicKey, "", Contact);
        AssertRefused(publicKey[..40], privateKey, Contact);
        AssertRefused("not base64!", privateKey, Contact);
        AssertRefused(publicKey, privateKey[..20], Contact);
        AssertRefused(publicKey, privateKey, "");
        AssertRefused(publicKey, privateKey, "me@example.com");
    }

    [Fact]
    public void Keys_from_two_pairs_are_refused() => AssertRefused(NewKeyPair().Public, NewKeyPair().Private, Contact);
}
