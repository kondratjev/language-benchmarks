defmodule Bench.Auth do
  import Plug.Conn
  alias Bench.Http

  @jwt_secret "realworld-secret-2026-32-bytes-key"

  def token(conn) do
    claims = %{
      "sub" => "bench",
      "exp" => 4_102_444_800,
      "iat" => System.system_time(:second)
    }

    signer = Joken.Signer.create("HS256", @jwt_secret)

    case Joken.encode_and_sign(claims, signer) do
      {:ok, token, _claims} -> Http.json(conn, %{token: token})
      _ -> Http.json(conn, %{error: "jwt error"}, 500)
    end
  end

  def verify(conn) do
    with ["Bearer " <> token] <- get_req_header(conn, "authorization"),
         signer = Joken.Signer.create("HS256", @jwt_secret),
         {:ok, claims} <- Joken.verify(token, signer),
         sub when is_binary(sub) and sub != "" <- claims["sub"],
         exp when is_number(exp) <- claims["exp"],
         true <- exp >= System.system_time(:second) do
      Http.json(conn, %{ok: true, sub: sub})
    else
      _ -> Http.json(conn, %{error: "unauthorized"}, 401)
    end
  end
end
