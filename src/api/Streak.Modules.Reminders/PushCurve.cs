using System.Security.Cryptography;
using Microsoft.AspNetCore.WebUtilities;

namespace Streak.Modules.Reminders;

/// <summary>Web Push keys are points on P-256: a 0x04 byte, then X and Y.</summary>
static class PushCurve
{
    const int CoordinateLength = 32;
    const int PointLength = 1 + 2 * CoordinateLength;
    const byte Uncompressed = 0x04;

    public static byte[]? Decode(string? value, int length)
    {
        try
        {
            var bytes = WebEncoders.Base64UrlDecode(value ?? "");
            return bytes.Length == length ? bytes : null;
        }
        catch (FormatException)
        {
            return null;
        }
    }

    public static ECPoint? Point(string? value)
    {
        if (Decode(value, PointLength) is not { } bytes || bytes[0] != Uncompressed)
            return null;
        var point = new ECPoint { X = bytes[1..(1 + CoordinateLength)], Y = bytes[(1 + CoordinateLength)..] };
        return Import(point, null) ? point : null;
    }

    public static bool Matches(ECPoint point, string? privateKey) =>
        Decode(privateKey, CoordinateLength) is { } d && Import(point, d);

    static bool Import(ECPoint point, byte[]? d)
    {
        try
        {
            using var key = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = point, D = d });
            if (d is null)
                return true;
            // Importing does not promise to compare the two halves, so check a signature against the public one.
            using var publicOnly = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = point });
            byte[] probe = [1];
            return publicOnly.VerifyData(probe, key.SignData(probe, HashAlgorithmName.SHA256), HashAlgorithmName.SHA256);
        }
        catch (CryptographicException)
        {
            return false;
        }
    }
}
