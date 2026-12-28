// Shared JSON response helpers and response payloads.
use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;

#[derive(Serialize)]
pub(crate) struct OkResp {
    pub(crate) ok: bool,
}

#[derive(Serialize)]
pub(crate) struct ErrorResp {
    pub(crate) error: &'static str,
}

pub(crate) fn json_ok<T: Serialize>(value: T) -> Response {
    (StatusCode::OK, Json(value)).into_response()
}

pub(crate) fn json_status<T: Serialize>(status: StatusCode, value: T) -> Response {
    (status, Json(value)).into_response()
}
