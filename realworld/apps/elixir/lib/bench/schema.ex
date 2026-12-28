defmodule Bench.Schema do
  use Absinthe.Schema

  object :link do
    field :code, non_null(:string)
    field :url, non_null(:string)

    field :stats, :link_stats do
      resolve fn link, _args, _res ->
        case Postgrex.query(
               Bench.PG,
               "SELECT clicks, updated_at FROM link_stats WHERE link_id = $1",
               [link.id]
             ) do
          {:ok, %Postgrex.Result{rows: [[clicks, updated_at]]}} ->
            {:ok, %{clicks: clicks, updated_at: updated_at, link: link}}

          {:ok, %Postgrex.Result{rows: []}} ->
            {:ok, nil}

          _ ->
            {:error, "db error"}
        end
      end
    end
  end

  object :link_stats do
    field :clicks, non_null(:integer)
    field :updated_at, non_null(:integer)

    field :link, :link do
      resolve fn stats, _args, _res -> {:ok, stats.link} end
    end
  end

  query do
    field :link, :link do
      arg :code, non_null(:string)

      resolve fn _root, %{code: code}, _res ->
        case Postgrex.query(
               Bench.PG,
               "SELECT id, code, url FROM links WHERE code = $1",
               [code]
             ) do
          {:ok, %Postgrex.Result{rows: [[id, c, url]]}} ->
            {:ok, %{id: id, code: c, url: url}}

          {:ok, %Postgrex.Result{rows: []}} ->
            {:ok, nil}

          _ ->
            {:error, "db error"}
        end
      end
    end
  end
end
