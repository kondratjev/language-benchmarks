defmodule Bench.Kdf do
  alias Bench.Http

  def password(conn) do
    case Http.read_json(conn) do
      {:ok, %{"password" => pw}, conn} when is_binary(pw) and pw != "" ->
        try do
          hash = Bcrypt.hash_pwd_salt(pw, log_rounds: 10)

          if Bcrypt.verify_pass(pw, hash) do
            Http.json(conn, %{ok: true})
          else
            Http.json(conn, %{error: "verify error"}, 500)
          end
        rescue
          _ -> Http.json(conn, %{error: "hash error"}, 500)
        end

      {:ok, _, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end

  def argon2(conn) do
    case Http.read_json(conn) do
      {:ok, %{"password" => pw}, conn} when is_binary(pw) and pw != "" ->
        try do
          opts = [t_cost: 2, m_cost: 14, parallelism: 1, hashlen: 32, argon2_type: 2]
          hash = Argon2.hash_pwd_salt(pw, opts)

          if is_binary(hash) and Argon2.verify_pass(pw, hash) do
            Http.json(conn, %{ok: true})
          else
            Http.json(conn, %{error: "verify error"}, 500)
          end
        rescue
          _ -> Http.json(conn, %{error: "hash error"}, 500)
        end

      {:ok, _, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)

      {:error, conn} ->
        Http.json(conn, %{error: "bad request"}, 400)
    end
  end
end
