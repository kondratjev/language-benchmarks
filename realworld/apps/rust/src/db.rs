// Link and transaction database handlers.
use crate::http::{json_ok, json_status, ErrorResp, OkResp};
use crate::AppState;
use axum::{
    extract::{Json, Multipart, Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use std::sync::atomic::Ordering;
use std::sync::Arc;

#[derive(Serialize)]
pub(crate) struct LinkResp {
    pub(crate) code: String,
    pub(crate) url: String,
}

#[derive(Deserialize)]
pub(crate) struct LinkReq {
    url: String,
}

#[derive(Deserialize)]
pub(crate) struct BatchReq {
    count: usize,
}

#[derive(Serialize)]
struct BatchResp {
    ok: bool,
    rows: usize,
}

#[derive(Serialize)]
struct TopRow {
    id: i64,
    code: String,
    url: String,
    clicks: i32,
    updated_at: i64,
}

#[derive(Deserialize)]
pub(crate) struct TransferReq {
    from: i32,
    to: i32,
    amount: i64,
}

#[derive(Serialize)]
struct QueriesResp {
    count: usize,
    sum: i64,
}

#[derive(Deserialize)]
pub(crate) struct QueriesParams {
    count: Option<usize>,
}

#[derive(Serialize)]
struct PgTypesRow {
    i2: i16,
    i4: i32,
    i8: i64,
    num: Box<serde_json::value::RawValue>,
    f4: f32,
    f8: f64,
    b: bool,
    txt: String,
    vc: String,
    bp: String,
    uu: String,
    d: String,
    ts: String,
    tstz: String,
    js: serde_json::Value,
    ia: Vec<i32>,
    ta: Vec<String>,
    by: String,
}

pub(crate) async fn pg_types(State(st): State<Arc<AppState>>) -> Response {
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
        .prepare_cached(
            "SELECT i::smallint, i::integer, (1234567890123)::bigint + i, \
             ((12345.670)::numeric(14,3))::text, 1.5::real, -0.125::double precision, true, \
             'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8), \
             'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid, \
             date '2024-02-29', timestamp '2024-02-29 12:34:56.789', \
             timestamptz '2024-02-29 12:34:56.789+00', \
             '{\"k\":1,\"arr\":[1,2],\"s\":\"é\"}'::jsonb, \
             ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d\"e']::text[], \
             '\\xdeadbeef'::bytea FROM generate_series(1, $1) AS i",
        )
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let rows = match client.query(&stmt, &[&50i32]).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let mut out: Vec<PgTypesRow> = Vec::with_capacity(rows.len());
    for row in &rows {
        // postgres-types 0.2 has no numeric FromSql; ::text keeps PG's exact scale.
        let num: String = row.get(3);
        let num_raw = match serde_json::value::RawValue::from_string(num) {
            Ok(v) => v,
            Err(_) => return db_error(),
        };
        let d: chrono::NaiveDate = row.get(11);
        let ts: chrono::NaiveDateTime = row.get(12);
        let tstz: chrono::DateTime<chrono::Utc> = row.get(13);
        let by: Vec<u8> = row.get(17);
        let mut by_str = String::with_capacity(2 + by.len() * 2);
        by_str.push_str("\\x");
        for byte in &by {
            by_str.push_str(&format!("{byte:02x}"));
        }
        out.push(PgTypesRow {
            i2: row.get(0),
            i4: row.get(1),
            i8: row.get(2),
            num: num_raw,
            f4: row.get(4),
            f8: row.get(5),
            b: row.get(6),
            txt: row.get(7),
            vc: row.get(8),
            bp: row.get(9),
            uu: row.get::<_, uuid::Uuid>(10).to_string(),
            d: d.format("%Y-%m-%d").to_string(),
            ts: ts.format("%Y-%m-%dT%H:%M:%S%.3f").to_string(),
            tstz: tstz
                .with_timezone(&chrono::Utc)
                .format("%Y-%m-%dT%H:%M:%S%.3fZ")
                .to_string(),
            js: row.get(14),
            ia: row.get(15),
            ta: row.get(16),
            by: by_str,
        });
    }
    // Go frame appends a newline; keep byte-identical body.
    match serde_json::to_string(&out) {
        Ok(mut body) => {
            body.push('\n');
            (
                StatusCode::OK,
                [(axum::http::header::CONTENT_TYPE, "application/json")],
                body,
            )
                .into_response()
        }
        Err(_) => db_error(),
    }
}

#[derive(Deserialize)]
pub(crate) struct RangeParams {
    start: Option<String>,
    len: Option<String>,
}

#[derive(Serialize)]
struct RangeRow {
    id: i64,
    code: String,
    url: String,
}

pub(crate) async fn range_scan(
    State(st): State<Arc<AppState>>,
    Query(params): Query<RangeParams>,
) -> Response {
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let start: i64 = params
        .start
        .as_deref()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1)
        .max(1);
    let len: i64 = params
        .len
        .as_deref()
        .and_then(|v| v.parse().ok())
        .unwrap_or(20)
        .clamp(1, 100);
    let client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let stmt = match client
        .prepare_cached("SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let rows = match client.query(&stmt, &[&start, &len]).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let out: Vec<RangeRow> = rows
        .iter()
        .map(|r| RangeRow {
            id: r.get(0),
            code: r.get(1),
            url: r.get(2),
        })
        .collect();
    match serde_json::to_string(&out) {
        Ok(mut body) => {
            body.push('\n');
            (
                StatusCode::OK,
                [(axum::http::header::CONTENT_TYPE, "application/json")],
                body,
            )
                .into_response()
        }
        Err(_) => db_error(),
    }
}

#[derive(Serialize)]
struct CsvImportResp {
    rows: usize,
    checksum: i64,
}

fn escape_html(s: &str, out: &mut String) {
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            _ => out.push(c),
        }
    }
}

