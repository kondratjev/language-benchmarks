using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http;

namespace Rw;

internal static partial class Program
{
    private const string Argon2Prefix = "$argon2id$v=19$m=16384,t=2,p=1$";
    private static readonly SemaphoreSlim Argon2Sem = new(8, 8);

    private static async Task<IResult> PasswordHandler(HttpRequest req)
    {
        string pw = await ReadPassword(req);
        if (string.IsNullOrEmpty(pw)) return JsonRaw("{\"error\":\"bad request\"}", 400);
        try
        {
            bool ok = await Task.Run(() =>
            {
                string hash = BCrypt.Net.BCrypt.HashPassword(pw, 10);
                return BCrypt.Net.BCrypt.Verify(pw, hash);
            });
            if (!ok) return JsonRaw("{\"error\":\"internal error\"}", 500);
            return JsonRaw("{\"ok\":true}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"internal error\"}", 500);
        }
    }

    private static async Task<IResult> Argon2Handler(HttpRequest req)
    {
        string pw = await ReadPassword(req);
        if (string.IsNullOrEmpty(pw)) return JsonRaw("{\"error\":\"bad request\"}", 400);
        await Argon2Sem.WaitAsync();
        try
        {
            bool ok = await Task.Run(() => Argon2Roundtrip(pw));
            if (!ok) return JsonRaw("{\"error\":\"internal error\"}", 500);
            return JsonRaw("{\"ok\":true}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"internal error\"}", 500);
        }
        finally
        {
            Argon2Sem.Release();
        }
    }

    private static string Argon2Hash(string pw)
    {
        byte[] salt = RandomNumberGenerator.GetBytes(16);
        byte[] key = Argon2Derive(pw, salt);
        return Argon2Prefix + Convert.ToBase64String(salt).TrimEnd('=') + "$" + Convert.ToBase64String(key).TrimEnd('=');
    }

    private static byte[] FromBase64NoPad(string s)
    {
        int mod = s.Length % 4;
        if (mod != 0) s = s.PadRight(s.Length + (4 - mod), '=');
        return Convert.FromBase64String(s);
    }

    private static bool Argon2Verify(string pw, string encoded)
    {
        if (!encoded.StartsWith(Argon2Prefix, StringComparison.Ordinal)) return false;
        string[] parts = encoded.Split('$');
        if (parts.Length != 6) return false;
        byte[] salt, expected;
        try
        {
            salt = FromBase64NoPad(parts[4]);
            expected = FromBase64NoPad(parts[5]);
        }
        catch (FormatException)
        {
            return false;
        }
        if (salt.Length != 16 || expected.Length != 32) return false;
        byte[] actual = Argon2Derive(pw, salt);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }

    private static bool Argon2Roundtrip(string pw)
    {
        string hash = Argon2Hash(pw);
        return Argon2Verify(pw, hash);
    }

    // Native libargon2 (argon2id_hash_raw): the managed BouncyCastle
    // implementation was ~3-4x slower at the same m=16384,t=2,p=1 params.
    [DllImport("libargon2.so.1", EntryPoint = "argon2id_hash_raw")]
    private static extern int Argon2idHashRaw(
        uint tCost, uint mCost, uint parallelism,
        byte[] pwd, nuint pwdLen,
        byte[] salt, nuint saltLen,
        byte[] hash, nuint hashLen);

    private static byte[] Argon2Derive(string pw, byte[] salt)
    {
        byte[] pwd = Encoding.UTF8.GetBytes(pw);
        byte[] output = new byte[32];
        int rc = Argon2idHashRaw(2, 16384, 1, pwd, (nuint)pwd.Length, salt, (nuint)salt.Length, output, (nuint)output.Length);
        if (rc != 0) throw new InvalidOperationException("argon2id_hash_raw failed: " + rc);
        return output;
    }
}
