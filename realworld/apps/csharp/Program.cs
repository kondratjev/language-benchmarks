using Amazon.Runtime;
using Amazon.S3;
using HotChocolate.AspNetCore;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using StackExchange.Redis;

namespace Rw;

internal static partial class Program
{
    private static NpgsqlDataSource _dataSource;
    private static IDatabase _rdb;

    public static async Task Main(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.Services.AddGrpc();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(o =>
        {
            o.Listen(System.Net.IPAddress.Any, 8000, l => l.Protocols = HttpProtocols.Http1);
            o.Listen(System.Net.IPAddress.Any, 8001, l => l.Protocols = HttpProtocols.Http2);
            o.AllowSynchronousIO = false;
            o.AddServerHeader = false;
            o.Limits.MaxRequestBodySize = 64 * 1024 * 1024;
            o.Limits.MaxConcurrentConnections = null;
        });
        builder.Services.Configure<FormOptions>(o =>
        {
            o.MultipartBodyLengthLimit = 64 * 1024 * 1024;
            o.ValueLengthLimit = int.MaxValue;
            o.MultipartHeadersLengthLimit = int.MaxValue;
        });

        var dbUrl = Environment.GetEnvironmentVariable("DATABASE_URL") ?? "";
        _dataSource = NpgsqlDataSource.Create(ParseDbUrl(dbUrl));
        builder.Services.AddSingleton(_dataSource);
        builder.Services.AddGraphQLServer().AddQueryType<Query>();
        for (int attempt = 0; attempt < 120; attempt++)
        {
            try
            {
                await using var conn = await _dataSource.OpenConnectionAsync();
                await using var cmd = new NpgsqlCommand("SELECT 1", conn);
                await cmd.ExecuteScalarAsync();
                break;
            }
            catch when (attempt < 119)
            {
                await Task.Delay(250);
            }
        }

        var redisUrl = Environment.GetEnvironmentVariable("REDIS_URL") ?? "";
        var (rhost, rport) = ParseRedis(redisUrl);
        ConnectionMultiplexer mux = null;
        for (int attempt = 0; attempt < 120; attempt++)
        {
            try
            {
                mux = await ConnectionMultiplexer.ConnectAsync($"{rhost}:{rport},abortConnect=false,connectTimeout=5000");
                await mux.GetDatabase().PingAsync();
                break;
            }
            catch when (attempt < 119)
            {
                await Task.Delay(250);
            }
        }
        _rdb = mux!.GetDatabase();

        var slowBase = Environment.GetEnvironmentVariable("SLOW_BASE") ?? "http://bench-slow:9000";
        var s3Endpoint = EnvOr("S3_ENDPOINT", "http://bench-s3:9000").TrimEnd('/');
        _s3Bucket = EnvOr("S3_BUCKET", "bench");
        var s3Access = EnvOr("S3_ACCESS_KEY", "minioadmin");
        var s3Secret = EnvOr("S3_SECRET_KEY", "minioadmin");
        var s3Region = EnvOr("S3_REGION", "us-east-1");
        _s3 = new AmazonS3Client(
            new BasicAWSCredentials(s3Access, s3Secret),
            new AmazonS3Config
            {
                ServiceURL = s3Endpoint,
                ForcePathStyle = true,
                AuthenticationRegion = s3Region,
            });
        _http = new HttpClient(new SocketsHttpHandler
        {
            MaxConnectionsPerServer = 256,
            PooledConnectionLifetime = TimeSpan.FromMinutes(10),
        })
        { Timeout = TimeSpan.FromSeconds(10) };

        var staticBuf = new byte[262144];
        for (int i = 0; i < staticBuf.Length; i++) staticBuf[i] = (byte)((i * 31 + 7) & 0xFF);
        File.WriteAllBytes("/tmp/static.bin", staticBuf);

        Directory.CreateDirectory("/tmp/upload");
        _uploadFiles = new FileStream[UploadSlots, 2];
        for (int slot = 0; slot < UploadSlots; slot++)
        {
            for (int k = 0; k < 2; k++)
            {
                _uploadFiles[slot, k] = new FileStream(
                    $"/tmp/upload/{slot}-file{k + 1}.bin",
                    FileMode.OpenOrCreate,
                    FileAccess.ReadWrite,
                    FileShare.ReadWrite,
                    bufferSize: 1,
                    FileOptions.None);
            }
        }

        var app = builder.Build();

        app.UseWebSockets();
        app.MapGrpcService<EventStreamService>();
        app.MapGraphQL("/graphql");

        app.MapGet("/health", () => JsonRaw("{\"ok\":true}"));
        app.MapGet("/static.bin", () => Results.File("/tmp/static.bin", "application/octet-stream"));

        app.MapGet("/links/{code}", (string code) => GetLink(code));
        app.MapPost("/links", CreateLink);
        app.MapGet("/queries", Queries);
        app.MapPost("/transfer", Transfer);
        app.MapGet("/auth/token", AuthToken);
        app.MapGet("/auth", AuthVerify);
        app.MapPost("/upload", UploadFile).Accepts<IFormFileCollection>("multipart/form-data").DisableAntiforgery();
        app.MapPost("/csv-import", CsvImport).Accepts<IFormFileCollection>("multipart/form-data").DisableAntiforgery();
        app.MapGet("/csv-export", (Func<IResult>)CsvExport);
        app.MapGet("/top-links", TopLinks);
        app.MapPost("/batch-write", BatchWrite);
        app.MapPost("/media", CreateMedia);
        app.MapGet("/media/read", ReadMedia);
        app.MapGet("/large-json", LargeJson);
        app.MapGet("/nested", Nested);
        app.MapGet("/fortunes", Fortunes);
        app.MapGet("/delay", async (HttpRequest req) =>
        {
            int ms = 10;
            if (req.Query.TryGetValue("ms", out var v) && int.TryParse(v.ToString(), out var parsed)) ms = parsed;
            ms = Math.Clamp(ms, 0, 1000);
            await Task.Delay(ms);
            return JsonRaw($"{{\"ms\":{ms}}}");
        });
        app.MapGet("/stream", StreamHandler);
        app.MapGet("/events", EventsHandler);
        app.MapGet("/ws", WsHandler);
        app.MapGet("/ws-broadcast", WsBroadcastHandler);
        app.MapPost("/parse", ParseItems);
        app.MapPost("/hash", HashBody);
        app.MapGet("/aggregate", () => Aggregate(slowBase));
        app.MapGet("/cache/{code}", (string code) => CacheLink(code));
        app.MapGet("/cache/stats", CacheStats);
        app.MapGet("/qr", () => QrPng());
        app.MapPost("/password", PasswordHandler);
        app.MapPost("/argon2", Argon2Handler);
        app.MapGet("/pg-types", PgTypes);
        app.MapGet("/range", RangeScan);

        await app.RunAsync();
    }
}
