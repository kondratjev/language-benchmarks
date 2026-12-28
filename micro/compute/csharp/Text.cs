using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Json.Schema;
using MessagePack;

namespace Bench;

internal static partial class Program
{
    private const int JsonIters = 100_000;
    private const int RegexIters = 100_000;
    private const int MsgpackIters = 200_000;
    private const int Base64Bytes = 65536;
    private const int Base64Iters = 200;
    private const int HtmlBytes = 65536;
    private const int HtmlIters = 1000;

    private static readonly string[] UrlTargets = [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
    ];
    private static readonly string[] FormBodies = [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    ];
    private static readonly byte[] HtmlPattern = { 97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178, 208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32 };
    private const string Payload = "{\"id\":12345,\"name\":\"benchmark-user\",\"active\":true,\"score\":98.5,\"tags\":[\"alpha\",\"beta\",\"gamma\"],\"meta\":{\"region\":\"eu-west-1\",\"level\":7,\"notes\":[\"one\",\"two\",\"three\"]},\"values\":[1,2,3,4,5,6,7,8,9,10]}";
    private const string RegexString = @"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$";
    private const string JsonSchemaDoc = """{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}""";

    private static readonly string[] RegexInputs =
    {
        "alice@example.com",
        "bob.smith+tag@sub.example.co.uk",
        "not-an-email",
        "user@localhost",
        "USER@EXAMPLE.COM",
        "a@b.cd",
        "a@b.c",
        "first.last@domain.io",
        "first..last@domain.io",
        "user@domain..com",
        "user@-domain.com",
        "test_123@example.org",
        "test@sub-domain.example.com",
        " space@example.com",
        "user@example.com ",
        "plainaddress",
    };

    private static readonly JsonSerializerOptions JsonOpts = new();

    private static void RegexBench()
    {
        var re = new Regex(RegexString, RegexOptions.Compiled);
        var sw = Stopwatch.StartNew();
        int matches = 0;
        for (int i = 0; i < RegexIters; i++)
        {
            for (int j = 0; j < RegexInputs.Length; j++)
            {
                if (re.IsMatch(RegexInputs[j])) matches++;
            }
        }
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("regex", ms, matches.ToString());
    }

    private static long JsonBench()
    {
        long acc = 0;
        for (int i = 0; i < JsonIters; i++)
        {
            using var doc = JsonDocument.Parse(Payload);
            var root = doc.RootElement;
            string b = JsonSerializer.Serialize(root, JsonOpts);
            acc += b.Length + root.GetProperty("meta").GetProperty("level").GetInt32();
        }
        return acc;
    }

    [MessagePackObject]
    public sealed class MpMeta
    {
        [Key("region")] public string Region { get; set; } = "";
        [Key("level")] public int Level { get; set; }
        [Key("notes")] public List<string> Notes { get; set; } = new();
    }

    [MessagePackObject]
    public sealed class MpPayload
    {
        [Key("id")] public int Id { get; set; }
        [Key("name")] public string Name { get; set; } = "";
        [Key("active")] public bool Active { get; set; }
        [Key("score")] public double Score { get; set; }
        [Key("tags")] public List<string> Tags { get; set; } = new();
        [Key("meta")] public MpMeta Meta { get; set; } = new();
        [Key("values")] public List<int> Values { get; set; } = new();
    }

    private static long MsgpackBench()
    {
        var payload = new MpPayload
        {
            Id = 12345,
            Name = "benchmark-user",
            Active = true,
            Score = 98.5,
            Tags = new List<string> { "alpha", "beta", "gamma" },
            Meta = new MpMeta
            {
                Region = "eu-west-1",
                Level = 7,
                Notes = new List<string> { "one", "two", "three" },
            },
            Values = new List<int> { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 },
        };
        byte[] seed = MessagePackSerializer.Serialize(payload);
        long acc = 0;
        for (int i = 0; i < MsgpackIters; i++)
        {
            var v = MessagePackSerializer.Deserialize<MpPayload>(seed);
            byte[] b = MessagePackSerializer.Serialize(v);
            long sum = 0;
            for (int j = 0; j < v.Values.Count; j++) sum += v.Values[j];
            acc += b.Length + v.Id + v.Meta.Level + sum;
        }
        return acc;
    }

