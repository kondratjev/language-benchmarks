// Multipart upload, S3 media, and streamed file handlers.
use crate::http::{json_ok, json_status, ErrorResp};
use crate::AppState;
use axum::{
    body::{Body, Bytes},
    extract::{Multipart, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};
use futures_util::stream;
use serde::Serialize;
use tokio::io::AsyncReadExt;
use std::os::unix::fs::FileExt;
use std::sync::atomic::Ordering;
use std::sync::Arc;

pub(crate) const STREAM_CHUNK: usize = 64 * 1024;
pub(crate) const STREAM_PARTS: usize = 16;
pub(crate) const UPLOAD_SLOTS: usize = 64;

#[derive(Serialize)]
struct UploadResp {
    ok: bool,
    files: usize,
    bytes: usize,
}

#[derive(Serialize)]
struct MediaResp {
    ok: bool,
    bytes: usize,
}

pub(crate) fn env_or(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_string())
}

pub(crate) async fn upload(State(st): State<Arc<AppState>>, mut multipart: Multipart) -> Response {
    let bad = || json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    let slot = st.upload_counter.fetch_add(1, Ordering::Relaxed) as usize % UPLOAD_SLOTS;
    let mut files = 0usize;
    let mut total_bytes = 0usize;
    loop {
        let mut field = match multipart.next_field().await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(_) => return bad(),
        };
        if field.file_name().is_none() {
            let _ = field.bytes().await;
            continue;
        }
        let target = if files == 0 {
            &st.upload_files[slot].0
        } else {
            &st.upload_files[slot].1
        };
        let mut off = 0u64;
        let mut size = 0usize;
        loop {
            match field.chunk().await {
                Ok(Some(chunk)) => {
                    if files < 2 && target.write_at(&chunk, off).is_err() {
                        return bad();
                    }
                    off += chunk.len() as u64;
                    size += chunk.len();
                }
                Ok(None) => break,
                Err(_) => return bad(),
            }
        }
        total_bytes += size;
        files += 1;
    }
    if files == 0 {
        return bad();
    }
    json_ok(UploadResp {
        ok: true,
        files,
        bytes: total_bytes,
    })
}

pub(crate) async fn media(State(st): State<Arc<AppState>>, body: Bytes) -> Response {
    let s3_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "s3 error" },
        )
    };
    let key = format!(
        "media-{}-{}.bin",
        std::process::id(),
        st.media_counter.fetch_add(1, Ordering::Relaxed) + 1
    );
    if st.s3.put_object(&key, &body).await.is_err() {
        return s3_error();
    }
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let stmt = match client
        .prepare_cached("INSERT INTO media(object_key, bytes) VALUES ($1, $2)")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let bytes = body.len() as i32;
    match client.execute(&stmt, &[&key, &bytes]).await {
        Ok(_) => json_ok(MediaResp {
            ok: true,
            bytes: body.len(),
        }),
        Err(_) => db_error(),
    }
}

pub(crate) async fn media_read(State(st): State<Arc<AppState>>) -> Response {
    match st.s3.get_object("media-fixture.bin").await {
        Ok(obj) => {
            let data = obj.bytes().to_vec();
            ([(header::CONTENT_TYPE, "application/octet-stream")], data).into_response()
        }
        Err(_) => json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "s3 error" },
        ),
    }
}

pub(crate) async fn static_file() -> Response {
    let file = match tokio::fs::File::open("/tmp/static.bin").await {
        Ok(f) => f,
        Err(_) => {
            return json_status(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorResp {
                    error: "static unavailable",
                },
            )
        }
    };
    let len = file.metadata().await.map(|m| m.len()).unwrap_or(262144);
    let body_stream = stream::unfold(file, |mut f| async move {
        let mut buf = vec![0u8; 64 * 1024];
        match f.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                Some((Ok::<Bytes, std::io::Error>(Bytes::from(buf)), f))
            }
            Err(e) => Some((Err(e), f)),
        }
    });
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(header::CONTENT_LENGTH, len.to_string())
        .body(Body::from_stream(body_stream))
        .unwrap()
}

pub(crate) async fn stream_file(State(st): State<Arc<AppState>>) -> Response {
    let chunk = st.chunk.clone();
    let body_stream = stream::iter(
        (0..STREAM_PARTS).map(move |_| Ok::<Bytes, std::io::Error>(chunk.clone())),
    );
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(
            header::CONTENT_LENGTH,
            (STREAM_CHUNK * STREAM_PARTS).to_string(),
        )
        .body(Body::from_stream(body_stream))
        .unwrap()
}