pub(crate) async fn fortunes(State(st): State<Arc<AppState>>) -> Response {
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
        .prepare_cached("SELECT id, message FROM fortunes")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let rows = match client.query(&stmt, &[]).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let mut fortunes: Vec<(i32, String)> =
        rows.iter().map(|r| (r.get(0), r.get(1))).collect();
    fortunes.push((
        0,
        "Additional fortune added at request time.".to_string(),
    ));
    fortunes.sort_by(|a, b| a.1.cmp(&b.1));
    let mut body = String::with_capacity(1024);
    body.push_str("<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>");
    for (id, message) in &fortunes {
        body.push_str(&format!("<tr><td>{id}</td><td>"));
        escape_html(message, &mut body);
        body.push_str("</td></tr>");
    }
    body.push_str("</table></body></html>");
    (
        StatusCode::OK,
        [(axum::http::header::CONTENT_TYPE, "text/html; charset=utf-8")],
        body,
    )
        .into_response()
}

pub(crate) async fn get_link(State(st): State<Arc<AppState>>, Path(code): Path<String>) -> Response {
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
        .prepare_cached("SELECT code, url FROM links WHERE code = $1")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    match client.query_opt(&stmt, &[&code]).await {
        Ok(Some(row)) => {
            let code: String = row.get(0);
            let url: String = row.get(1);
            json_ok(LinkResp { code, url })
        }
        Ok(None) => json_status(StatusCode::NOT_FOUND, ErrorResp { error: "not found" }),
        Err(_) => db_error(),
    }
}

pub(crate) async fn top_links(State(st): State<Arc<AppState>>) -> Response {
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
        .prepare_cached(
            "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100",
        )
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    match client.query(&stmt, &[]).await {
        Ok(rows) => {
            let items: Vec<TopRow> = rows
                .iter()
                .map(|r| TopRow {
                    id: r.get(0),
                    code: r.get(1),
                    url: r.get(2),
                    clicks: r.get(3),
                    updated_at: r.get(4),
                })
                .collect();
            json_ok(items)
        }
        Err(_) => db_error(),
    }
}

pub(crate) async fn batch_write(
    State(st): State<Arc<AppState>>,
    Json(req): Json<BatchReq>,
) -> Response {
    if req.count < 1 || req.count > 100 {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    }
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let ns: Vec<i32> = (0..req.count).map(|i| i as i32).collect();
    let payloads: Vec<String> = (0..req.count)
        .map(|i| format!("batch-{}-{}", i, "x".repeat(32)))
        .collect();
    let mut values = Vec::with_capacity(req.count);
    let mut params: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> =
        Vec::with_capacity(req.count * 2);
    for i in 0..req.count {
        values.push(format!("(${},${})", 2 * i + 1, 2 * i + 2));
        params.push(&ns[i]);
        params.push(&payloads[i]);
    }
    let sql = format!(
        "INSERT INTO batch_items(n, payload) VALUES {}",
        values.join(",")
    );
    let client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    match client.execute(&sql, &params).await {
        Ok(_) => json_ok(BatchResp {
            ok: true,
            rows: req.count,
        }),
        Err(_) => db_error(),
    }
}

pub(crate) async fn create_link(State(st): State<Arc<AppState>>, Json(req): Json<LinkReq>) -> Response {
    if req.url.is_empty() {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    }
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let code = format!(
        "gen-{}",
        st.link_counter.fetch_add(1, Ordering::Relaxed) + 1
    );
    let client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let stmt = match client
        .prepare_cached("INSERT INTO links(code, url) VALUES ($1, $2)")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    match client.execute(&stmt, &[&code, &req.url]).await {
        Ok(_) => json_ok(OkResp { ok: true }),
        Err(_) => db_error(),
    }
}

pub(crate) async fn queries(State(st): State<Arc<AppState>>, Query(params): Query<QueriesParams>) -> Response {
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let count = params.count.unwrap_or(20).clamp(1, 100);
    let client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let stmt = match client
        .prepare_cached("SELECT url FROM links WHERE code = $1")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let codes: Vec<String> = (1..=count).map(|i| format!("code-{:04}", i)).collect();
    let params: Vec<[&(dyn tokio_postgres::types::ToSql + Sync); 1]> = codes
        .iter()
        .map(|c| [c as &(dyn tokio_postgres::types::ToSql + Sync)])
        .collect();
    let futs: Vec<_> = params
        .iter()
        .map(|p| client.query_one(&stmt, &p[..]))
        .collect();
    let rows = match futures_util::future::try_join_all(futs).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let mut sum: i64 = 0;
    for row in rows {
        let url: &str = row.get(0);
        sum += url.len() as i64;
    }
    json_ok(QueriesResp { count, sum })
}

