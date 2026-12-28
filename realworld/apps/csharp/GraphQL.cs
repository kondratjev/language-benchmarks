#nullable enable
using HotChocolate;
using HotChocolate.Types;
using Npgsql;

namespace Rw;

public sealed class Link
{
    [GraphQLIgnore]
    public long Id { get; init; }

    [GraphQLNonNullType]
    public string Code { get; init; } = "";

    [GraphQLNonNullType]
    public string Url { get; init; } = "";

    public async Task<LinkStats?> GetStats(
        [Service] NpgsqlDataSource dataSource,
        CancellationToken cancellationToken)
        => await GqlDb.LoadStatsAsync(dataSource, Id, cancellationToken);
}

public sealed class LinkStats
{
    [GraphQLIgnore]
    public long LinkId { get; init; }

    public int Clicks { get; init; }
    public int UpdatedAt { get; init; }

    public async Task<Link?> GetLink(
        [Service] NpgsqlDataSource dataSource,
        CancellationToken cancellationToken)
        => await GqlDb.LoadLinkByIdAsync(dataSource, LinkId, cancellationToken);
}

public sealed class Query
{
    public async Task<Link?> GetLink(
        string code,
        [Service] NpgsqlDataSource dataSource,
        CancellationToken cancellationToken)
        => await GqlDb.LoadLinkByCodeAsync(dataSource, code, cancellationToken);
}

internal static class GqlDb
{
    public static async Task<Link?> LoadLinkByCodeAsync(NpgsqlDataSource dataSource, string code, CancellationToken cancellationToken)
    {
        await using var conn = await dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand("SELECT id, code, url FROM links WHERE code = $1", conn);
        cmd.Parameters.AddWithValue(code);
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new Link { Id = reader.GetInt64(0), Code = reader.GetString(1), Url = reader.GetString(2) };
    }

    public static async Task<Link?> LoadLinkByIdAsync(NpgsqlDataSource dataSource, long id, CancellationToken cancellationToken)
    {
        await using var conn = await dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand("SELECT id, code, url FROM links WHERE id = $1", conn);
        cmd.Parameters.AddWithValue(id);
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new Link { Id = reader.GetInt64(0), Code = reader.GetString(1), Url = reader.GetString(2) };
    }

    public static async Task<LinkStats?> LoadStatsAsync(NpgsqlDataSource dataSource, long linkId, CancellationToken cancellationToken)
    {
        await using var conn = await dataSource.OpenConnectionAsync(cancellationToken);
        await using var cmd = new NpgsqlCommand("SELECT clicks, updated_at FROM link_stats WHERE link_id = $1", conn);
        cmd.Parameters.AddWithValue(linkId);
        await using var reader = await cmd.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new LinkStats { LinkId = linkId, Clicks = reader.GetInt32(0), UpdatedAt = (int)reader.GetInt64(1) };
    }
}
