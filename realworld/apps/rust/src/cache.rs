// Read-through Redis link cache handlers.
use crate::db::LinkResp;
use crate::http::{json_ok, json_status, ErrorResp};
use crate::AppState;
use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::Response,
};
use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::Arc;

#[derive(Serialize)]
struct StatsResp {
    db_queries: u64,
}

pub(crate) async fn cache_get(State(st): State<Arc<AppState>>, Path(code): Path<String>) -> Response {
    let cache_err = || {
        json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp {
                error: "cache error",
            },
        )
    };
    let key = format!("cache:link:{}", code);
    let mut conn = st.redis.clone();
    match redis::cmd("GET")
        .arg(&key)
        .query_async::<Option<String>>(&mut conn)
        .await
    {
        Ok(Some(url)) => return json_ok(LinkResp { code, url }),
        Ok(None) => {}
        Err(_) => return cache_err(),
    }
    let lock = {
        let mut map = st.cache_locks.lock().unwrap();
        map.entry(key.clone())
            .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(())))
            .clone()
    };
    let _guard = lock.lock().await;
    let mut conn = st.redis.clone();
    match redis::cmd("GET")
        .arg(&key)
        .query_async::<Option<String>>(&mut conn)
        .await
    {
        Ok(Some(url)) => return json_ok(LinkResp { code, url }),
        Ok(None) => {}
        Err(_) => return cache_err(),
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
        .prepare_cached("SELECT url FROM links WHERE code = $1")
        .await
    {
        Ok(s) => s,
        Err(_) => return db_error(),
    };
    let url: String = match client.query_opt(&stmt, &[&code]).await {
        Ok(Some(row)) => {
            st.db_queries.fetch_add(1, Ordering::Relaxed);
            row.get(0)
        }
        Ok(None) => {
            return json_status(StatusCode::NOT_FOUND, ErrorResp { error: "not found" })
        }
        Err(_) => return db_error(),
    };
    if redis::cmd("SET")
        .arg(&key)
        .arg(&url)
        .arg("PX")
        .arg(100)
        .query_async::<()>(&mut conn)
        .await
        .is_err()
    {
        return cache_err();
    }
    json_ok(LinkResp { code, url })
}

pub(crate) async fn cache_stats(State(st): State<Arc<AppState>>) -> Response {
    json_ok(StatsResp {
        db_queries: st.db_queries.load(Ordering::Relaxed),
    })
}
