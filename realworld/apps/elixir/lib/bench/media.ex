defmodule Bench.Media do
  import Bitwise
  import Plug.Conn
  alias Bench.Http

  @chunk_pattern for(i <- 0..255, into: <<>>, do: <<band(i * 31 + 7, 0xFF)>>)
  @stream_chunk :binary.copy(@chunk_pattern, 256)

  def read(conn) do
    case s3_get("media-fixture.bin") do
      {:ok, body} ->
        conn
        |> put_resp_header("content-type", "application/octet-stream")
        |> send_resp(200, body)

      :error ->
        Http.json(conn, %{error: "s3 error"}, 500)
    end
  end

  def upload(conn) do
    case Http.read_all(conn, []) do
      {:ok, body, conn} ->
        n = :ets.update_counter(:bench_stats, :media_counter, 1)
        key = "media-#{System.pid()}-#{n}.bin"
        bytes = byte_size(body)

        if s3_put(key, body) == 200 do
          case Postgrex.query(
                 Bench.PG,
                 "INSERT INTO media(object_key, bytes) VALUES ($1, $2)",
                 [key, bytes]
               ) do
            {:ok, _} -> Http.json(conn, %{ok: true, bytes: bytes})
            _ -> Http.json(conn, %{error: "db error"}, 500)
          end
        else
          Http.json(conn, %{error: "s3 error"}, 500)
        end

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def upload_multipart(conn) do
    uploads =
      conn.body_params
      |> Map.values()
      |> Enum.filter(&match?(%Plug.Upload{}, &1))

    if uploads == [] do
      Http.json(conn, %{error: "bad request"}, 400)
    else
      bytes =
        Enum.reduce(uploads, 0, fn %Plug.Upload{path: path}, acc ->
          case File.stat(path) do
            {:ok, %{size: size}} -> acc + size
            _ -> acc
          end
        end)

      Http.json(conn, %{ok: true, files: length(uploads), bytes: bytes})
    end
  end

  def stream(conn) do
    conn =
      conn
      |> put_resp_header("content-type", "application/octet-stream")
      |> put_resp_header("content-length", Integer.to_string(byte_size(@stream_chunk) * 16))
      |> send_chunked(200)

    Enum.reduce(1..16, conn, fn _, c ->
      {:ok, c} = chunk(c, @stream_chunk)
      c
    end)
  end

  def events(conn) do
    conn =
      conn
      |> put_resp_header("content-type", "text/event-stream")
      |> put_resp_header("cache-control", "no-cache")
      |> send_chunked(200)

    events_loop(conn, 0)
  end

  defp events_loop(conn, tick) do
    case chunk(conn, "data: {\"tick\":#{tick}}\n\n") do
      {:ok, conn} ->
        Process.sleep(250)
        events_loop(conn, tick + 1)

      {:error, _} ->
        conn
    end
  end

  defp s3_get(key) do
    endpoint = System.get_env("S3_ENDPOINT") || "http://bench-s3:9000"
    bucket = System.get_env("S3_BUCKET") || "bench"
    access = System.get_env("S3_ACCESS_KEY") || "minioadmin"
    secret = System.get_env("S3_SECRET_KEY") || "minioadmin"
    region = System.get_env("S3_REGION") || "us-east-1"
    uri = URI.parse(endpoint)

    config = [
      access_key_id: access,
      secret_access_key: secret,
      region: region,
      host: uri.host,
      port: uri.port || 80,
      scheme: "#{uri.scheme}://"
    ]

    case ExAws.S3.get_object(bucket, key) |> ExAws.request(config) do
      {:ok, %{status_code: code, body: body}} when code in 200..299 -> {:ok, body}
      _ -> :error
    end
  end

  defp s3_put(key, body) do
    endpoint = System.get_env("S3_ENDPOINT") || "http://bench-s3:9000"
    bucket = System.get_env("S3_BUCKET") || "bench"
    access = System.get_env("S3_ACCESS_KEY") || "minioadmin"
    secret = System.get_env("S3_SECRET_KEY") || "minioadmin"
    region = System.get_env("S3_REGION") || "us-east-1"
    uri = URI.parse(endpoint)

    config = [
      access_key_id: access,
      secret_access_key: secret,
      region: region,
      host: uri.host,
      port: uri.port || 80,
      scheme: "#{uri.scheme}://"
    ]

    case ExAws.S3.put_object(bucket, key, body) |> ExAws.request(config) do
      {:ok, %{status_code: code}} when code in 200..299 -> 200
      _ -> 0
    end
  end
end