    private static void Base64Bench()
    {
        var buf = new byte[Base64Bytes];
        for (int i = 0; i < buf.Length; i++) buf[i] = (byte)((i * 31 + 7) & 0xff);
        ulong acc = 0;
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < Base64Iters; it++)
        {
            string enc = Convert.ToBase64String(buf);
            byte[] dec = Convert.FromBase64String(enc);
            if (dec.Length != buf.Length || dec[0] != buf[0] || dec[dec.Length - 1] != buf[buf.Length - 1])
                throw new Exception("base64 failed");
            acc += (ulong)enc.Length + enc[0] + enc[enc.Length - 1] + dec[0] + dec[dec.Length - 1];
        }
        Report("base64", sw.Elapsed.TotalMilliseconds, acc.ToString());
    }

    private static void HtmlBench()
    {
        var input = new byte[HtmlBytes];
        for (int i = 0; i < input.Length; i++) input[i] = HtmlPattern[i % 32];
        var output = new byte[HtmlBytes * 2];
        int len = 0;
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < HtmlIters; it++)
        {
            if (!System.Text.Unicode.Utf8.IsValid(input)) throw new Exception("utf8 failed");
            len = 0;
            for (int i = 0; i < input.Length; i++)
            {
                byte b = input[i];
                switch (b)
                {
                    case 38:
                        output[len++] = 38; output[len++] = 97; output[len++] = 109; output[len++] = 112; output[len++] = 59;
                        break;
                    case 60:
                        output[len++] = 38; output[len++] = 108; output[len++] = 116; output[len++] = 59;
                        break;
                    case 62:
                        output[len++] = 38; output[len++] = 103; output[len++] = 116; output[len++] = 59;
                        break;
                    case 34:
                        output[len++] = 38; output[len++] = 113; output[len++] = 117; output[len++] = 111; output[len++] = 116; output[len++] = 59;
                        break;
                    case 39:
                        output[len++] = 38; output[len++] = 35; output[len++] = 51; output[len++] = 57; output[len++] = 59;
                        break;
                    default:
                        output[len++] = b;
                        break;
                }
            }
        }
        var slice = new byte[len];
        Array.Copy(output, slice, len);
        Report("html", sw.Elapsed.TotalMilliseconds, Fnv1a(slice, 1).ToString());
    }

    private static int FormScore(string s)
    {
        int score = 0;
        foreach (string pair in s.Split('&'))
        {
            int eq = pair.IndexOf('=');
            string k = eq >= 0 ? pair.Substring(0, eq) : pair;
            string v = eq >= 0 ? pair.Substring(eq + 1) : "";
            k = System.Net.WebUtility.UrlDecode(k);
            v = System.Net.WebUtility.UrlDecode(v);
            score += Encoding.UTF8.GetByteCount(k) + Encoding.UTF8.GetByteCount(v);
        }
        return score;
    }

    private static void UrlBench()
    {
        long acc = 0;
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < 2000; it++)
        {
            foreach (string target in UrlTargets)
            {
                var u = new Uri(target);
                acc += u.Scheme.Length + u.Host.Length + u.Port + u.AbsolutePath.Length;
                if (u.Query.Length > 1) acc += FormScore(u.Query.Substring(1));
            }
            foreach (string form in FormBodies) acc += FormScore(form);
        }
        Report("url", sw.Elapsed.TotalMilliseconds, acc.ToString());
    }

    private static void NdjsonBench(string path)
    {
        using var fs = File.OpenRead(path);
        var buf = new byte[64 * 1024];
        int len = 0, pos = 0;
        ulong matched = 0, idSum = 0, latSum = 0;
        var sw = Stopwatch.StartNew();
        while (true)
        {
            int nl = Array.IndexOf(buf, (byte)'\n', pos, len - pos);
            if (nl >= 0)
            {
                ProcessNdLine(buf.AsMemory(pos, nl - pos), ref matched, ref idSum, ref latSum);
                pos = nl + 1;
                continue;
            }
            if (pos > 0)
            {
                Buffer.BlockCopy(buf, pos, buf, 0, len - pos);
                len -= pos;
                pos = 0;
            }
            int n = fs.Read(buf, len, buf.Length - len);
            if (n == 0)
            {
                if (len > 0) ProcessNdLine(buf.AsMemory(0, len), ref matched, ref idSum, ref latSum);
                break;
            }
            len += n;
        }
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("ndjson", ms, $"{matched}:{idSum}:{latSum}");
    }

    private static long DatetimeBench()
    {
        long acc = 0;
        for (int i = 0; i < 10000; i++)
        {
            long epoch = 1700000000L + i * 10007L;
            string s = DateTimeOffset.FromUnixTimeSeconds(epoch)
                .ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
            var t = DateTimeOffset.ParseExact(s, "yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal);
            acc += t.ToUnixTimeSeconds();
        }
        return acc;
    }

    private static int JsonschemaBench()
    {
        var schema = JsonSchema.FromText(JsonSchemaDoc);
        int valid = 0;
        for (int i = 0; i < 2000; i++)
        {
            string name = $"user-{i}";
            int score = i % 101;
            string tags = $"[\"t{i % 7}\"]";
            string child = $"{{\"flag\":{(i % 2 == 0 ? "true" : "false")}}}";
            switch (i % 5)
            {
                case 1: score = 150; break;
                case 2: name = "BAD NAME"; break;
                case 3: tags = "null"; break;
                case 4: child = "{\"flag\":\"yes\"}"; break;
            }
            string doc = i % 5 == 3
                ? $"{{\"id\":{i},\"name\":\"{name}\",\"score\":{score},\"child\":{child}}}"
                : $"{{\"id\":{i},\"name\":\"{name}\",\"score\":{score},\"tags\":{tags},\"child\":{child}}}";
            using var je = JsonDocument.Parse(doc);
            if (schema.Evaluate(je.RootElement).IsValid) valid++;
        }
        return valid;
    }

    private static void ProcessNdLine(ReadOnlyMemory<byte> line, ref ulong matched, ref ulong idSum, ref ulong latSum)
    {
        if (line.Length == 0) return;
        using var doc = JsonDocument.Parse(line);
        var root = doc.RootElement;
        bool ok = root.GetProperty("ok").GetBoolean();
        long status = root.GetProperty("status").GetInt64();
        if (ok && status < 500)
        {
            matched++;
            idSum += root.GetProperty("id").GetUInt64();
            latSum += (ulong)Math.Round(root.GetProperty("latency_ms").GetDouble() * 100.0, MidpointRounding.AwayFromZero);
        }
    }
}
