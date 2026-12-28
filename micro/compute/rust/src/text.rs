// Text processing benchmarks: JSON, msgpack, regex, base64, HTML, URL, ndjson.
use crate::report;
use base64::engine::general_purpose::STANDARD;
use base64::Engine as _;
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::File;
use std::hint::black_box;
use std::io::{BufRead, BufReader};
use std::time::Instant;
use url::Url;

const JSON_ITERS: usize = 100_000;
const REGEX_ITERS: usize = 100_000;
const MSGPACK_ITERS: usize = 200_000;
const BASE64_BYTES: usize = 65536;
const BASE64_ITERS: usize = 200;
const HTML_BYTES: usize = 65536;
const HTML_ITERS: usize = 1000;
const URL_ITERS: usize = 2000;
const PAYLOAD: &str = r#"{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}"#;
const REGEX_STRING: &str = r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$";
const HTML_PATTERN: [u8; 32] = [
    97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178, 208, 181, 209, 130,
    240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32,
];

const REGEX_INPUTS: [&str; 16] = [
    "alice@example.com",
    "bob.smith+tag@sub.example.co.uk",
    "not-an-email",
    "user@localhost",
    "USER@EXAMPLE.COM",
    "a@b.cd",
    "a@b.c",
    "first.last@domain.io",
    "first..last@domain.io",
    "user@domain..com",
    "user@-domain.com",
    "test_123@example.org",
    "test@sub-domain.example.com",
    " space@example.com",
    "user@example.com ",
    "plainaddress",
];

const URL_TARGETS: [&str; 8] = [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
];
const FORM_BODIES: [&str; 4] = [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
];

#[derive(Serialize, Deserialize)]
struct BenchMeta {
    region: String,
    level: i64,
    notes: Vec<String>,
}

#[derive(Serialize, Deserialize)]
struct BenchPayload {
    id: i64,
    name: String,
    active: bool,
    score: f64,
    tags: Vec<String>,
    meta: BenchMeta,
    values: Vec<i64>,
}

