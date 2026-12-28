using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace Rw;

internal static partial class Program
{
    private static string EnvOr(string name, string fallback)
    {
        string v = Environment.GetEnvironmentVariable(name);
        return string.IsNullOrEmpty(v) ? fallback : v;
    }

    private static IResult JsonRaw(string body, int status = 200) =>
        Results.Text(body, "application/json", Encoding.UTF8, status);

    private static async Task<string> ReadPassword(HttpRequest req)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(req.Body);
            if (doc.RootElement.TryGetProperty("password", out var pe) && pe.ValueKind == JsonValueKind.String)
                return pe.GetString();
        }
        catch
        {
        }
        return null;
    }
}
