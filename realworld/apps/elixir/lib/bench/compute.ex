defmodule Bench.Compute do
  alias Bench.Http

  def large_json(conn) do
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

    Http.json(conn, items)
  end

  def parse(conn) do
    case Http.read_all(conn, []) do
      {:ok, body, conn} ->
        try do
          items = JSON.decode!(body)

          if is_list(items) do
            sum = Enum.reduce(items, 0, fn %{"value" => v}, acc -> acc + v end)
            Http.json(conn, %{count: length(items), sum: sum})
          else
            Http.json(conn, %{error: "bad request"}, 400)
          end
        rescue
          _ -> Http.json(conn, %{error: "bad request"}, 400)
        end

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def hash_body(conn) do
    case Http.read_all(conn, []) do
      {:ok, body, conn} ->
        hex = :crypto.hash(:sha256, body) |> Base.encode16(case: :lower)

        conn
        |> Plug.Conn.put_resp_header("content-type", "application/json")
        |> Plug.Conn.send_resp(200, ~s({"sha256":"#{hex}","bytes":#{byte_size(body)}}))

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def aggregate(conn) do
    tasks = for name <- ["a", "b", "c"], do: Task.async(fn -> fetch_slow(name) end)
    results = Task.await_many(tasks, 6000)

    if Enum.all?(results, fn r -> match?({:ok, v} when is_integer(v), r) end) do
      sum = Enum.reduce(results, 0, fn {:ok, v}, acc -> acc + v end)
      Http.json(conn, %{ok: true, sum: sum})
    else
      Http.json(conn, %{error: "upstream error"}, 502)
    end
  end

  defp fetch_slow(name) do
    case Req.get("http://bench-slow:9000/#{name}", retry: false, receive_timeout: 5000, finch: Bench.Finch) do
      {:ok, %{status: 200, body: %{"value" => v}}} when is_integer(v) -> {:ok, v}
      _ -> {:error, :request}
    end
  rescue
    _ -> {:error, :request}
  catch
    _, _ -> {:error, :request}
  end
end