pub(crate) async fn transfer(State(st): State<Arc<AppState>>, Json(req): Json<TransferReq>) -> Response {
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    if req.from < 1 || req.from > 10 || req.to < 1 || req.to > 10 || req.from == req.to || req.amount <= 0 {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    }
    let mut client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let stmt_lock = match client
        .prepare_cached("SELECT balance FROM accounts WHERE id = $1 FOR UPDATE")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let stmt_sub = match client
        .prepare_cached("UPDATE accounts SET balance = balance - $1 WHERE id = $2")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let stmt_add = match client
        .prepare_cached("UPDATE accounts SET balance = balance + $1 WHERE id = $2")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let tx = match client.transaction().await {
        Ok(t) => t,
        Err(_) => return db_error(),
    };
    let a = req.from.min(req.to);
    let b = req.from.max(req.to);
    let ra = match tx.query_one(&stmt_lock, &[&a]).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let rb = match tx.query_one(&stmt_lock, &[&b]).await {
        Ok(r) => r,
        Err(_) => return db_error(),
    };
    let bal_from: i64 = if req.from == a { ra.get(0) } else { rb.get(0) };
    if bal_from < req.amount {
        return json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "insufficient" });
    }
    if tx.execute(&stmt_sub, &[&req.amount, &req.from]).await.is_err() {
        return db_error();
    }
    if tx.execute(&stmt_add, &[&req.amount, &req.to]).await.is_err() {
        return db_error();
    }
    if tx.commit().await.is_err() {
        return db_error();
    }
    json_ok(OkResp { ok: true })
}

pub(crate) async fn csv_import(State(st): State<Arc<AppState>>, mut multipart: Multipart) -> Response {
    let bad = || json_status(StatusCode::BAD_REQUEST, ErrorResp { error: "bad request" });
    let db_error = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "db error" },
        )
    };
    let mut data: Option<axum::body::Bytes> = None;
    loop {
        let field = match multipart.next_field().await {
            Ok(Some(f)) => f,
            Ok(None) => break,
            Err(_) => return bad(),
        };
        if field.name() == Some("file") {
            match field.bytes().await {
                Ok(b) => data = Some(b),
                Err(_) => return bad(),
            }
        } else {
            let _ = field.bytes().await;
        }
    }
    let Some(data) = data else { return bad() };
    // Parse with csv crate: RFC4180 quoting, CRLF or LF.
    let mut reader = csv::ReaderBuilder::new()
        .has_headers(true)
        .flexible(false)
        .from_reader(data.as_ref());
    let headers_ok = match reader.headers() {
        Ok(h) => h.len() == 4 && &h[0] == "id" && &h[1] == "name" && &h[2] == "quote" && &h[3] == "note",
        Err(_) => false,
    };
    if !headers_ok {
        return bad();
    }
    let mut rows: Vec<(i32, String, String, String)> = Vec::new();
    let mut checksum: i64 = 0;
    for rec in reader.records() {
        let rec = match rec {
            Ok(r) => r,
            Err(_) => return bad(),
        };
        if rec.len() != 4 {
            return bad();
        }
        let id64: i64 = match rec[0].parse() {
            Ok(v) => v,
            Err(_) => return bad(),
        };
        checksum += id64;
        let id = match i32::try_from(id64) {
            Ok(v) => v,
            Err(_) => return bad(),
        };
        rows.push((id, rec[1].to_string(), rec[2].to_string(), rec[3].to_string()));
    }
    let count = rows.len();
    let mut client = match st.db.get().await {
        Ok(c) => c,
        Err(_) => return db_error(),
    };
    let tx = match client.transaction().await {
        Ok(t) => t,
        Err(_) => return db_error(),
    };
    // Set-based batched inserts (500 rows/statement), idempotent on conflict.
    for chunk in rows.chunks(500) {
        let mut values = Vec::with_capacity(chunk.len());
        let mut params: Vec<&(dyn tokio_postgres::types::ToSql + Sync)> =
            Vec::with_capacity(chunk.len() * 4);
        for (i, (id, name, quote, note)) in chunk.iter().enumerate() {
            values.push(format!("(${},${},${},${})", 4 * i + 1, 4 * i + 2, 4 * i + 3, 4 * i + 4));
            params.push(id);
            params.push(name);
            params.push(quote);
            params.push(note);
        }
        let sql = format!(
            "INSERT INTO csv_items(id,name,quote,note) VALUES {} ON CONFLICT (id) DO NOTHING",
            values.join(",")
        );
        if tx.execute(&sql, &params).await.is_err() {
            return db_error();
        }
    }
    if tx.commit().await.is_err() {
        return db_error();
    }
    json_ok(CsvImportResp { rows: count, checksum })
}
