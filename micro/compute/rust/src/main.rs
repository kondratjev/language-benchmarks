// Micro-benchmark entry point: report helpers and benchmark dispatch.
mod compression;
mod crypto;
mod math;
mod runtime;
mod text;

use std::hint::black_box;
use std::time::Instant;

pub(crate) fn hex(bytes: &[u8]) -> String {
    let mut s = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        use std::fmt::Write as _;
        write!(&mut s, "{:02x}", b).unwrap();
    }
    s
}

fn report(name: &str, start: Instant, checksum: impl std::fmt::Display) {
    println!(
        "{{\"bench\":\"{}\",\"ms\":{:.3},\"checksum\":\"{}\"}}",
        name,
        start.elapsed().as_secs_f64() * 1000.0,
        checksum
    );
}

fn report_ms_size(name: &str, elapsed: std::time::Duration, checksum: impl std::fmt::Display, size: usize) {
    println!(
        "{{\"bench\":\"{}\",\"ms\":{:.3},\"checksum\":\"{}\",\"size\":{}}}",
        name,
        elapsed.as_secs_f64() * 1000.0,
        checksum,
        size
    );
}

fn main() {
    let only = std::env::var("MICRO_ONLY").unwrap_or_default();
    let want = |name: &str| only.is_empty() || only.split(',').any(|b| b == name);
    if want("fib") {
        let start = Instant::now();
        let r = black_box(math::fib(math::FIB_N));
        report("fib", start, r);
    }
    if want("sieve") {
        let start = Instant::now();
        let r = black_box(math::sieve(math::SIEVE_N));
        report("sieve", start, r);
    }
    let mut buf = Vec::new();
    if want("hash") || want("sha256") {
        buf = vec![0u8; crypto::HASH_BYTES];
        for i in 0..crypto::HASH_BYTES {
            buf[i] = (i.wrapping_mul(31).wrapping_add(7) & 0xff) as u8;
        }
    }
    if want("hash") {
        let start = Instant::now();
        let r = black_box(crypto::fnv1a(&buf, crypto::HASH_PASSES));
        report("hash", start, r);
    }
    if want("sha256") {
        let start = Instant::now();
        let digest = crypto::sha256_digest(&buf);
        report("sha256", start, hex(&digest));
    }
    if want("gzip") {
        let input = compression::pattern_input();
        let start = Instant::now();
        let (acc, size, out) = black_box(compression::gzip_bench(&input));
        let elapsed = start.elapsed();
        let checksum = format!("{}:{}", crypto::fnv1a(&out, 1), acc);
        report_ms_size("gzip", elapsed, checksum, size);
    }
    if want("brotli") {
        let input = compression::pattern_input();
        let start = Instant::now();
        let (acc, size, out) = compression::brotli_bench(&input);
        let elapsed = start.elapsed();
        let checksum = format!("{}:{}", crypto::fnv1a(&out, 1), acc);
        report_ms_size("brotli", elapsed, checksum, size);
    }
    if want("regex") {
        text::regex_bench();
    }
    if want("sort") {
        runtime::sort_bench();
    }
    if want("alloc") {
        runtime::alloc_bench();
    }
    if want("json") {
        let start = Instant::now();
        let r = black_box(text::json_bench());
        report("json", start, r);
    }
    if want("msgpack") {
        text::msgpack_bench();
    }
    if want("spawn") {
        runtime::spawn_bench();
    }
    if want("dot") {
        math::dot_bench();
    }
    if want("lru") {
        math::lru_bench();
    }
    if want("ed25519") {
        crypto::ed25519_bench();
    }
    if want("base64") {
        text::base64_bench();
    }
    if want("html") {
        text::html_bench();
    }
    if want("hmac") {
        crypto::hmac_bench();
    }
    if want("matmul") {
        math::matmul_bench();
    }
    if want("aesgcm") {
        crypto::aes_bench();
    }
    if want("url") {
        text::url_bench();
    }
    if want("datetime") {
        let start = Instant::now();
        let r = black_box(text::datetime_bench());
        report("datetime", start, r);
    }
    if want("bigint") {
        let start = Instant::now();
        let r = black_box(math::bigint_bench());
        report("bigint", start, r);
    }
    if want("jsonschema") {
        let start = Instant::now();
        let r = black_box(text::jsonschema_bench());
        report("jsonschema", start, r);
    }
    if want("ndjson") {
        let path = std::env::args()
            .nth(1)
            .unwrap_or_else(|| "data/events.ndjson".to_string());
        text::ndjson_bench(&path);
    }
}
