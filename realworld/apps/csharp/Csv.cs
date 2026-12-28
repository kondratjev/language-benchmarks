using System.Globalization;
using System.Text;
using CsvHelper;
using CsvHelper.Configuration;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Rw;

internal static partial class Program
{
    private static readonly string[] CsvHeader = { "id", "name", "quote", "note" };

    private static byte[] BuildCsvExport()
    {
        using var ms = new MemoryStream(365789);
        void WriteField(string s)
        {
            bool quote = s.IndexOfAny(new[] { ',', '"', '\r', '\n' }) >= 0;
            string v = quote ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;
            var b = Encoding.UTF8.GetBytes(v);
            ms.Write(b, 0, b.Length);
        }
        void WriteRow(string id, string name, string quote, string note)
        {
            WriteField(id); ms.WriteByte((byte)',');
            WriteField(name); ms.WriteByte((byte)',');
            WriteField(quote); ms.WriteByte((byte)',');
            WriteField(note);
            ms.WriteByte((byte)'\r'); ms.WriteByte((byte)'\n');
        }
        WriteRow("id", "name", "quote", "note");
        for (int i = 1; i <= 10000; i++)
        {
            string quote = i % 997 == 0 ? "he said \"hi, there\""
                : i % 991 == 0 ? "line1\nline2"
                : $"quote-{i}";
            string note = i % 991 == 0 ? "multi,part" : $"note-{i}";
            WriteRow(i.ToString(), $"user-{i}", quote, note);
        }
        return ms.ToArray();
    }

    private static IResult CsvExport() => Results.Bytes(BuildCsvExport(), "text/csv; charset=utf-8");

    private static async Task<IResult> CsvImport(IFormFileCollection files)
    {
        IFormFile file = null;
        foreach (var f in files)
        {
            if (f.Name == "file") { file = f; break; }
        }
        file ??= files.Count > 0 ? files[0] : null;
        if (file == null) return JsonRaw("{\"error\":\"bad request\"}", 400);

        var rows = new List<(int Id, string Name, string Quote, string Note)>();
        long checksum = 0;
        try
        {
            await using var stream = file.OpenReadStream();
            using var text = new StreamReader(stream, Encoding.UTF8);
            var config = new CsvConfiguration(CultureInfo.InvariantCulture)
            {
                HasHeaderRecord = true,
                TrimOptions = TrimOptions.None,
            };
            using var csv = new CsvReader(text, config);
            if (!await csv.ReadAsync())
                return JsonRaw("{\"error\":\"bad request\"}", 400);
            csv.ReadHeader();
            var header = csv.HeaderRecord;
            if (header == null || header.Length != 4)
                return JsonRaw("{\"error\":\"bad request\"}", 400);
            for (int i = 0; i < 4; i++)
            {
                if (header[i] != CsvHeader[i])
                    return JsonRaw("{\"error\":\"bad request\"}", 400);
            }
            while (await csv.ReadAsync())
            {
                if (csv.Context.Parser.Count != 4)
                    return JsonRaw("{\"error\":\"bad request\"}", 400);
                string idText = csv.GetField<string>(0);
                if (!int.TryParse(idText, out int id))
                    return JsonRaw("{\"error\":\"bad request\"}", 400);
                rows.Add((id, csv.GetField<string>(1), csv.GetField<string>(2), csv.GetField<string>(3)));
                checksum += id;
            }
        }
        catch (CsvHelperException)
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }

        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var tx = await conn.BeginTransactionAsync();
            const int chunk = 1000;
            for (int start = 0; start < rows.Count; start += chunk)
            {
                int n = Math.Min(chunk, rows.Count - start);
                var sb = new StringBuilder("INSERT INTO csv_items(id,name,quote,note) VALUES ");
                for (int i = 0; i < n; i++)
                {
                    if (i > 0) sb.Append(',');
                    sb.Append($"(@p{4 * i + 1},@p{4 * i + 2},@p{4 * i + 3},@p{4 * i + 4})");
                }
                sb.Append(" ON CONFLICT (id) DO NOTHING");
                await using var cmd = new NpgsqlCommand(sb.ToString(), conn, tx);
                for (int i = 0; i < n; i++)
                {
                    var r = rows[start + i];
                    cmd.Parameters.AddWithValue($"@p{4 * i + 1}", r.Id);
                    cmd.Parameters.AddWithValue($"@p{4 * i + 2}", r.Name);
                    cmd.Parameters.AddWithValue($"@p{4 * i + 3}", r.Quote);
                    cmd.Parameters.AddWithValue($"@p{4 * i + 4}", r.Note);
                }
                await cmd.ExecuteNonQueryAsync();
            }
            await tx.CommitAsync();
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
        return JsonRaw($"{{\"rows\":{rows.Count},\"checksum\":{checksum}}}");
    }
}
