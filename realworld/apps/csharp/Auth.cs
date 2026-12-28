using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Rw;

internal static partial class Program
{
    private const string JwtSecret = "realworld-secret-2026-32-bytes-key";

    private static readonly JsonWebTokenHandler JwtHandler = new() { MapInboundClaims = false };
    private static readonly TokenValidationParameters JwtParams = new()
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateLifetime = true,
        RequireExpirationTime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtSecret)),
        ValidAlgorithms = new[] { "HS256" },
        ClockSkew = TimeSpan.Zero,
    };

    private static byte[] Base64UrlDecode(string s)
    {
        string t = s.Replace('-', '+').Replace('_', '/');
        int pad = (4 - t.Length % 4) % 4;
        if (pad > 0) t += new string('=', pad);
        return Convert.FromBase64String(t);
    }

    private static IResult AuthToken()
    {
        try
        {
            var token = JwtHandler.CreateToken(new SecurityTokenDescriptor
            {
                Subject = new ClaimsIdentity(new[] { new Claim("sub", "bench") }),
                Expires = DateTimeOffset.FromUnixTimeSeconds(4102444800).UtcDateTime,
                IssuedAt = DateTime.UtcNow,
                SigningCredentials = new SigningCredentials(
                    new SymmetricSecurityKey(Encoding.UTF8.GetBytes(JwtSecret)),
                    SecurityAlgorithms.HmacSha256),
            });
            return JsonRaw($"{{\"token\":{JsonSerializer.Serialize(token)}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"jwt error\"}", 500);
        }
    }

    private static async Task<IResult> AuthVerify(HttpRequest req)
    {
        string auth = req.Headers.Authorization.ToString();
        if (!auth.StartsWith("Bearer ", StringComparison.Ordinal)) return JsonRaw("{\"error\":\"unauthorized\"}", 401);
        try
        {
            var result = await JwtHandler.ValidateTokenAsync(auth.Substring(7), JwtParams);
            if (!result.IsValid || !result.Claims.TryGetValue("sub", out var subObj) ||
                subObj is not string sub || string.IsNullOrEmpty(sub))
                return JsonRaw("{\"error\":\"unauthorized\"}", 401);
            return JsonRaw($"{{\"ok\":true,\"sub\":{JsonSerializer.Serialize(sub)}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"unauthorized\"}", 401);
        }
    }
}
