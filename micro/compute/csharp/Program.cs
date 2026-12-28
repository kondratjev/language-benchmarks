using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Bench;

internal static partial class Program
{
    private const int FibN = 38;
    private const int SieveN = 50_000_000;
    private const int HashBytes = 64 * 1024 * 1024;

    public static void Main(string[] args)
    {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        var onlyEnv = Environment.GetEnvironmentVariable("MICRO_ONLY") ?? "";
        var only = onlyEnv.Length == 0
            ? null
            : new HashSet<string>(onlyEnv.Split(',', StringSplitOptions.RemoveEmptyEntries));
        bool Want(string name) => only == null || only.Contains(name);
        string ndjsonPath = args.Length > 0 ? args[0] : "data/events.ndjson";

        if (Want("fib"))
        {
            var sw = Stopwatch.StartNew();
            long r = Fib(FibN);
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("fib", ms, r.ToString());
        }
        if (Want("sieve"))
        {
            var sw = Stopwatch.StartNew();
            int r = Sieve(SieveN);
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("sieve", ms, r.ToString());
        }
        byte[] buf = null;
        if (Want("hash") || Want("sha256"))
        {
            buf = new byte[HashBytes];
            for (int i = 0; i < buf.Length; i++) buf[i] = (byte)(i * 31 + 7);
        }
        if (Want("hash"))
        {
            var sw = Stopwatch.StartNew();
            uint r = Fnv1a(buf, HashPasses);
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("hash", ms, r.ToString());
        }
        if (Want("sha256"))
        {
            var sw = Stopwatch.StartNew();
            byte[] digest = SHA256.HashData(buf);
            string hex = Convert.ToHexString(digest).ToLowerInvariant();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("sha256", ms, hex);
        }
        if (Want("gzip"))
        {
            var pattern = Encoding.ASCII.GetBytes(GzipPattern);
            var input = new byte[GzipBytes];
            for (int i = 0; i < input.Length; i++) input[i] = pattern[i % pattern.Length];
            var sw = Stopwatch.StartNew();
            var (acc, size, outBuf) = GzipBench(input);
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("gzip", ms, $"{Fnv1a(outBuf, 1)}:{acc}", size);
        }
        if (Want("brotli"))
        {
            var pattern = Encoding.ASCII.GetBytes(GzipPattern);
            var input = new byte[GzipBytes];
            for (int i = 0; i < input.Length; i++) input[i] = pattern[i % pattern.Length];
            var sw = Stopwatch.StartNew();
            var (acc, size, outBuf) = BrotliBench(input);
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("brotli", ms, $"{Fnv1a(outBuf, 1)}:{acc}", size);
        }
        if (Want("regex"))
        {
            RegexBench();
        }
        if (Want("sort"))
        {
            SortBench();
        }
        if (Want("alloc"))
        {
            AllocBench();
        }
        if (Want("json"))
        {
            var sw = Stopwatch.StartNew();
            long r = JsonBench();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("json", ms, r.ToString());
        }
        if (Want("msgpack"))
        {
            var sw = Stopwatch.StartNew();
            long r = MsgpackBench();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("msgpack", ms, r.ToString());
        }
        if (Want("spawn"))
        {
            SpawnBench();
        }
        if (Want("dot"))
        {
            DotBench();
        }
        if (Want("lru"))
        {
            LruBench();
        }
        if (Want("ed25519"))
        {
            Ed25519Bench();
        }
        if (Want("base64"))
        {
            Base64Bench();
        }
        if (Want("html"))
        {
            HtmlBench();
        }
        if (Want("hmac"))
        {
            HmacBench();
        }
        if (Want("matmul"))
        {
            MatmulBench();
        }
        if (Want("aesgcm"))
        {
            AesGcmBench();
        }
        if (Want("url"))
        {
            UrlBench();
        }
        if (Want("ndjson"))
        {
            NdjsonBench(ndjsonPath);
        }
        if (Want("datetime"))
        {
            var sw = Stopwatch.StartNew();
            long r = DatetimeBench();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("datetime", ms, r.ToString());
        }
        if (Want("bigint"))
        {
            var sw = Stopwatch.StartNew();
            long r = BigintBench();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("bigint", ms, r.ToString());
        }
        if (Want("jsonschema"))
        {
            var sw = Stopwatch.StartNew();
            int r = JsonschemaBench();
            double ms = sw.Elapsed.TotalMilliseconds;
            Report("jsonschema", ms, r.ToString());
        }
    }

    private static void Report(string name, double ms, string checksum)
    {
        Console.WriteLine($"{{\"bench\":\"{name}\",\"ms\":{ms:F3},\"checksum\":\"{checksum}\"}}");
    }

    private static void Report(string name, double ms, string checksum, int size)
    {
        Console.WriteLine($"{{\"bench\":\"{name}\",\"ms\":{ms:F3},\"checksum\":\"{checksum}\",\"size\":{size}}}");
    }
}
