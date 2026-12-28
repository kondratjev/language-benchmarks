// JSON compute and upstream aggregation handlers.
use crate::http::{json_ok, json_status, ErrorResp};
use crate::AppState;
use axum::{
    extract::ws::{Message, WebSocketUpgrade},
    extract::{Json, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{
        sse::{Event, Sse},
        IntoResponse, Response,
    },
};
use futures_util::stream;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::convert::Infallible;
use std::sync::Arc;
use std::time::Duration;

#[derive(Serialize)]
struct BigItem {
    id: usize,
    name: String,
    email: String,
    active: bool,
    score: usize,
}

#[derive(Serialize)]
struct ParseResp {
    count: usize,
    sum: i64,
}

#[derive(Serialize)]
struct AggResp {
    ok: bool,
    sum: i64,
}

#[derive(Deserialize)]
pub(crate) struct ParseItem {
    value: i64,
}

#[derive(Deserialize)]
struct SlowResp {
    value: i64,
}

pub(crate) async fn large_json(headers: HeaderMap) -> Response {
    let items: Vec<BigItem> = (0..2000)
        .map(|i| BigItem {
            id: i,
            name: format!("user-{i}"),
            email: format!("user-{i}@example.com"),
            active: i % 2 == 0,
            score: (i * 37) % 1000,
        })
        .collect();
    let accepts_gzip = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.to_ascii_lowercase().contains("gzip"));
    if !accepts_gzip {
        return Json(items).into_response();
    }
    // Reuse the plain Json response body so the gzipped payload is byte-identical.
    let (_parts, body) = Json(items).into_response().into_parts();
    let plain = axum::body::to_bytes(body, usize::MAX)
        .await
        .expect("large_json body is in-memory");
    use std::io::Write as _;
    let mut encoder = flate2::write::GzEncoder::new(
        Vec::with_capacity(plain.len() / 4),
        flate2::Compression::default(),
    );
    encoder.write_all(&plain).expect("gzip write");
    let compressed = encoder.finish().expect("gzip finish");
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json"),
            (header::CONTENT_ENCODING, "gzip"),
        ],
        axum::body::Bytes::from(compressed),
    )
        .into_response()
}

#[derive(Serialize)]
struct NestedNode {
    v: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    c: Option<Vec<NestedNode>>,
}

fn build_nested(depth: i64, acc: i64) -> NestedNode {
    let v = depth * 1000 + acc;
    if depth >= 6 {
        NestedNode { v, c: None }
    } else {
        NestedNode {
            v,
            c: Some(
                (0..4)
                    .map(|i| build_nested(depth + 1, acc * 4 + i))
                    .collect(),
            ),
        }
    }
}

pub(crate) async fn nested() -> Response {
    Json(build_nested(0, 0)).into_response()
}

#[derive(Deserialize)]
pub(crate) struct DelayQuery {
    ms: Option<i64>,
}

#[derive(Serialize)]
struct DelayResp {
    ms: i64,
}

pub(crate) async fn delay(Query(q): Query<DelayQuery>) -> Response {
    let ms = q.ms.unwrap_or(10).clamp(0, 1000);
    tokio::time::sleep(Duration::from_millis(ms as u64)).await;
    json_ok(DelayResp { ms })
}

pub(crate) async fn parse(body: axum::body::Bytes) -> Response {
    // sonic-rs (SIMD) instead of serde_json via axum's Json extractor:
    // same serde data model, avoids the extractor's extra buffering.
    let items: Vec<ParseItem> = match sonic_rs::from_slice(&body) {
        Ok(v) => v,
        Err(_) => {
            return json_status(
                StatusCode::BAD_REQUEST,
                ErrorResp {
                    error: "bad request",
                },
            )
        }
    };
    let mut sum = 0i64;
    for item in &items {
        sum += item.value;
    }
    json_ok(ParseResp {
        count: items.len(),
        sum,
    })
}

pub(crate) async fn hash(body: axum::body::Bytes) -> Response {
    use std::fmt::Write as _;
    let digest = Sha256::digest(&body);
    let mut hex = String::with_capacity(64);
    for b in digest.iter() {
        let _ = write!(hex, "{b:02x}");
    }
    // Manual format! guarantees compact body with keys in sha256,bytes order.
    let json = format!("{{\"sha256\":\"{hex}\",\"bytes\":{}}}", body.len());
    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, "application/json")],
        json,
    )
        .into_response()
}

