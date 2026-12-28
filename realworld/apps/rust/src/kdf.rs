// Password hashing handlers (bcrypt and Argon2id).
use crate::http::{json_ok, json_status, ErrorResp, OkResp};
use argon2::password_hash::{PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};
use axum::{extract::Json, http::StatusCode, response::Response};
use serde::Deserialize;
use std::fs::File;
use std::io::Read;

#[derive(Deserialize)]
pub(crate) struct PasswordReq {
    password: String,
}

static ARGON2_SEM: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(8);

pub(crate) async fn password(payload: Result<Json<PasswordReq>, axum::extract::rejection::JsonRejection>) -> Response {
    let req = match payload {
        Ok(Json(req)) => req,
        Err(_) => {
            return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" })
        }
    };
    if req.password.is_empty() {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    }
    let pw = req.password;
    let result = tokio::task::spawn_blocking(move || {
        let hash = bcrypt::hash(&pw, 10)?;
        bcrypt::verify(&pw, &hash)
    })
    .await;
    match result {
        Ok(Ok(true)) => json_ok(OkResp { ok: true }),
        _ => json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "internal error" },
        ),
    }
}

pub(crate) async fn argon2_hash(
    payload: Result<Json<PasswordReq>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let req = match payload {
        Ok(Json(req)) => req,
        Err(_) => {
            return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" })
        }
    };
    if req.password.is_empty() {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    }
    let pw = req.password;
    let _permit = match ARGON2_SEM.acquire().await {
        Ok(p) => p,
        Err(_) => {
            return json_status(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorResp { error: "internal error" },
            )
        }
    };
    let result = tokio::task::spawn_blocking(
        move || -> Result<(), argon2::password_hash::Error> {
            let mut salt_bytes = [0u8; 16];
            let mut urandom = File::open("/dev/urandom")
                .map_err(|_| argon2::password_hash::Error::ParamNameInvalid)?;
            urandom
                .read_exact(&mut salt_bytes)
                .map_err(|_| argon2::password_hash::Error::ParamNameInvalid)?;
            let salt = SaltString::encode_b64(&salt_bytes)?;
            let params = Params::new(16 * 1024, 2, 1, Some(32))?;
            let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
            let hash = argon2.hash_password(pw.as_bytes(), &salt)?;
            argon2.verify_password(pw.as_bytes(), &hash)?;
            Ok(())
        },
    )
    .await;
    match result {
        Ok(Ok(())) => json_ok(OkResp { ok: true }),
        _ => json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "internal error" },
        ),
    }
}
