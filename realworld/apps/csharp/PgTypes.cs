using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Rw;

internal static partial class Program
{
    private static readonly JsonWriterOptions PgJsonOptions = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static async Task<IResult> PgTypes()
    {
        const string sql =
            "SELECT i::smallint, i::integer, (1234567890123)::bigint + i, " +
            "(12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true, " +
            "'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8), " +
            "'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid, " +
            "date '2024-02-29', timestamp '2024-02-29 12:34:56.789', " +
            "timestamptz '2024-02-29 12:34:56.789+00', " +
            "'{\"k\":1,\"arr\":[1,2],\"s\":\"é\"}'::jsonb, " +
            "ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d\"e']::text[], " +
            "'\\xdeadbeef'::bytea " +
            "FROM generate_series(1, @p) AS i";
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@p", 50);
            await using var r = await cmd.ExecuteReaderAsync();

            using var ms = new MemoryStream(17207);
            using (var w = new Utf8JsonWriter(ms, PgJsonOptions))
            {
                w.WriteStartArray();
                while (await r.ReadAsync())
                {
                    w.WriteStartObject();
                    w.WriteNumber("i2", r.GetFieldValue<short>(0));
                    w.WriteNumber("i4", r.GetFieldValue<int>(1));
                    w.WriteNumber("i8", r.GetFieldValue<long>(2));
                    w.WriteNumber("num", r.GetFieldValue<decimal>(3));
                    w.WriteNumber("f4", r.GetFieldValue<float>(4));
                    w.WriteNumber("f8", r.GetFieldValue<double>(5));
                    w.WriteBoolean("b", r.GetFieldValue<bool>(6));
                    w.WriteString("txt", r.GetFieldValue<string>(7));
                    w.WriteString("vc", r.GetFieldValue<string>(8));
                    w.WriteString("bp", r.GetFieldValue<string>(9).PadRight(8));
                    w.WriteString("uu", r.GetFieldValue<Guid>(10).ToString());
                    w.WriteString("d", r.GetFieldValue<DateOnly>(11).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
                    w.WriteString("ts", r.GetFieldValue<DateTime>(12).ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture));
                    w.WriteString("tstz", r.GetFieldValue<DateTime>(13).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture) + "Z");
                    w.WritePropertyName("js");
                    using (var doc = JsonDocument.Parse(r.GetFieldValue<string>(14)))
                        doc.RootElement.WriteTo(w);
                    w.WritePropertyName("ia");
                    w.WriteStartArray();
                    foreach (var v in r.GetFieldValue<int[]>(15)) w.WriteNumberValue(v);
                    w.WriteEndArray();
                    w.WritePropertyName("ta");
                    w.WriteStartArray();
                    foreach (var v in r.GetFieldValue<string[]>(16)) w.WriteStringValue(v);
                    w.WriteEndArray();
                    w.WriteString("by", "\\x" + Convert.ToHexStringLower(r.GetFieldValue<byte[]>(17)));
                    w.WriteEndObject();
                }
                w.WriteEndArray();
            }
            ms.WriteByte((byte)'\n');
            return Results.Bytes(ms.ToArray(), "application/json; charset=utf-8");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private static async Task<IResult> RangeScan(HttpRequest req)
    {
        int start = 1;
        if (req.Query.TryGetValue("start", out var sv) && int.TryParse(sv.ToString(), out var sp)) start = sp;
        int length = 20;
        if (req.Query.TryGetValue("len", out var lv) && int.TryParse(lv.ToString(), out var lp)) length = lp;
        if (start < 1) start = 1;
        length = Math.Clamp(length, 1, 100);
        const string sql = "SELECT id, code, url FROM links WHERE id >= @p0 ORDER BY id LIMIT @p1";
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand(sql, conn);
            cmd.Parameters.AddWithValue("@p0", start);
            cmd.Parameters.AddWithValue("@p1", length);
            await using var r = await cmd.ExecuteReaderAsync();

            using var ms = new MemoryStream(1024);
            using (var w = new Utf8JsonWriter(ms, PgJsonOptions))
            {
                w.WriteStartArray();
                while (await r.ReadAsync())
                {
                    w.WriteStartObject();
                    w.WriteNumber("id", r.GetFieldValue<long>(0));
                    w.WriteString("code", r.GetFieldValue<string>(1));
                    w.WriteString("url", r.GetFieldValue<string>(2));
                    w.WriteEndObject();
                }
                w.WriteEndArray();
            }
            ms.WriteByte((byte)'\n');
            return Results.Bytes(ms.ToArray(), "application/json; charset=utf-8");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }
}
