defmodule Bench.Router do
  import Bench.Http, only: [json: 2, json: 3]
  use Plug.Router
  use Plug.ErrorHandler

  plug Plug.Parsers,
    parsers: [:multipart],
    pass: ["*/*"],
    length: 4_000_000,
    file_length: 4_000_000

  plug :match
  plug :dispatch

  get "/health" do
    json(conn, %{ok: true})
  end

  get "/static.bin" do
    conn
    |> put_resp_header("content-type", "application/octet-stream")
    |> send_file(200, "/tmp/static.bin")
  end

  get "/links/:code" do
    Bench.Db.get_link(conn, code)
  end

  post "/links" do
    Bench.Db.create_link(conn)
  end

  get "/queries" do
    Bench.Db.queries(conn)
  end

  post "/transfer" do
    Bench.Db.transfer(conn)
  end

  get "/auth/token" do
    Bench.Auth.token(conn)
  end

  get "/auth" do
    Bench.Auth.verify(conn)
  end

  get "/top-links" do
    Bench.Db.top_links(conn)
  end

  post "/batch-write" do
    Bench.Db.batch_write(conn)
  end

  get "/nested" do
    json(conn, nested_node(0, 0))
  end

  post "/graphql" do
    case Bench.Http.read_json(conn) do
      {:ok, %{"query" => query}, conn} when is_binary(query) ->
        case Absinthe.run(query, Bench.Schema, context: %{pool: Bench.PG}) do
          {:ok, result} -> json(conn, result)
          {:error, result} -> json(conn, result)
        end

      {:ok, _, conn} ->
        json(conn, %{errors: [%{message: "missing query"}]}, 400)

      {:error, conn} ->
        json(conn, %{errors: [%{message: "bad request"}]}, 400)
    end
  end

  get "/fortunes" do
    %Postgrex.Result{rows: rows} =
      Postgrex.query!(Bench.PG, "SELECT id, message FROM fortunes", [])

    rows =
      Enum.sort_by(
        [{0, "Additional fortune added at request time."} | Enum.map(rows, fn [id, msg] -> {id, msg} end)],
        fn {_id, msg} -> msg end
      )

    body =
      "<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>" <>
        Enum.map_join(rows, fn {id, msg} ->
          "<tr><td>#{id}</td><td>#{escape_html(msg)}</td></tr>"
        end) <> "</table></body></html>"

    conn
    |> put_resp_content_type("text/html")
    |> send_resp(200, body)
  end

  get "/delay" do
    conn = Plug.Conn.fetch_query_params(conn)

    ms =
      case Integer.parse(Map.get(conn.query_params, "ms", "10")) do
        {v, _} -> v |> min(1000) |> max(0)
        :error -> 10
      end

    Process.sleep(ms)
    json(conn, %{ms: ms})
  end

  get "/media/read" do
    Bench.Media.read(conn)
  end

  get "/large-json" do
    items =
      for i <- 0..1999 do
        %{
          id: i,
          name: "user-#{i}",
          email: "user-#{i}@example.com",
          active: rem(i, 2) == 0,
          score: rem(i * 37, 1000)
        }
      end

    body = JSON.encode!(items)

    {body, conn} =
      if conn
         |> Plug.Conn.get_req_header("accept-encoding")
         |> Enum.join(",")
         |> String.downcase()
         |> String.contains?("gzip") do
        {:zlib.gzip(body), Plug.Conn.put_resp_header(conn, "content-encoding", "gzip")}
      else
        {body, conn}
      end

    conn
    |> Plug.Conn.put_resp_header("content-type", "application/json")
    |> Plug.Conn.put_resp_header("content-length", Integer.to_string(byte_size(body)))
    |> Plug.Conn.send_resp(200, body)
  end

  post "/media" do
    Bench.Media.upload(conn)
  end

  post "/upload" do
    Bench.Media.upload_multipart(conn)
  end

  post "/csv-import" do
    csv_import(conn)
  end

  get "/csv-export" do
    conn
    |> put_resp_header("content-type", "text/csv; charset=utf-8")
    |> send_resp(200, csv_export_body())
  end

  get "/stream" do
    Bench.Media.stream(conn)
  end

  get "/events" do
    Bench.Media.events(conn)
  end

  get "/ws" do
    Bench.Ws.upgrade(conn)
  end

  get "/ws-broadcast" do
    Bench.WsBroadcast.upgrade(conn)
  end

  post "/parse" do
    Bench.Compute.parse(conn)
  end

  post "/hash" do
    Bench.Compute.hash_body(conn)
  end

  get "/aggregate" do
    Bench.Compute.aggregate(conn)
  end

  get "/cache/stats" do
    Bench.Cache.stats(conn)
  end

  get "/cache/:code" do
    Bench.Cache.get_link(conn, code)
  end

  get "/qr" do
    png = Bench.Qr.png()

    conn
    |> put_resp_header("content-type", "image/png")
    |> put_resp_header("content-length", Integer.to_string(byte_size(png)))
    |> send_resp(200, png)
  end

  post "/password" do
    Bench.Kdf.password(conn)
  end

  post "/argon2" do
    Bench.Kdf.argon2(conn)
  end

  get "/pg-types" do
    Bench.Db.pg_types(conn)
  end

  get "/range" do
    Bench.Db.range_scan(conn)
  end

  match _ do
    json(conn, %{error: "not found"}, 404)
  end

  defp csv_import(conn) do
    upload =
      case conn.body_params do
        %{"file" => %Plug.Upload{} = up} -> up
        _ -> nil
      end

    with %Plug.Upload{path: path} <- upload,
         {:ok, content} <- File.read(path),
         {:ok, rows} <- parse_csv(content) do
      case insert_csv_rows(rows) do
        :ok -> json(conn, %{rows: length(rows), checksum: Enum.sum(Enum.map(rows, &elem(&1, 0)))})
        :error -> json(conn, %{error: "db error"}, 500)
      end
    else
      _ -> json(conn, %{error: "bad request"}, 400)
    end
  end

  # NimbleCSV.RFC4180: quoted fields, embedded commas/quotes/newlines, CRLF or LF.
  defp parse_csv(content) do
    case NimbleCSV.RFC4180.parse_string(content, skip_headers: false) do
      [["id", "name", "quote", "note"] | data] ->
        Enum.reduce_while(data, {:ok, []}, fn
          [id_str, name, quote, note], {:ok, acc} ->
            case Integer.parse(id_str) do
              {id, ""} -> {:cont, {:ok, [{id, name, quote, note} | acc]}}
              _ -> {:halt, :error}
            end

          _, _ ->
            {:halt, :error}
        end)
        |> case do
          {:ok, rows} -> {:ok, Enum.reverse(rows)}
          :error -> :error
        end

      _ ->
        :error
    end
  rescue
    _ -> :error
  end

  defp insert_csv_rows(rows) do
    result =
      Postgrex.transaction(Bench.PG, fn tx ->
        Enum.each(Enum.chunk_every(rows, 500), fn chunk ->
          placeholders =
            chunk
            |> Enum.with_index()
            |> Enum.map_join(",", fn {_, i} -> "($#{i * 4 + 1},$#{i * 4 + 2},$#{i * 4 + 3},$#{i * 4 + 4})" end)

          params = Enum.flat_map(chunk, fn {id, name, quote, note} -> [id, name, quote, note] end)

          case Postgrex.query(
                 tx,
                 "INSERT INTO csv_items(id,name,quote,note) VALUES " <>
                   placeholders <> " ON CONFLICT (id) DO NOTHING",
                 params
               ) do
            {:ok, _} -> :ok
            {:error, reason} -> DBConnection.rollback(tx, reason)
          end
        end)
      end)

    case result do
      {:ok, _} -> :ok
      {:error, _} -> :error
    end
  end

  defp csv_export_body do
    rows =
      Enum.map(1..10_000, fn i ->
        quote =
          cond do
            rem(i, 997) == 0 -> ~s(he said "hi, there")
            rem(i, 991) == 0 -> "line1\nline2"
            true -> "quote-#{i}"
          end

        note = if rem(i, 991) == 0, do: "multi,part", else: "note-#{i}"
        [Integer.to_string(i), ",", "user-#{i}", ",", enc_field(quote), ",", enc_field(note), "\r\n"]
      end)

    IO.iodata_to_binary(["id,name,quote,note\r\n", rows])
  end

  defp enc_field(field) do
    if :binary.match(field, [",", "\"", "\r", "\n"]) != :nomatch do
      "\"" <> String.replace(field, "\"", "\"\"") <> "\""
    else
      field
    end
  end

  # Manual escape (no Phoenix.HTML dep): & first to avoid double-escaping.
  defp escape_html(s) do
    s
    |> String.replace("&", "&amp;")
    |> String.replace("<", "&lt;")
    |> String.replace(">", "&gt;")
    |> String.replace("\"", "&quot;")
  end

  defp nested_node(6, acc), do: %{v: 6000 + acc}

  defp nested_node(d, acc) do
    %{v: d * 1000 + acc, c: for(i <- 0..3, do: nested_node(d + 1, acc * 4 + i))}
  end

  @impl true
  def handle_errors(conn, _assigns) do
    send_resp(conn, conn.status || 500, JSON.encode!(%{error: "server error"}))
  end
end
