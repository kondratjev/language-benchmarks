// JWT issue/verify handlers.
use crate::http::{json_ok, json_status, ErrorResp};
use axum::{
    http::{header, HeaderMap, StatusCode},
    response::Response,
};
use serde::{Deserialize, Serialize};

const JWT_SECRET: &str = "realworld-secret-2026-32-bytes-key";

#[derive(Deserialize)]
struct JwtClaims {
    sub: String,
    #[allow(dead_code)]
    exp: usize,
}

#[derive(Serialize)]
struct JwtOut {
    sub: String,
    exp: usize,
    iat: usize,
}

#[derive(Serialize)]
struct TokenResp {
    token: String,
}

#[derive(Serialize)]
struct AuthResp {
    ok: bool,
    sub: String,
}

fn verify_jwt(token: &str) -> Option<String> {
    let mut validation = jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::HS256);
    validation.leeway = 0;
    let data = jsonwebtoken::decode::<JwtClaims>(
        token,
        &jsonwebtoken::DecodingKey::from_secret(JWT_SECRET.as_bytes()),
        &validation,
    )
    .ok()?;
    if data.claims.sub.is_empty() {
        return None;
    }
    Some(data.claims.sub)
}

pub(crate) async fn auth_token() -> Response {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as usize)
        .unwrap_or(0);
    let claims = JwtOut {
        sub: "bench".to_string(),
        exp: 4102444800,
        iat: now,
    };
    match jsonwebtoken::encode(
        &jsonwebtoken::Header::new(jsonwebtoken::Algorithm::HS256),
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(JWT_SECRET.as_bytes()),
    ) {
        Ok(token) => json_ok(TokenResp { token }),
        Err(_) => json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "jwt error" },
        ),
    }
}

pub(crate) async fn auth(headers: HeaderMap) -> Response {
    let auth_header = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let sub = auth_header.strip_prefix("Bearer ").and_then(verify_jwt);
    match sub {
        Some(sub) => json_ok(AuthResp { ok: true, sub }),
        None => json_status(StatusCode::UNAUTHORIZED, ErrorResp { error: "unauthorized" }),
    }
}
