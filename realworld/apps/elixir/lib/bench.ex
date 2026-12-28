defmodule Bench do
  def main do
    for app <- [
          :logger,
          :crypto,
          :ssl,
          :telemetry,
          :postgrex,
          :redix,
          :bandit,
          :plug,
          :argon2_elixir,
          :bcrypt_elixir,
          :hackney,
          :ex_aws,
          :req,
          :cowboy,
          :grpc
        ] do
      _ = Application.ensure_all_started(app)
    end

    :ets.new(:bench_stats, [:named_table, :public, :set, {:write_concurrency, true}])
    :ets.insert(
      :bench_stats,
      [{:db_queries, 0}, {:link_counter, 0}, {:upload_counter, 0}, {:media_counter, 0}]
    )
    :ets.new(:ws_bcast, [:named_table, :public, :set, {:write_concurrency, true}])
    {:ok, _} = Finch.start_link(name: Bench.Finch, pools: %{default: [size: 256, count: 1]})
    {:ok, _} = Bench.Singleflight.start_link([])

    db = URI.parse(System.get_env("DATABASE_URL") || "postgres://bench:bench@bench-pg:5432/bench")

    {user, pass} =
      case String.split(db.userinfo || "bench:bench", ":", parts: 2) do
        [u, p] -> {u, p}
        [u] -> {u, ""}
      end

    {:ok, _} =
      Postgrex.start_link(
        name: Bench.PG,
        hostname: db.host || "bench-pg",
        port: db.port || 5432,
        username: user,
        password: pass,
        database: String.trim_leading(db.path || "/bench", "/"),
        pool_size: 20
      )

    redis = URI.parse(System.get_env("REDIS_URL") || "redis://bench-redis:6379")

    {:ok, _} =
      Redix.start_link(
        name: Bench.Redis,
        host: redis.host || "bench-redis",
        port: redis.port || 6379
      )

    File.write!("/tmp/static.bin", for(i <- 0..262_143, into: <<>>, do: <<rem(i * 31 + 7, 256)>>))

    {:ok, _} = Bandit.start_link(plug: Bench.Router, port: 8000, ip: {0, 0, 0, 0})

    {:ok, _} =
      Supervisor.start_link(
        [{GRPC.Server.Supervisor, endpoint: Bench.GrpcEndpoint, port: 8001, start_server: true}],
        strategy: :one_for_one
      )

    Process.sleep(:infinity)
  end

end
