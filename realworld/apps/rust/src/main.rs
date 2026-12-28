// Real-world benchmark HTTP server: state, setup, and route table.
mod auth;
mod cache;
mod compute;
mod db;
mod graphql;
mod grpc;
mod http;
mod kdf;
mod media;
mod qr;

use crate::http::{json_ok, OkResp};
use axum::{
    extract::DefaultBodyLimit,
    routing::{get, post},
    Router,
};
use deadpool_postgres::{Manager, ManagerConfig, Pool, RecyclingMethod, Runtime};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::sync::atomic::AtomicU64;
use std::sync::{Arc, Mutex};
use std::time::Duration;

struct AppState {
    db: Pool,
    redis: redis::aio::ConnectionManager,
    cache_locks: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    client: reqwest::Client,
    s3: Box<s3::Bucket>,
    upload_files: Vec<(std::fs::File, std::fs::File)>,
    chunk: axum::body::Bytes,
    link_counter: AtomicU64,
    upload_counter: AtomicU64,
    media_counter: AtomicU64,
    db_queries: AtomicU64,
}

async fn health() -> axum::response::Response {
    json_ok(OkResp { ok: true })
}

unsafe extern "C" {
    fn mallopt(param: i32, value: i32) -> i32;
}

#[tokio::main]
async fn main() {
    // glibc keeps freed 16 MiB chunks in arenas otherwise; force mmap for large blocks.
    unsafe {
        mallopt(-3, 128 * 1024);
        mallopt(-1, 128 * 1024);
    }
    let dsn = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://bench:bench@bench-pg:5432/bench".to_string());
    let pg_config: tokio_postgres::Config = dsn.parse().expect("database url");
    let mgr = Manager::from_config(
        pg_config,
        tokio_postgres::NoTls,
        ManagerConfig {
            recycling_method: RecyclingMethod::Fast,
        },
    );
    let db = Pool::builder(mgr)
        .max_size(20)
        .runtime(Runtime::Tokio1)
        .build()
        .expect("postgres pool");
    let mut ready = false;
    for _ in 0..120 {
        match db.get().await {
            Ok(client) => match client.simple_query("SELECT 1").await {
                Ok(_) => {
                    ready = true;
                    break;
                }
                Err(_) => tokio::time::sleep(Duration::from_millis(250)).await,
            },
            Err(_) => tokio::time::sleep(Duration::from_millis(250)).await,
        }
    }
    if !ready {
        panic!("database unavailable");
    }
    let redis_url =
        std::env::var("REDIS_URL").unwrap_or_else(|_| "redis://bench-redis:6379".to_string());
    let redis_client = redis::Client::open(redis_url.as_str()).expect("redis url");
    let redis = redis::aio::ConnectionManager::new(redis_client)
        .await
        .expect("redis connection");
    let client = reqwest::Client::builder()
        .pool_max_idle_per_host(256)
        .build()
        .expect("client");
    let region = s3::Region::Custom {
        region: media::env_or("S3_REGION", "us-east-1"),
        endpoint: media::env_or("S3_ENDPOINT", "http://bench-s3:9000")
            .trim_end_matches('/')
            .to_string(),
    };
    let s3_access = media::env_or("S3_ACCESS_KEY", "minioadmin");
    let s3_secret = media::env_or("S3_SECRET_KEY", "minioadmin");
    let creds = s3::creds::Credentials::new(
        Some(&s3_access),
        Some(&s3_secret),
        None,
        None,
        None,
    )
    .expect("s3 credentials");
    let s3_bucket = s3::Bucket::new(
        &media::env_or("S3_BUCKET", "bench"),
        region,
        creds,
    )
    .expect("s3 bucket")
    .with_path_style();
    fs::create_dir_all("/tmp/upload").expect("upload dir");
    let mut upload_files = Vec::with_capacity(media::UPLOAD_SLOTS);
    for slot in 0..media::UPLOAD_SLOTS {
        let f1 = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(format!("/tmp/upload/{}-file1.bin", slot))
            .expect("open upload");
        let f2 = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(format!("/tmp/upload/{}-file2.bin", slot))
            .expect("open upload");
        upload_files.push((f1, f2));
    }
    let mut chunk_vec = vec![0u8; media::STREAM_CHUNK];
    for (i, b) in chunk_vec.iter_mut().enumerate() {
        *b = (i * 31 + 7) as u8;
    }
    let mut static_vec = vec![0u8; 262144];
    for (i, b) in static_vec.iter_mut().enumerate() {
        *b = ((i * 31 + 7) & 0xFF) as u8;
    }
    tokio::fs::write("/tmp/static.bin", &static_vec)
        .await
        .expect("write static.bin");
    let schema = graphql::schema(db.clone());
    let state = Arc::new(AppState {
        db,
        redis,
        cache_locks: Mutex::new(HashMap::new()),
        client,
        s3: s3_bucket,
        upload_files,
        chunk: axum::body::Bytes::from(chunk_vec),
        link_counter: AtomicU64::new(0),
        upload_counter: AtomicU64::new(0),
        media_counter: AtomicU64::new(0),
        db_queries: AtomicU64::new(0),
    });
    let app = Router::new()
        .route("/health", get(health))
        .route(
            "/graphql",
            post(graphql::handler).layer(axum::Extension(schema)),
        )
        .route("/fortunes", get(db::fortunes))
        .route("/pg-types", get(db::pg_types))
        .route("/range", get(db::range_scan))
        .route("/events", get(compute::events))
        .route("/ws", get(compute::ws))
        .route("/ws-broadcast", get(compute::ws_broadcast))
        .route("/links/{code}", get(db::get_link))
        .route("/links", post(db::create_link))
        .route("/top-links", get(db::top_links))
        .route("/batch-write", post(db::batch_write))
        .route("/queries", get(db::queries))
        .route("/transfer", post(db::transfer))
        .route("/auth", get(auth::auth))
        .route("/auth/token", get(auth::auth_token))
        .route("/upload", post(media::upload))
        .route("/media", post(media::media).layer(DefaultBodyLimit::max(4 << 20)))
        .route("/media/read", get(media::media_read))
        .route("/stream", get(media::stream_file))
        .route("/static.bin", get(media::static_file))
        .route("/parse", post(compute::parse))
        .route("/hash", post(compute::hash).layer(DefaultBodyLimit::max(8 << 20)))
        .route("/large-json", get(compute::large_json))
        .route("/nested", get(compute::nested))
        .route("/delay", get(compute::delay))
        .route("/aggregate", get(compute::aggregate))
        .route("/cache/stats", get(cache::cache_stats))
        .route("/cache/{code}", get(cache::cache_get))
        .route("/qr", get(qr::qr))
        .route("/csv-import", post(db::csv_import).layer(DefaultBodyLimit::max(16 << 20)))
        .route("/csv-export", get(compute::csv_export))
        .route("/password", post(kdf::password))
        .route("/argon2", post(kdf::argon2_hash))
        .with_state(state);
    grpc::spawn_grpc();
    let listener = tokio::net::TcpListener::bind("0.0.0.0:8000")
        .await
        .expect("bind");
    axum::serve(listener, app).await.expect("serve");
}