pub(crate) async fn aggregate(State(st): State<Arc<AppState>>) -> Response {
    let base =
        std::env::var("SLOW_BASE").unwrap_or_else(|_| "http://bench-slow:9000".to_string());
    let (ra, rb, rc) = tokio::join!(
        st.client.get(format!("{}/a", base)).send(),
        st.client.get(format!("{}/b", base)).send(),
        st.client.get(format!("{}/c", base)).send()
    );
    let mut sum = 0i64;
    for res in [ra, rb, rc] {
        match res {
            Ok(resp) => match resp.json::<SlowResp>().await {
                Ok(v) => sum += v.value,
                Err(_) => {
                    return json_status(
                        StatusCode::BAD_GATEWAY,
                        ErrorResp {
                            error: "upstream error",
                        },
                    )
                }
            },
            Err(_) => {
                return json_status(
                    StatusCode::BAD_GATEWAY,
                    ErrorResp {
                        error: "upstream error",
                    },
                )
            }
        }
    }
    json_ok(AggResp { ok: true, sum })
}

pub(crate) async fn events() -> Response {
    // Tick 0 immediately, then every 250ms; dropping the body on disconnect
    // drops this unfold future (and its sleep), stopping cleanly.
    let stream = stream::unfold(0u64, |tick| async move {
        if tick > 0 {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
        let event = Event::default().data(format!("{{\"tick\":{tick}}}"));
        Some((Ok::<_, Infallible>(event), tick + 1))
    });
    let mut resp = Sse::new(stream).into_response();
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    resp
}

fn push_csv_field(out: &mut String, field: &str) {
    if field.bytes().any(|b| b == b',' || b == b'"' || b == b'\r' || b == b'\n') {
        out.push('"');
        for c in field.chars() {
            if c == '"' {
                out.push_str("\"\"");
            } else {
                out.push(c);
            }
        }
        out.push('"');
    } else {
        out.push_str(field);
    }
}

pub(crate) async fn csv_export() -> Response {
    let mut out = String::with_capacity(365_789);
    out.push_str("id,name,quote,note\r\n");
    for i in 1..=10_000i64 {
        let name = format!("user-{i}");
        let quote_owned: String = if i % 997 == 0 {
            "he said \"hi, there\"".to_string()
        } else if i % 991 == 0 {
            "line1\nline2".to_string()
        } else {
            format!("quote-{i}")
        };
        let note_owned: String = if i % 991 == 0 {
            "multi,part".to_string()
        } else {
            format!("note-{i}")
        };
        out.push_str(&i.to_string());
        out.push(',');
        push_csv_field(&mut out, &name);
        out.push(',');
        push_csv_field(&mut out, &quote_owned);
        out.push(',');
        push_csv_field(&mut out, &note_owned);
        out.push_str("\r\n");
    }
    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, "text/csv; charset=utf-8")],
        axum::body::Bytes::from(out),
    )
        .into_response()
}

static BCAST_TX: std::sync::OnceLock<tokio::sync::broadcast::Sender<String>> =
    std::sync::OnceLock::new();

fn bcast_tx() -> &'static tokio::sync::broadcast::Sender<String> {
    BCAST_TX.get_or_init(|| tokio::sync::broadcast::channel(1024).0)
}

pub(crate) async fn ws_broadcast(upgrade: WebSocketUpgrade) -> Response {
    // Subscribe before upgrade so no message sent right after the handshake
    // completes can race past this connection.
    let mut rx = bcast_tx().subscribe();
    upgrade
        .on_upgrade(move |socket| async move {
            use futures_util::{SinkExt, StreamExt};
            let (mut send, mut recv) = socket.split();
            loop {
                tokio::select! {
                    msg = recv.next() => {
                        match msg {
                            Some(Ok(Message::Text(text))) => {
                                let _ = bcast_tx().send(text.to_string());
                            }
                            Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                            Some(Ok(_)) => {}
                        }
                    }
                    msg = rx.recv() => {
                        match msg {
                            Ok(text) => {
                                if send.send(Message::Text(text.into())).await.is_err() {
                                    break;
                                }
                            }
                            Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
                        }
                    }
                }
            }
        })
        .into_response()
}

pub(crate) async fn ws(upgrade: WebSocketUpgrade) -> Response {
    // Tick 0 immediately, then every 250ms; a failed send means the client
    // disconnected. Ping/pong is handled by the ws layer.
    upgrade
        .on_upgrade(|mut socket| async move {
            let mut tick = 0u64;
            loop {
                let msg = format!("{{\"tick\":{tick}}}");
                if socket.send(Message::Text(msg.into())).await.is_err() {
                    break;
                }
                tick += 1;
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
        })
        .into_response()
}
