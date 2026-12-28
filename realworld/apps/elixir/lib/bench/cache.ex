defmodule Bench.Cache do
  alias Bench.Http

  def stats(conn) do
    n = :ets.lookup_element(:bench_stats, :db_queries, 2)
    Http.json(conn, %{db_queries: n})
  end

  def get_link(conn, code) do
    key = "cache:link:" <> code

    case Redix.command(Bench.Redis, ["GET", key]) do
      {:ok, url} when is_binary(url) ->
        Http.json(conn, %{code: code, url: url})

      {:ok, nil} ->
        result =
          Bench.Singleflight.fetch(code, fn ->
            case Postgrex.query(Bench.PG, "SELECT url FROM links WHERE code = $1", [code]) do
              {:ok, %Postgrex.Result{rows: [[url]]}} ->
                :ets.update_counter(:bench_stats, :db_queries, 1)
                _ = Redix.command(Bench.Redis, ["SET", key, url, "PX", "100"])
                {:ok, url}

              {:ok, %Postgrex.Result{rows: []}} ->
                :ets.update_counter(:bench_stats, :db_queries, 1)
                :not_found

              _ ->
                :error
            end
          end)

        case result do
          {:ok, url} -> Http.json(conn, %{code: code, url: url})
          :not_found -> Http.json(conn, %{error: "not found"}, 404)
          _ -> Http.json(conn, %{error: "cache error"}, 500)
        end

      _ ->
        Http.json(conn, %{error: "cache error"}, 500)
    end
  end
end
