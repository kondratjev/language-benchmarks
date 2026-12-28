defmodule Bench.Http do
  import Plug.Conn

  def json(conn, data, status \\ 200) do
    conn
    |> put_resp_header("content-type", "application/json")
    |> send_resp(status, JSON.encode!(data))
  end

  def read_json(conn) do
    case read_all(conn, []) do
      {:ok, body, conn} ->
        try do
          {:ok, JSON.decode!(body), conn}
        rescue
          _ -> {:error, conn}
        end

      {:error, conn} ->
        {:error, conn}
    end
  end

  def read_all(conn, acc) do
    case Plug.Conn.read_body(conn, length: 16_000_000, read_length: 64_000) do
      {:ok, body, conn} -> {:ok, IO.iodata_to_binary([acc, body]), conn}
      {:more, body, conn} -> read_all(conn, [acc, body])
      {:error, _} -> {:error, conn}
    end
  end
end
