require "json"
require "jwt"

# GET /auth/token and GET /auth (mirrors Go auth.go).
module AuthHandlers
  JWT_SECRET = "realworld-secret-2026-32-bytes-key"

  def handle_auth_token
    # Mirror Go jwt.RegisteredClaims{Subject, ExpiresAt, IssuedAt}.
    payload = { "sub" => "bench", "exp" => 4102444800, "iat" => Time.now.to_i }
    begin
      token = JWT.encode(payload, JWT_SECRET, "HS256")
    rescue StandardError
      return error_json(500, "jwt error") # Go writeRaw: no trailing newline
    end
    json_body({ "token" => token })
  end

  def handle_auth_verify
    auth = request.env["HTTP_AUTHORIZATION"] || ""
    token = auth.start_with?("Bearer ") ? auth[7..] : nil
    return error_json(401, "unauthorized") if token.nil? || token.empty?

    begin
      decoded = JWT.decode(token, JWT_SECRET, true, { algorithm: "HS256" })
    rescue StandardError
      return error_json(401, "unauthorized")
    end

    payload = decoded[0]
    sub = payload["sub"]
    # Mirror Go WithExpirationRequired() + claims.Subject != "".
    return error_json(401, "unauthorized") if sub.nil? || sub.to_s.empty? || payload["exp"].nil?

    json_body({ "ok" => true, "sub" => sub })
  end
end
