defmodule Bench.Db do
  import Plug.Conn
  alias Bench.Http

  def get_link(conn, code) do
    case Postgrex.query(Bench.PG, "SELECT code, url FROM links WHERE code = $1", [code]) do
      {:ok, %Postgrex.Result{rows: [[c, u]]}} -> Http.json(conn, %{code: c, url: u})
      {:ok, %Postgrex.Result{rows: []}} -> Http.json(conn, %{error: "not found"}, 404)
      _ -> Http.json(conn, %{error: "db error"}, 500)
    end
  end

  def create_link(conn) do
    case Http.read_json(conn) do
      {:ok, %{"url" => url}, conn} when is_binary(url) and url != "" ->
        n = :ets.update_counter(:bench_stats, :link_counter, 1)
        code = "gen-#{System.pid()}-#{n}"

        case Postgrex.query(
               Bench.PG,
               "INSERT INTO links(code, url) VALUES ($1, $2)",
               [code, url]
             ) do
          {:ok, _} -> Http.json(conn, %{ok: true})
          _ -> Http.json(conn, %{error: "db error"}, 500)
        end

      {:ok, _, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def queries(conn) do
    conn = fetch_query_params(conn)
    raw = Map.get(conn.query_params, "count", "20")

    n =
      case Integer.parse(raw) do
        {v, _} -> v
        :error -> 20
      end

    count = n |> min(100) |> max(1)

    result =
      DBConnection.run(Bench.PG, fn db ->
        Enum.reduce_while(1..count, {:ok, 0}, fn i, {:ok, sum} ->
          code = "code-" <> String.pad_leading(Integer.to_string(i), 4, "0")

          case Postgrex.query(db, "SELECT url FROM links WHERE code = $1", [code]) do
            {:ok, %Postgrex.Result{rows: [[url]]}} ->
              {:cont, {:ok, sum + byte_size(url)}}

            _ ->
              {:halt, :error}
          end
        end)
      end)

    case result do
      {:ok, sum} -> Http.json(conn, %{count: count, sum: sum})
      _ -> Http.json(conn, %{error: "db error"}, 500)
    end
  end

  def transfer(conn) do
    with {:ok, body, conn} <- Http.read_json(conn),
         %{"from" => from, "to" => to, "amount" => amount} <- body,
         true <- is_integer(from) and from >= 1 and from <= 10,
         true <- is_integer(to) and to >= 1 and to <= 10,
         true <- from != to,
         true <- is_integer(amount) and amount > 0 do
      a = min(from, to)
      b = max(from, to)

      result =
        Postgrex.transaction(Bench.PG, fn tx ->
          with {:ok, %Postgrex.Result{rows: [[bal_a]]}} <-
                 Postgrex.query(
                   tx,
                   "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE",
                   [a]
                 ),
               {:ok, %Postgrex.Result{rows: [[bal_b]]}} <-
                 Postgrex.query(
                   tx,
                   "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE",
                   [b]
                 ) do
            bal_from = if from == a, do: bal_a, else: bal_b

            if bal_from < amount do
              DBConnection.rollback(tx, :insufficient)
            else
              with {:ok, _} <-
                     Postgrex.query(
                       tx,
                       "UPDATE accounts SET balance = balance - $1 WHERE id = $2",
                       [amount, from]
                     ),
                   {:ok, _} <-
                     Postgrex.query(
                       tx,
                       "UPDATE accounts SET balance = balance + $1 WHERE id = $2",
                       [amount, to]
                     ) do
                :ok
              else
                _ -> DBConnection.rollback(tx, :db)
              end
            end
          else
            _ -> DBConnection.rollback(tx, :db)
          end
        end)

      case result do
        {:ok, :ok} -> Http.json(conn, %{ok: true})
        {:error, :insufficient} -> Http.json(conn, %{error: "insufficient"}, 400)
        _ -> Http.json(conn, %{error: "db error"}, 500)
      end
    else
      {:error, conn} -> Http.json(conn, %{error: "bad request"}, 400)
      _ -> Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def top_links(conn) do
    case Postgrex.query(
           Bench.PG,
           "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100",
           []
         ) do
      {:ok, %Postgrex.Result{rows: rows}} ->
        items =
          Enum.map(rows, fn [id, code, url, clicks, updated_at] ->
            %{id: id, code: code, url: url, clicks: clicks, updated_at: updated_at}
          end)

        Http.json(conn, items)

      _ ->
        Http.json(conn, %{error: "db error"}, 500)
    end
  end

  # jsonb column cast ::text: Postgrex map decode loses PG key order (Erlang small-map term order).
  def pg_types(conn) do
    sql = """
    SELECT i::smallint, i::integer, (1234567890123)::bigint + i,
      (12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true,
      'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8),
      'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid,
      date '2024-02-29', timestamp '2024-02-29 12:34:56.789',
      timestamptz '2024-02-29 12:34:56.789+00',
      ('{"k":1,"arr":[1,2],"s":"é"}'::jsonb)::text,
      ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[],
      '\\xdeadbeef'::bytea
    FROM generate_series(1, $1) AS i
    """

    case Postgrex.query(Bench.PG, sql, [50]) do
      {:ok, %Postgrex.Result{rows: rows}} ->
        body = "[" <> Enum.map_join(rows, ",", &pg_row/1) <> "]\n"

        conn
        |> put_resp_header("content-type", "application/json")
        |> send_resp(200, body)

      _ ->
        Http.json(conn, %{error: "db error"}, 500)
    end
  end

  def range_scan(conn) do
    conn = fetch_query_params(conn)

    parse = fn name, default ->
      case Integer.parse(Map.get(conn.query_params, name, "")) do
        {v, ""} -> v
        _ -> default
      end
    end

    start = max(parse.("start", 1), 1)
    len = parse.("len", 20) |> min(100) |> max(1)

    case Postgrex.query(
           Bench.PG,
           "SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2",
           [start, len]
         ) do
      {:ok, %Postgrex.Result{rows: rows}} ->
        body =
          "[" <>
            Enum.map_join(rows, ",", fn [id, code, url] ->
              ~s({"id":#{id},"code":#{JSON.encode!(code)},"url":#{JSON.encode!(url)}})
            end) <> "]\n"

        conn
        |> put_resp_header("content-type", "application/json")
        |> send_resp(200, body)

      _ ->
        Http.json(conn, %{error: "db error"}, 500)
    end
  end

  defp pg_row([i2, i4, i8, num, f4, f8, b, txt, vc, bp, uu, d, ts, tstz, js, ia, ta, by]) do
    [
      ~s({"i2":#{i2},"i4":#{i4},"i8":#{i8},"num":#{Decimal.to_string(num)},),
      ~s("f4":#{float_str(f4)},"f8":#{float_str(f8)},"b":#{b},),
      ~s("txt":#{JSON.encode!(txt)},"vc":#{JSON.encode!(vc)},),
      ~s("bp":#{JSON.encode!(String.pad_trailing(bp, 8))},"uu":#{JSON.encode!(fmt_uuid(uu))},),
      ~s("d":#{JSON.encode!(Date.to_string(d))},"ts":#{JSON.encode!(fmt_naive(ts))},),
      ~s("tstz":#{JSON.encode!(fmt_tstz(tstz))},"js":#{compact_json(js)},),
      ~s("ia":[#{Enum.join(ia, ",")}],"ta":[#{Enum.map_join(ta, ",", &JSON.encode!/1)}],),
      ~s("by":#{JSON.encode!("\\x" <> Base.encode16(by, case: :lower))}})
    ]
    |> IO.iodata_to_binary()
  end

  defp float_str(f), do: :erlang.float_to_binary(f, [:short])

  defp fmt_uuid(<<_::128>> = bin) do
    hex = Base.encode16(bin, case: :lower)
    <<a::binary-size(8), b::binary-size(4), c::binary-size(4), d::binary-size(4), e::binary-size(12)>> = hex
    Enum.join([a, b, c, d, e], "-")
  end

  defp fmt_uuid(s) when is_binary(s), do: String.downcase(s)

  defp millis(%{microsecond: {us, _}}), do: us |> div(1000) |> Integer.to_string() |> String.pad_leading(3, "0")

  defp fmt_naive(%NaiveDateTime{} = ndt),
    do: Calendar.strftime(ndt, "%Y-%m-%dT%H:%M:%S") <> "." <> millis(ndt)

  defp fmt_tstz(%DateTime{} = dt) do
    utc =
      case DateTime.shift_zone(dt, "Etc/UTC") do
        {:ok, u} -> u
        _ -> dt
      end

    Calendar.strftime(utc, "%Y-%m-%dT%H:%M:%S") <> "." <> millis(utc) <> "Z"
  end

  defp compact_json(bin), do: compact_json(bin, false, [])
  defp compact_json(<<>>, _in_str, acc), do: acc |> Enum.reverse() |> IO.iodata_to_binary()

  defp compact_json(<<c, rest::binary>>, true, acc) when c == ?\\ do
    case rest do
      <<c2, rest2::binary>> -> compact_json(rest2, true, [<<c, c2>> | acc])
      <<>> -> compact_json(<<>>, true, [<<c>> | acc])
    end
  end

  defp compact_json(<<c, rest::binary>>, in_str, acc) do
    cond do
      c == ?" -> compact_json(rest, not in_str, [<<c>> | acc])
      not in_str and c in [?\s, ?\t, ?\n, ?\r] -> compact_json(rest, in_str, acc)
      true -> compact_json(rest, in_str, [<<c>> | acc])
    end
  end

  def batch_write(conn) do
    case Http.read_json(conn) do
      {:ok, %{"count" => count}, conn} when is_integer(count) and count >= 1 and count <= 100 ->
        ns = Enum.to_list(0..(count - 1))
        params = Enum.flat_map(ns, fn i -> [i, "batch-#{i}-#{String.duplicate("x", 32)}"] end)

        placeholders =
          ns
          |> Enum.with_index()
          |> Enum.map(fn {_, idx} -> "($#{idx * 2 + 1},$#{idx * 2 + 2})" end)
          |> Enum.join(",")

        case Postgrex.query(
               Bench.PG,
               "INSERT INTO batch_items(n, payload) VALUES " <> placeholders,
               params
             ) do
          {:ok, _} -> Http.json(conn, %{ok: true, rows: count})
          _ -> Http.json(conn, %{error: "db error"}, 500)
        end

      {:ok, _, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end
end