impl BenchPayload {
    fn sample() -> Self {
        Self {
            id: 12345,
            name: "benchmark-user".to_string(),
            active: true,
            score: 98.5,
            tags: vec!["alpha".into(), "beta".into(), "gamma".into()],
            meta: BenchMeta {
                region: "eu-west-1".to_string(),
                level: 7,
                notes: vec!["one".into(), "two".into(), "three".into()],
            },
            values: vec![1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        }
    }
}

pub(crate) fn regex_bench() {
    let re = Regex::new(REGEX_STRING).expect("regex");
    let start = Instant::now();
    let mut matches: u64 = 0;
    for _ in 0..REGEX_ITERS {
        for s in REGEX_INPUTS {
            if re.is_match(s) {
                matches += 1;
            }
        }
    }
    report("regex", start, black_box(matches));
}

pub(crate) fn json_bench() -> i64 {
    let mut acc: i64 = 0;
    for _ in 0..JSON_ITERS {
        let v: Value = serde_json::from_str(PAYLOAD).expect("parse");
        let s = serde_json::to_string(&v).expect("stringify");
        let level = v["meta"]["level"].as_i64().unwrap_or(0);
        acc += s.len() as i64 + level;
    }
    acc
}

pub(crate) fn msgpack_bench() -> i64 {
    let seed = rmp_serde::to_vec_named(&BenchPayload::sample()).expect("msgpack encode");
    let start = Instant::now();
    let mut acc: i64 = 0;
    for _ in 0..MSGPACK_ITERS {
        let v: BenchPayload = rmp_serde::from_slice(&seed).expect("msgpack decode");
        let b = rmp_serde::to_vec_named(&v).expect("msgpack encode");
        let values_sum: i64 = v.values.iter().sum();
        acc += b.len() as i64 + v.id + v.meta.level + values_sum;
    }
    report("msgpack", start, black_box(acc));
    acc
}

pub(crate) fn ndjson_bench(path: &str) -> String {
    let file = File::open(path).expect("open ndjson");
    let mut reader = BufReader::with_capacity(64 * 1024, file);
    let mut line = String::new();
    let mut matched: u64 = 0;
    let mut id_sum: u64 = 0;
    let mut lat_sum: u64 = 0;
    let start = Instant::now();
    loop {
        line.clear();
        let n = reader.read_line(&mut line).expect("read line");
        if n == 0 {
            break;
        }
        let ev: Value = serde_json::from_str(&line).expect("json");
        let ok = ev["ok"].as_bool().unwrap_or(false);
        let status = ev["status"].as_i64().unwrap_or(500);
        if ok && status < 500 {
            matched += 1;
            id_sum += ev["id"].as_u64().unwrap_or(0);
            lat_sum += (ev["latency_ms"].as_f64().unwrap_or(0.0) * 100.0).round() as u64;
        }
    }
    let cs = format!("{}:{}:{}", matched, id_sum, lat_sum);
    report("ndjson", start, black_box(&cs));
    cs
}

pub(crate) fn base64_bench() {
    let mut buf = vec![0u8; BASE64_BYTES];
    for (i, b) in buf.iter_mut().enumerate() {
        *b = (i * 31 + 7) as u8;
    }
    let start = Instant::now();
    let mut acc: u64 = 0;
    for _ in 0..BASE64_ITERS {
        let enc = STANDARD.encode(&buf);
        let dec = STANDARD.decode(&enc).expect("base64 decode");
        if dec.len() != buf.len() || dec[0] != buf[0] || dec[dec.len() - 1] != buf[buf.len() - 1] {
            panic!("base64 failed");
        }
        acc += (enc.len() as u64)
            + (enc.as_bytes()[0] as u64)
            + (enc.as_bytes()[enc.len() - 1] as u64)
            + (dec[0] as u64)
            + (dec[dec.len() - 1] as u64);
    }
    report("base64", start, black_box(acc));
}

pub(crate) fn html_bench() {
    let mut input = Vec::with_capacity(HTML_BYTES);
    while input.len() < HTML_BYTES {
        input.extend_from_slice(&HTML_PATTERN);
    }
    let mut out: Vec<u8> = Vec::with_capacity(HTML_BYTES * 2);
    let start = Instant::now();
    for _ in 0..HTML_ITERS {
        if std::str::from_utf8(&input).is_err() {
            panic!("utf8 failed");
        }
        out.clear();
        for &b in &input {
            match b {
                b'&' => out.extend_from_slice(b"&amp;"),
                b'<' => out.extend_from_slice(b"&lt;"),
                b'>' => out.extend_from_slice(b"&gt;"),
                b'"' => out.extend_from_slice(b"&quot;"),
                b'\'' => out.extend_from_slice(b"&#39;"),
                _ => out.push(b),
            }
        }
    }
    let c = crate::crypto::fnv1a(&out, 1);
    report("html", start, black_box(c));
}

pub(crate) fn url_bench() {
    let start = Instant::now();
    let mut acc: u64 = 0;
    for _ in 0..URL_ITERS {
        for target in URL_TARGETS {
            let u = Url::parse(target).expect("url");
            acc += u.scheme().len() as u64
                + u.host_str().unwrap_or("").len() as u64
                + u.port().unwrap_or(0) as u64
                + u.path().len() as u64;
            for (k, v) in u.query_pairs() {
                acc += k.len() as u64 + v.len() as u64;
            }
        }
        for form in FORM_BODIES {
            for (k, v) in url::form_urlencoded::parse(form.as_bytes()) {
                acc += k.len() as u64 + v.len() as u64;
            }
        }
    }
    report("url", start, black_box(acc));
}

pub(crate) fn datetime_bench() -> i64 {
    let mut acc: i64 = 0;
    for i in 0..10000i64 {
        let epoch = 1700000000 + i * 10007;
        let dt = chrono::DateTime::from_timestamp(epoch, 0).expect("timestamp");
        let s = dt.format("%Y-%m-%dT%H:%M:%SZ").to_string();
        let parsed =
            chrono::NaiveDateTime::parse_from_str(&s, "%Y-%m-%dT%H:%M:%SZ").expect("parse");
        acc += parsed.and_utc().timestamp();
    }
    acc
}

const JSON_SCHEMA_DOC: &str = r#"{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}"#;

pub(crate) fn jsonschema_bench() -> i64 {
    let schema: Value = serde_json::from_str(JSON_SCHEMA_DOC).expect("schema");
    let validator = jsonschema::validator_for(&schema).expect("compile schema");
    let mut valid: i64 = 0;
    for i in 0..2000i64 {
        let mut name = format!("user-{}", i);
        let mut score = i % 101;
        let tags = format!(r#"["t{}"]"#, i % 7);
        let mut child = format!(
            r#"{{"flag":{}}}"#,
            if i % 2 == 0 { "true" } else { "false" }
        );
        match i % 5 {
            1 => score = 150,
            2 => name = "BAD NAME".to_string(),
            4 => child = r#"{"flag":"yes"}"#.to_string(),
            _ => {}
        }
        let doc_str = if i % 5 == 3 {
            format!(
                r#"{{"id":{},"name":"{}","score":{},"child":{}}}"#,
                i, name, score, child
            )
        } else {
            format!(
                r#"{{"id":{},"name":"{}","score":{},"tags":{},"child":{}}}"#,
                i, name, score, tags, child
            )
        };
        let doc: Value = serde_json::from_str(&doc_str).expect("doc");
        if validator.is_valid(&doc) {
            valid += 1;
        }
    }
    valid
}
