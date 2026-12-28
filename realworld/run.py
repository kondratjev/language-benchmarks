#!/usr/bin/env python3
"""Real-world benchmark suite: Go/Rust/Node/Bun/Python/PHP in Docker (2 vCPU / 512 MiB)."""

import base64
import copy
import csv as csvmod
import hashlib
import io
import hmac
import json
import os
import shutil
import statistics
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FIXTURES = ROOT / "fixtures"
RESULTS = ROOT / "results"
LANG_REGISTRY = json.loads(
    (Path(__file__).resolve().parent.parent / "langs.json").read_text(encoding="utf-8")
)["langs"]
LANGS = [e["id"] for e in LANG_REGISTRY]
APP_DIR = {e["id"]: e["dir"] for e in LANG_REGISTRY}
APP_DOCKERFILE = {e["id"]: e["dockerfile"] for e in LANG_REGISTRY}
HOST = "app-{lang}"
NET = "rw-net"
PG = "bench-pg"
TOOLS = "bench-tools"
SLOW = "bench-slow"
REDIS = "bench-redis"
SLOW_URL = "http://bench-slow:9000"
REDIS_URL = "redis://bench-redis:6379"
S3 = "bench-s3"
S3_ENDPOINT = "http://bench-s3:9000"
S3_BUCKET = "bench"
S3_ACCESS_KEY = "minioadmin"
S3_SECRET_KEY = "minioadmin"
S3_REGION = "us-east-1"
S3_IMAGE = "elestio/minio:latest"
JWT_SECRET = "realworld-secret-2026-32-bytes-key"
UPLOAD_BOUNDARY = "----rwboundary7MA4YWxkTrZu0gW"
UPLOAD_BODY = FIXTURES / "upload-body.bin"
MEDIA_BODY = FIXTURES / "media-body.bin"
CSV_BODY = FIXTURES / "csv-body.bin"
CSV_RAW = FIXTURES / "csv-data.csv"
PARSE_BODY = FIXTURES / "parse-body.json"
LOADGEN_RUNS = int(os.environ.get("RW_RUNS", "3"))
LOADGEN_DURATION = os.environ.get("RW_DURATION", "3s")
LOADGEN_WARMUP = os.environ.get("RW_WARMUP", "1s")
CONCURRENCY = int(os.environ.get("RW_CONCURRENCY", "64"))
SWEEP = [100, 500, 1000]
RAMP_STEPS = os.environ.get(
    "RW_RAMP_STEPS",
    "1000,2000,4000,8000,12000,16000,20000,25000,30000,35000,40000,45000,50000,55000,60000,65000,70000,75000,80000,85000,90000,95000,100000,110000,120000",
)
RAMP_DUR = os.environ.get("RW_RAMP_DUR", "2s")
SLA_MS = os.environ.get("RW_SLA", "100ms")
POST_MEM_SCENARIOS = {
    "db_read",
    "db_write",
    "db_join",
    "batch_write",
    "auth",
    "upload",
    "media",
    "media_read",
    "stream",
    "parse",
    "large_json",
    "nested",
    "aggregate",
    "cache_read",
    "cache_mixed",
    "qr",
    "password",
    "argon2",
    "hash",
    "mixed",
    "pipeline20",
    "transfer",
    "sse",
    "ws",
    "ws_broadcast",
    "grpc",
    "grpc_unary",
    "grpc_client_stream",
    "delay",
    "fortunes",
    "compression",
    "graphql",
    "csv_import",
    "csv_export",
}
CACHE_SCENARIOS = {"cache_read", "cache_mixed"}
CACHE_KEYS = 20000
POST_MEM_WAIT = 2.0
T0 = time.time()


def log(msg):
    print(f"[{time.time() - T0:6.1f}s] {msg}", file=sys.stderr, flush=True)


def run(cmd, input_text=None, check=False, timeout=60):
    proc = subprocess.run(
        cmd,
        input=input_text,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if check and proc.returncode != 0:
        raise SystemExit(
            f"command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stdout[-2000:]}\n{proc.stderr[-2000:]}"
        )
    return proc


def jf(cmd, check=False, timeout=60):
    proc = run(cmd, check=check, timeout=timeout)
    if proc.returncode != 0:
        raise SystemExit(
            f"command failed ({proc.returncode}): {' '.join(cmd)}\n{proc.stdout[-2000:]}\n{proc.stderr[-2000:]}"
        )
    return proc.stdout


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def prepare_fixtures():
    FIXTURES.mkdir(parents=True, exist_ok=True)
    RESULTS.mkdir(parents=True, exist_ok=True)

    data = bytes(((i * 31 + 7) & 0xFF) for i in range(100 * 1024))
    parts = []
    for name in ("file1", "file2"):
        header = (
            f"--{UPLOAD_BOUNDARY}\r\n"
            f'Content-Disposition: form-data; name="{name}"; filename="{name}.bin"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
        ).encode()
        parts.append(header + data + b"\r\n")
    parts.append(f"--{UPLOAD_BOUNDARY}--\r\n".encode())
    UPLOAD_BODY.write_bytes(b"".join(parts))
    MEDIA_BODY.write_bytes(bytes(((i * 31 + 7) & 0xFF) for i in range(256 * 1024)))

    items = [
        {"id": i, "name": f"item-{i}", "value": (i * 7) % 1000} for i in range(2000)
    ]
    expected_sum = sum(item["value"] for item in items)
    PARSE_BODY.write_text(json.dumps(items, separators=(",", ":")))

    csv_data = csv_bytes()
    CSV_RAW.write_bytes(csv_data)
    csv_header = (
        f"--{UPLOAD_BOUNDARY}\r\n"
        'Content-Disposition: form-data; name="file"; filename="data.csv"\r\n'
        "Content-Type: text/csv\r\n\r\n"
    ).encode()
    CSV_BODY.write_bytes(
        csv_header + csv_data + b"\r\n" + f"--{UPLOAD_BOUNDARY}--\r\n".encode()
    )
    return expected_sum


def csv_bytes() -> bytes:
    buf = io.StringIO(newline="")
    w = csvmod.writer(buf, lineterminator="\r\n", quoting=csvmod.QUOTE_MINIMAL)
    w.writerow(["id", "name", "quote", "note"])
    for i in range(1, 10001):
        if i % 997 == 0:
            q = 'he said "hi, there"'
        elif i % 991 == 0:
            q = "line1\nline2"
        else:
            q = f"quote-{i}"
        note = "multi,part" if i % 991 == 0 else f"note-{i}"
        w.writerow([i, f"user-{i}", q, note])
    return buf.getvalue().encode()


def ensure_images(rebuild=False):
    run(["docker", "network", "create", NET])
    if rebuild or run(["docker", "image", "inspect", "rw-tools"]).returncode != 0:
        jf(
            [
                "docker",
                "build",
                "-q",
                "-f",
                str(ROOT / "tools/Dockerfile"),
                "-t",
                "rw-tools",
                str(ROOT),
            ]
        )
    for lang in LANGS:
        tag = f"rw-{lang}"
        exists = run(["docker", "image", "inspect", tag]).returncode == 0
        if rebuild or not exists:
            log(f"build image {tag} ...")
            started = time.time()
            ctx = ROOT / "apps" / APP_DIR[lang]
            cmd = ["docker", "build", "-t", tag]
            if APP_DOCKERFILE[lang] != "Dockerfile":
                cmd += ["-f", str(ctx / APP_DOCKERFILE[lang])]
            cmd.append(str(ctx))
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
            )
            if proc.returncode != 0:
                sys.stderr.write(proc.stdout[-3000:])
                sys.stderr.write(proc.stderr[-3000:])
                raise SystemExit(f"docker build failed for {tag}")
            log(f"build image {tag} done in {time.time() - started:.1f}s")


def start_infra():
    for name in (PG, TOOLS, SLOW, REDIS, S3):
        run(["docker", "rm", "-f", name])
    log("start postgres + redis + s3")
    jf(
        [
            "docker",
            "run",
            "-d",
            "--name",
            S3,
            "--network",
            NET,
            "--cpus=1",
            "--memory=256m",
            "-e",
            f"MINIO_ROOT_USER={S3_ACCESS_KEY}",
            "-e",
            f"MINIO_ROOT_PASSWORD={S3_SECRET_KEY}",
            S3_IMAGE,
            "server",
            "/data",
            "--address",
            ":9000",
            "--console-address",
            ":9001",
        ]
    )
    jf(
        [
            "docker",
            "run",
            "-d",
            "--name",
            REDIS,
            "--network",
            NET,
            "--cpus=1",
            "--memory=256m",
            "redis:7-alpine",
        ]
    )
    jf(
        [
            "docker",
            "run",
            "-d",
            "--name",
            PG,
            "--network",
            NET,
            "--cpus=2",
            "--memory=1g",
            "-e",
            "POSTGRES_USER=bench",
            "-e",
            "POSTGRES_PASSWORD=bench",
            "-e",
            "POSTGRES_DB=bench",
            "postgres:17-alpine",
        ]
    )
    init_sql = (
        "CREATE TABLE IF NOT EXISTS links ("
        "id BIGSERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, url TEXT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS accounts ("
        "id INT PRIMARY KEY, balance BIGINT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS media ("
        "id BIGSERIAL PRIMARY KEY, object_key TEXT UNIQUE NOT NULL, bytes INT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS link_stats ("
        "link_id INT PRIMARY KEY, clicks INT NOT NULL, updated_at BIGINT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS batch_items ("
        "id BIGSERIAL PRIMARY KEY, n INT NOT NULL, payload TEXT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS fortunes ("
        "id INT PRIMARY KEY, message TEXT NOT NULL);\n"
        "CREATE TABLE IF NOT EXISTS csv_items ("
        "id INT PRIMARY KEY, name TEXT NOT NULL, quote TEXT NOT NULL, note TEXT NOT NULL);\n"
        "CREATE INDEX IF NOT EXISTS link_stats_clicks_idx "
        "ON link_stats (clicks DESC, link_id);\n"
    )
    ready = False
    for _ in range(120):
        probe = subprocess.run(
            [
                "docker",
                "exec",
                PG,
                "psql",
                "-q",
                "-U",
                "bench",
                "-d",
                "bench",
                "-c",
                "SELECT 1",
            ],
            capture_output=True,
            text=True,
        )
        if probe.returncode == 0:
            init = subprocess.run(
                [
                    "docker",
                    "exec",
                    "-i",
                    PG,
                    "psql",
                    "-q",
                    "-U",
                    "bench",
                    "-d",
                    "bench",
                    "-v",
                    "ON_ERROR_STOP=1",
                ],
                input=init_sql,
                capture_output=True,
                text=True,
            )
            if init.returncode == 0:
                ready = True
                break
        time.sleep(0.25)
    if not ready:
        raise SystemExit("postgres did not become ready")
    log("start tools + slow service")
    jf(
        [
            "docker",
            "run",
            "-d",
            "--name",
            TOOLS,
            "--network",
            NET,
            "--cpus=2",
            "--memory=512m",
            "-v",
            f"{FIXTURES}:/fixtures:ro",
            "rw-tools",
        ]
    )
    jf(
        [
            "docker",
            "run",
            "-d",
            "--name",
            SLOW,
            "--network",
            NET,
            "--cpus=2",
            "--memory=128m",
            "rw-tools",
            "/usr/local/bin/slowsvc",
        ]
    )
    for _ in range(80):
        if (
            run(
                [
                    "docker",
                    "exec",
                    TOOLS,
                    "wget",
                    "-q",
                    "-O",
                    "/dev/null",
                    "-T",
                    "1",
                    f"{SLOW_URL}/a?ms=0",
                ]
            ).returncode
            == 0
        ):
            break
        time.sleep(0.1)
    else:
        raise SystemExit("slow service did not become ready")
    for _ in range(100):
        if (
            run(
                [
                    "docker",
                    "exec",
                    TOOLS,
                    "wget",
                    "-q",
                    "-O",
                    "/dev/null",
                    "-T",
                    "1",
                    "http://bench-s3:9000/minio/health/live",
                ]
            ).returncode
            == 0
        ):
            break
        time.sleep(0.1)
    else:
        raise SystemExit("minio did not become ready")
    mk = run(
        [
            "docker",
            "exec",
            TOOLS,
            "loadgen",
            "-mkbucket",
            "-s3-endpoint",
            S3_ENDPOINT,
            "-s3-bucket",
            S3_BUCKET,
            "-s3-access",
            S3_ACCESS_KEY,
            "-s3-secret",
            S3_SECRET_KEY,
            "-s3-region",
            S3_REGION,
        ]
    )
    if mk.returncode != 0:
        raise SystemExit(f"s3 bucket init failed: {mk.stdout} {mk.stderr}")
    for _ in range(50):
        if run(["docker", "exec", REDIS, "redis-cli", "ping"]).returncode == 0:
            break
        time.sleep(0.05)
    else:
        raise SystemExit("redis did not become ready")


def reset_cache():
    proc = run(["docker", "exec", REDIS, "redis-cli", "FLUSHALL"])
    if proc.returncode != 0:
        raise SystemExit(f"redis flush failed: {proc.stderr}")


def reset_db():
    sql = (
        "TRUNCATE links RESTART IDENTITY;\n"
        "INSERT INTO links(code, url) SELECT 'code-' || CASE WHEN i < 10000 THEN lpad(i::text, 4, '0') ELSE i::text END, "
        f"'https://example.com/item/' || i FROM generate_series(1, {CACHE_KEYS}) i;\n"
        "ANALYZE links;\n"
        "TRUNCATE accounts;\n"
        "INSERT INTO accounts(id, balance) SELECT i, 1000000000 FROM generate_series(1, 10) i;\n"
        "TRUNCATE media RESTART IDENTITY;\n"
        "TRUNCATE link_stats;\n"
        "INSERT INTO link_stats(link_id, clicks, updated_at) "
        "SELECT i, (i * 37) % 1000, 1700000000 + i * 60 FROM generate_series(1, 1000) i;\n"
        "ANALYZE link_stats;\n"
        "TRUNCATE batch_items RESTART IDENTITY;\n"
        "CREATE TABLE IF NOT EXISTS fortunes ("
        "id INT PRIMARY KEY, message TEXT NOT NULL);\n"
        "TRUNCATE fortunes;\n"
        "INSERT INTO fortunes(id, message) VALUES "
        "(1,'A rolling stone gathers no moss.'),"
        "(2,'Fortune favors the bold.'),"
        "(3,'You will have a pleasant surprise.'),"
        "(4,'今日のラッキーカラーは青です。'),"
        "(5,'Knowledge is power.'),"
        "(6,'<script>alert(1)</script>'),"
        "(7,'Practice makes perfect.'),"
        "(8,'Silence is golden.'),"
        "(9,'The best things come to those who wait.'),"
        "(10,'Time heals all wounds.'),"
        "(11,'A journey of a thousand miles begins with a single step.'),"
        "(12,'Better late than never.');\n"
        "CREATE TABLE IF NOT EXISTS csv_items ("
        "id INT PRIMARY KEY, name TEXT NOT NULL, quote TEXT NOT NULL, note TEXT NOT NULL);\n"
        "TRUNCATE csv_items;\n"
    )
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            PG,
            "psql",
            "-q",
            "-U",
            "bench",
            "-d",
            "bench",
            "-v",
            "ON_ERROR_STOP=1",
        ],
        input=sql,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise SystemExit(f"db reset failed: {proc.stderr}")


def read_mem(container):
    proc = run(
        [
            "docker",
            "exec",
            container,
            "sh",
            "-c",
            "cat /sys/fs/cgroup/memory.stat /sys/fs/cgroup/memory.current /sys/fs/cgroup/cpu.stat",
        ]
    )
    if proc.returncode != 0:
        return None
    anon = None
    total = None
    cpu_usec = None
    throttled_usec = None
    for line in proc.stdout.splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[0] == "anon":
            anon = int(parts[1])
        elif len(parts) == 2 and parts[0] == "usage_usec":
            cpu_usec = int(parts[1])
        elif len(parts) == 2 and parts[0] == "throttled_usec":
            throttled_usec = int(parts[1])
        elif len(parts) == 1 and parts[0].isdigit():
            total = int(parts[0])
    if anon is None:
        return None
    return {
        "anon": anon,
        "total": total or 0,
        "cpu_usec": cpu_usec or 0,
        "throttled_usec": throttled_usec or 0,
    }


def parse_seconds(value):
    text = str(value).strip()
    if text.endswith("ms"):
        return float(text[:-2]) / 1000.0
    if text.endswith("s"):
        return float(text[:-1])
    return float(text)


class MemSampler(threading.Thread):
    def __init__(self, container, interval=0.15):
        super().__init__(daemon=True)
        self.container = container
        self.interval = interval
        self.stop_event = threading.Event()
        self.samples = []

    def run(self):
        while not self.stop_event.is_set():
            m = read_mem(self.container)
            if m:
                self.samples.append(m)
            if self.stop_event.wait(self.interval):
                break

    def stop(self):
        self.stop_event.set()
        self.join(timeout=2)


def parse_loadgen(stdout):
    for line in reversed(stdout.strip().splitlines()):
        line = line.strip()
        if line.startswith("{"):
            try:
                return json.loads(line)
            except Exception:
                pass
    return None


def run_loadgen(lang, spec, concurrency, warmup, duration, container):
    concurrency = spec.get("concurrency", concurrency)
    base = f"http://{HOST.format(lang=lang)}:8000"
    url = (
        base
        if (
            spec.get("mix")
            or spec.get("tx")
            or spec.get("auth_flow")
            or spec.get("range_flow")
        )
        else f"{base}{spec['path']}"
    )
    if spec.get("port_by_lang") and lang in spec["port_by_lang"]:
        url = url.replace(":8000/", f":{spec['port_by_lang'][lang]}/", 1)
    if spec.get("grpc") or spec.get("grpc_unary") or spec.get("grpc_client_stream"):
        url = url.replace(":8000/", ":8001/", 1)
    cmd = [
        "docker",
        "exec",
        TOOLS,
        "/usr/local/bin/loadgen",
        "-url",
        url,
        "-method",
        spec.get("method", "GET"),
        "-c",
        str(concurrency),
        "-d",
        spec.get("duration", duration),
        "-warmup",
        spec.get("warmup", warmup),
    ]
    if spec.get("body"):
        cmd += ["-body", spec["body"]]
    if spec.get("body_file"):
        cmd += ["-body-file", f"/fixtures/{spec['body_file']}"]
    if spec.get("content_type"):
        cmd += ["-content-type", spec["content_type"]]
    if spec.get("auth"):
        cmd += ["-auth", spec["auth"]]
    if spec.get("sse"):
        cmd += ["-sse"]
    if spec.get("ws"):
        cmd += ["-ws"]
    if spec.get("ws_broadcast"):
        cmd += ["-ws-broadcast"]
    if spec.get("grpc"):
        cmd += ["-grpc"]
    if spec.get("grpc_unary"):
        cmd += ["-grpc-unary"]
    if spec.get("grpc_client_stream"):
        cmd += ["-grpc-client-stream"]
    if spec.get("mix"):
        cmd += ["-mix"]
    if spec.get("tx"):
        cmd += ["-tx"]
    if spec.get("auth_flow"):
        cmd += ["-auth-flow"]
    if spec.get("range_flow"):
        cmd += ["-range"]
    if spec.get("floor"):
        cmd += ["-floor", "-floor-rps", "1000"]
    if spec.get("expect_bytes"):
        cmd += ["-expect-bytes", str(spec["expect_bytes"])]
    if spec.get("accept_encoding"):
        cmd += ["-accept-encoding", spec["accept_encoding"]]
    if spec.get("expect_encoding"):
        cmd += ["-expect-encoding", spec["expect_encoding"]]
    if spec.get("min_bytes"):
        cmd += ["-min-bytes", str(spec["min_bytes"])]
    if spec.get("keys"):
        cmd += ["-keys", str(spec["keys"])]
    if spec.get("hot_every"):
        cmd += ["-hot-every", str(spec["hot_every"])]
    before = read_mem(container) or {}
    sampler = MemSampler(container)
    sampler.start()
    started = time.time()
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    elapsed = time.time() - started
    sampler.stop()
    after = read_mem(container) or {}
    row = parse_loadgen(proc.stdout)
    if row is not None and not all(
        isinstance(row.get(k), (int, float))
        for k in ("requests", "errors", "rps", "p50_ms", "p95_ms", "p99_ms")
    ):
        row = None
    if row is None:
        row = {
            "requests": 0,
            "rps": 0.0,
            "errors": 0,
            "p50_ms": 0.0,
            "p95_ms": 0.0,
            "p99_ms": 0.0,
            "mean_ms": 0.0,
            "invalid": True,
        }
    row["loadgen_elapsed_s"] = round(elapsed, 2)
    cpu_sec = max(0.0, (after.get("cpu_usec", 0) - before.get("cpu_usec", 0)) / 1e6)
    rps = row.get("rps", 0.0)
    if (
        elapsed > 0
        and rps > 0
        and cpu_sec > 0
        and before.get("cpu_usec") is not None
        and after.get("cpu_usec") is not None
    ):
        # Warmup + measured phase run at the same concurrency/rate: average cores over
        # the whole loadgen process divided by achieved RPS = CPU seconds per request.
        cores = cpu_sec / elapsed
        cpu_per_req = cores / rps
        row["cpu_sec"] = round(cpu_sec, 4)
        row["cpu_ms_per_req"] = round(cpu_per_req * 1000.0, 4)
        row["cpu_cores"] = round(cores, 3)
        row["cpu_util_pct"] = round(min(100.0, cores / 2.0 * 100.0), 1)
        row["cpu_rps_per_sec"] = round(1.0 / cpu_per_req, 1)
        throttled = max(
            0.0,
            (after.get("throttled_usec", 0) - before.get("throttled_usec", 0)) / 1e6,
        )
        row["cpu_throttled_pct"] = round(
            min(100.0, throttled / max(elapsed, 1e-6) * 100.0), 1
        )
    if sampler.samples:
        row["peak_anon_mib"] = round(
            max(s["anon"] for s in sampler.samples) / 1048576, 1
        )
        row["peak_total_mib"] = round(
            max(s["total"] for s in sampler.samples) / 1048576, 1
        )
    else:
        row["peak_anon_mib"] = None
        row["peak_total_mib"] = None
    return row


def container_running(name):
    proc = run(["docker", "inspect", "-f", "{{.State.Running}}", name])
    return proc.returncode == 0 and proc.stdout.strip() == "true"


def cold_start(lang, probe=True):
    name = HOST.format(lang=lang)
    run(["docker", "rm", "-f", name])
    t0 = time.time()
    proc = subprocess.run(
        [
            "docker",
            "run",
            "-d",
            "--name",
            name,
            "--network",
            NET,
            "--cpus=2",
            "--memory=512m",
            "--memory-swap=512m",
            "-e",
            "DATABASE_URL=postgres://bench:bench@bench-pg:5432/bench?sslmode=disable",
            "-e",
            f"JWT_SECRET={JWT_SECRET}",
            "-e",
            f"REDIS_URL={REDIS_URL}",
            "-e",
            f"S3_ENDPOINT={S3_ENDPOINT}",
            "-e",
            f"S3_BUCKET={S3_BUCKET}",
            "-e",
            f"S3_ACCESS_KEY={S3_ACCESS_KEY}",
            "-e",
            f"S3_SECRET_KEY={S3_SECRET_KEY}",
            "-e",
            f"S3_REGION={S3_REGION}",
            f"rw-{lang}",
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise SystemExit(f"start {lang} failed: {proc.stderr}")
    deadline = time.time() + 30
    while time.time() < deadline:
        check = run(
            [
                "docker",
                "exec",
                TOOLS,
                "wget",
                "-q",
                "-O",
                "/dev/null",
                "-T",
                "1",
                f"http://{name}:8000/health",
            ]
        )
        if check.returncode == 0:
            ready_ms = round((time.time() - t0) * 1000, 1)
            if probe:
                # Boot-quality probe: some stacks (FrankenPHP ZTS) boot into
                # a wedged state where workers spin at 100% CPU and every
                # request times out while /health still answers. One probe
                # burst (not recorded) distinguishes that from a slow but
                # healthy boot; restart once if wedged.
                try:
                    _pr = subprocess.run(
                        [
                            "docker",
                            "exec",
                            TOOLS,
                            "/usr/local/bin/loadgen",
                            "-url",
                            f"http://{name}:8000/links/code-0001",
                            "-c",
                            "8",
                            "-warmup",
                            "0s",
                            "-d",
                            "1s",
                        ],
                        capture_output=True,
                        text=True,
                        timeout=30,
                    )
                    _row = parse_loadgen(_pr.stdout)
                except Exception:
                    _row = None
                if (
                    _row is None
                    or _row.get("errors", 0) > 0
                    or (_row.get("p95_ms") or 0) > 1000
                ):
                    log(
                        f"WARNING {lang} boot probe failed "
                        f"(err={(_row or {}).get('errors')}, "
                        f"p95={(_row or {}).get('p95_ms')}); restarting once"
                    )
                    return cold_start(lang, probe=False)
            return ready_ms
        time.sleep(0.03)
    raise SystemExit(f"{lang} health timeout")


def parse_args():
    only = langs = None
    rebuild = False
    ramp_only = False
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--rebuild":
            rebuild = True
        elif a == "--ramp-only":
            ramp_only = True
        elif a in ("--only", "--langs"):
            i += 1
            if i >= len(args):
                raise SystemExit(f"{a} needs a value")
            val = [x for x in args[i].split(",") if x]
            if a == "--only":
                only = val
            else:
                langs = val
        elif a.startswith("--only="):
            only = [x for x in a.split("=", 1)[1].split(",") if x]
        elif a.startswith("--langs="):
            langs = [x for x in a.split("=", 1)[1].split(",") if x]
        else:
            raise SystemExit(f"unknown argument: {a}")
        i += 1
    return only, langs, rebuild, ramp_only


def run_ramp(lang, name):
    cmd = [
        "docker",
        "exec",
        TOOLS,
        "loadgen",
        "-url",
        f"http://{name}:8000/links/code-0001",
        "-method",
        "GET",
        "-ramp",
        "-ramp-steps",
        RAMP_STEPS,
        "-ramp-dur",
        RAMP_DUR,
        "-sla",
        SLA_MS,
    ]
    proc = run(cmd, timeout=300)
    if proc.returncode != 0:
        log(f"{lang} ramp failed: {proc.stderr[-300:]}")
        return {}
    lines = [x for x in proc.stdout.splitlines() if x.strip().startswith("{")]
    if not lines:
        log(f"{lang} ramp: no json output")
        return {}
    try:
        data = json.loads(lines[-1])
    except ValueError:
        log(f"{lang} ramp: bad json")
        return {}
    log(
        f"{lang} ramp: max_clean={data.get('max_clean_rps')} "
        f"breaking={data.get('breaking_rps')} steps={len(data.get('steps', []))}"
    )
    return data


def fetch_cache_stats(container):
    stats = run(
        [
            "docker",
            "exec",
            TOOLS,
            "wget",
            "-q",
            "-O",
            "-",
            "-T",
            "2",
            f"http://{container}:8000/cache/stats",
        ]
    )
    if stats.returncode == 0:
        try:
            return json.loads(stats.stdout)
        except ValueError:
            pass
    return {}


def collect_tail(lang, name, entry):
    if not entry.get("cache_stats"):
        entry["cache_stats"] = fetch_cache_stats(name)
    log(f"{lang} cache stats: {entry['cache_stats']}")
    sweep_spec = {"method": "GET", "path": "/links/code-0001"}
    for attempt in range(2):
        if not container_running(name):
            log(f"WARNING {lang} container not running before sweep; restarting")
            cold_start(lang)
            time.sleep(0.5)
            reset_db()
            reset_cache()
        entry["sweep"] = []
        died = False
        for c in SWEEP:
            row = run_loadgen(lang, sweep_spec, c, "1s", "3s", name)
            errors = row["errors"]
            requests = row["requests"]
            row["error_rate"] = (
                None
                if row.get("invalid") or requests == 0
                else round(min(1.0, errors / requests), 4)
            )
            entry["sweep"].append({"concurrency": c, **row})
            _er_s = (
                f"{row['error_rate']:.3f}" if row.get("error_rate") is not None else "—"
            )
            log(
                f"{lang} sweep c={c:4} rps={row['rps']:9.1f} p95={row['p95_ms']:8.2f} "
                f"p99={row['p99_ms']:8.2f} errors={errors} err_rate={_er_s} "
                f"peak={row['peak_anon_mib']}MiB"
            )
            if not container_running(name):
                log(f"ERROR {lang} container died during sweep at c={c}")
                died = True
                break
        if died:
            continue
        entry["ramp"] = run_ramp(lang, name)
        if not container_running(name) and attempt == 0:
            log(f"ERROR {lang} container died during ramp; redoing sweep+ramp once")
            continue
        break


def main():
    only, langs_filter, rebuild, ramp_only = parse_args()
    expected_sum = prepare_fixtures()
    ensure_images(rebuild)
    start_infra()
    all_specs = [
        {"name": "db_read", "method": "GET", "path": "/links/code-0001"},
        {
            "name": "pg_types",
            "method": "GET",
            "path": "/pg-types",
            "expect_bytes": 17207,
        },
        {"name": "range_scan", "method": "GET", "path": "/range", "range_flow": True},
        {
            "name": "latency_floor",
            "method": "GET",
            "path": "/links/code-0001",
            "floor": True,
        },
        {
            "name": "static_file",
            "method": "GET",
            "path": "/static.bin",
            "expect_bytes": 262144,
        },
        {
            "name": "db_write",
            "method": "POST",
            "path": "/links",
            "body": '{"url":"https://example.com/new"}',
            "content_type": "application/json",
        },
        {"name": "auth", "method": "GET", "path": "/auth", "auth_flow": True},
        {
            "name": "upload",
            "method": "POST",
            "path": "/upload",
            "body_file": "upload-body.bin",
            "content_type": f"multipart/form-data; boundary={UPLOAD_BOUNDARY}",
        },
        {
            "name": "media",
            "method": "POST",
            "path": "/media",
            "body_file": "media-body.bin",
            "content_type": "application/octet-stream",
        },
        {
            "name": "media_read",
            "method": "GET",
            "path": "/media/read",
            "expect_bytes": 256 * 1024,
        },
        {"name": "stream", "method": "GET", "path": "/stream"},
        {
            "name": "large_json",
            "method": "GET",
            "path": "/large-json",
            "min_bytes": 120000,
        },
        {"name": "nested", "method": "GET", "path": "/nested", "min_bytes": 10000},
        {"name": "fortunes", "method": "GET", "path": "/fortunes"},
        {
            "name": "csv_import",
            "method": "POST",
            "path": "/csv-import",
            "body_file": "csv-body.bin",
            "content_type": f"multipart/form-data; boundary={UPLOAD_BOUNDARY}",
            "concurrency": 8,
        },
        {
            "name": "csv_export",
            "method": "GET",
            "path": "/csv-export",
            "expect_bytes": len(csv_bytes()),
        },
        {
            "name": "compression",
            "method": "GET",
            "path": "/large-json",
            "accept_encoding": "gzip",
            "expect_encoding": "gzip",
            "min_bytes": 1000,
        },
        {
            "name": "graphql",
            "method": "POST",
            "path": "/graphql",
            "body": '{"query":"{ link(code: \\"code-0042\\") { code url stats { clicks updatedAt link { code stats { clicks } } } } }"}',
            "content_type": "application/json",
            "min_bytes": 100,
        },
        {
            "name": "parse",
            "method": "POST",
            "path": "/parse",
            "body_file": "parse-body.json",
            "content_type": "application/json",
        },
        {"name": "aggregate", "method": "GET", "path": "/aggregate"},
        {"name": "cache_read", "method": "GET", "path": "/cache/code-0001"},
        {
            "name": "cache_mixed",
            "method": "GET",
            "path": "/cache/code-%04d",
            "keys": CACHE_KEYS,
            "hot_every": 2,
        },
        {"name": "qr", "method": "GET", "path": "/qr"},
        {
            "name": "password",
            "method": "POST",
            "path": "/password",
            "body": '{"password":"benchmark-password-2026"}',
            "content_type": "application/json",
        },
        {
            "name": "argon2",
            "method": "POST",
            "path": "/argon2",
            "body": '{"password":"benchmark-password-2026"}',
            "content_type": "application/json",
            "duration": "5s",
            "warmup": "2s",
        },
        {
            "name": "hash",
            "method": "POST",
            "path": "/hash",
            "body_file": "hash-1mib.bin",
            "content_type": "application/octet-stream",
        },
        {"name": "mixed", "method": "GET", "path": "", "mix": True},
        {"name": "pipeline20", "method": "GET", "path": "/queries?count=20"},
        {"name": "db_join", "method": "GET", "path": "/top-links"},
        {
            "name": "batch_write",
            "method": "POST",
            "path": "/batch-write",
            "body": '{"count":20}',
            "content_type": "application/json",
        },
        {"name": "transfer", "method": "POST", "path": "/transfer", "tx": True},
        {
            "name": "sse",
            "method": "GET",
            "path": "/events",
            "sse": True,
            "concurrency": 5000,
            "port_by_lang": {"cpp": 8001, "php": 8002, "java": 8003},
        },
        {
            "name": "ws",
            "method": "GET",
            "path": "/ws",
            "ws": True,
            "concurrency": 5000,
            "port_by_lang": {"php": 8001, "java": 8002},
        },
        {
            "name": "ws_broadcast",
            "method": "GET",
            "path": "/ws-broadcast",
            "ws_broadcast": True,
            "concurrency": 200,
            "port_by_lang": {"php": 8001, "java": 8002},
        },
        {
            "name": "grpc",
            "method": "GET",
            "path": "/",
            "grpc": True,
            "concurrency": 5000,
            "port_by_lang": {"cpp": 8002},
        },
        {
            "name": "grpc_unary",
            "method": "GET",
            "path": "/",
            "grpc_unary": True,
            "port_by_lang": {"cpp": 8002},
        },
        {
            "name": "grpc_client_stream",
            "method": "GET",
            "path": "/",
            "grpc_client_stream": True,
            "port_by_lang": {"cpp": 8002},
        },
        {
            "name": "delay",
            "method": "GET",
            "path": "/delay?ms=10",
            "concurrency": 1000,
        },
    ]
    spec_names = [s["name"] for s in all_specs]
    if only:
        bad = [n for n in only if n not in spec_names]
        if bad:
            raise SystemExit(f"unknown scenario: {', '.join(bad)}")
        run_specs = [s for s in all_specs if s["name"] in only]
    else:
        run_specs = all_specs
    if langs_filter:
        bad = [l for l in langs_filter if l not in LANGS]
        if bad:
            raise SystemExit(f"unknown lang: {', '.join(bad)}")
        ids = [l for l in LANGS if l in langs_filter]
    else:
        ids = LANGS
    partial = bool(only or langs_filter)
    raw_path = RESULTS / "raw.json"
    prev_raw = {}
    if raw_path.exists():
        try:
            prev_raw = json.loads(raw_path.read_text())
        except ValueError:
            prev_raw = {}
    raw = {
        "meta": {"date": time.strftime("%Y-%m-%d %H:%M:%S %Z"), "languages": LANGS},
        "languages": dict(prev_raw.get("languages", {})),
    }
    if ramp_only:
        for lang in ids:
            log(f"=== {lang} (ramp) ===")
            reset_db()
            reset_cache()
            name = HOST.format(lang=lang)
            cold_start(lang)
            time.sleep(0.5)
            old_entry = raw["languages"].get(lang)
            entry = (
                copy.deepcopy(old_entry)
                if old_entry is not None
                else {"endpoints": {}, "sweep": [], "cache_stats": {}}
            )
            entry["ramp"] = run_ramp(lang, name)
            raw["languages"][lang] = entry
            run(["docker", "rm", "-f", name])
        ids = []
    for lang in ids:
        log(f"=== {lang} ===")
        reset_db()
        reset_cache()
        name = HOST.format(lang=lang)
        ready_ms = cold_start(lang)
        time.sleep(0.5)
        idle = read_mem(name) or {"anon": 0, "total": 0}
        idle_anon = round(idle["anon"] / 1048576, 1)
        log(f"{lang}: ready in {ready_ms} ms, idle anon {idle_anon} MiB")
        old_entry = raw["languages"].get(lang)
        if only is not None and old_entry is not None:
            entry = copy.deepcopy(old_entry)
        else:
            entry = {
                "cold_start_ms": ready_ms,
                "idle_anon_mib": idle_anon,
                "endpoints": {},
                "sweep": [],
                "cache_stats": {},
            }
        for spec in run_specs:
            if spec["name"] in (
                "sse",
                "ws",
                "ws_broadcast",
                "grpc",
                "grpc_unary",
                "grpc_client_stream",
            ):
                # Fresh process for long-lived-connection scenarios: after
                # dozens of prior scenarios the aged process (heap/native
                # retention, wedged accept queues) collapses establishment
                # at 5000 simultaneous connects and zeroes these scenarios.
                run(["docker", "rm", "-f", name])
                cold_start(lang)
                time.sleep(0.5)
            cache_before = (
                fetch_cache_stats(name) if spec["name"] in CACHE_SCENARIOS else None
            )
            if not container_running(name):
                # App died between scenarios (e.g. OOM): fresh process
                # rather than measuring connection-refused fast-fail loops.
                log(
                    f"WARNING {lang} container not running before {spec['name']}; restarting"
                )
                cold_start(lang)
                time.sleep(0.5)
            runs = []
            for _ in range(LOADGEN_RUNS):
                if spec["name"] == "batch_write":
                    # Fresh table per run: growth across runs otherwise
                    # slows later runs (index bloat) and skews the median.
                    _trunc = subprocess.run(
                        [
                            "docker",
                            "exec",
                            PG,
                            "psql",
                            "-q",
                            "-U",
                            "bench",
                            "-d",
                            "bench",
                            "-c",
                            "TRUNCATE batch_items RESTART IDENTITY;",
                        ],
                        capture_output=True,
                        text=True,
                    )
                    if _trunc.returncode != 0:
                        log(
                            f"WARNING batch_items TRUNCATE failed rc={_trunc.returncode}: "
                            f"{_trunc.stderr.strip()[:200]}"
                        )
                runs.append(
                    run_loadgen(
                        lang, spec, CONCURRENCY, LOADGEN_WARMUP, LOADGEN_DURATION, name
                    )
                )
            _wedged = bool(runs) and all(
                (r.get("errors", 0) >= r.get("requests", 0) > 0)
                and (r.get("p50_ms") or 0) > 9000
                for r in runs
                if not r.get("invalid")
            )
            if not container_running(name) or _wedged:
                # App died or wedged (workers spinning, all requests hit
                # the 10s client timeout) during the scenario: discard
                # garbage runs and redo once on a fresh process.
                log(
                    f"ERROR {lang} {spec['name']}: container died/wedged during runs; redoing once"
                )
                cold_start(lang)
                time.sleep(0.5)
                runs = [
                    run_loadgen(
                        lang, spec, CONCURRENCY, LOADGEN_WARMUP, LOADGEN_DURATION, name
                    )
                    for _ in range(LOADGEN_RUNS)
                ]
            valid = [r for r in runs if not r.get("invalid")]
            _peaks = [
                r["peak_anon_mib"] for r in valid if r.get("peak_anon_mib") is not None
            ]
            if valid:
                med = {
                    "rps": statistics.median(r["rps"] for r in valid),
                    "p50_ms": statistics.median(r["p50_ms"] for r in valid),
                    "p95_ms": statistics.median(r["p95_ms"] for r in valid),
                    "p99_ms": statistics.median(r["p99_ms"] for r in valid),
                    "errors": sum(r["errors"] for r in runs),
                    "requests": sum(r["requests"] for r in runs),
                    "peak_anon_mib": max(_peaks) if _peaks else None,
                }
            else:
                log(f"ERROR {lang} {spec['name']}: all {len(runs)} runs invalid")
                med = {
                    "rps": 0.0,
                    "p50_ms": 0.0,
                    "p95_ms": 0.0,
                    "p99_ms": 0.0,
                    "errors": sum(r["errors"] for r in runs),
                    "requests": sum(r["requests"] for r in runs),
                    "peak_anon_mib": None,
                    "invalid": True,
                }
            for ck in (
                "cpu_ms_per_req",
                "cpu_cores",
                "cpu_util_pct",
                "cpu_rps_per_sec",
                "cpu_throttled_pct",
            ):
                vals = [r[ck] for r in valid if ck in r]
                if vals:
                    med[ck] = statistics.median(vals)
            entry["endpoints"][spec["name"]] = {"runs": runs, "median": med}
            if cache_before is not None:
                cache_after = fetch_cache_stats(name)
                bq = cache_before.get("db_queries")
                aq = cache_after.get("db_queries")
                if (
                    isinstance(bq, (int, float))
                    and isinstance(aq, (int, float))
                    and aq >= bq
                ):
                    entry["endpoints"][spec["name"]]["cache_db_queries"] = aq - bq
            if spec.get("mix"):
                routes = {}
                for rn in ("read", "cache", "write", "qr"):
                    routes[rn] = {
                        k: statistics.median(
                            [r[rn][k] for r in valid if rn in r and k in r[rn]] or [0]
                        )
                        for k in (
                            "requests",
                            "errors",
                            "mean_ms",
                            "p50_ms",
                            "p95_ms",
                            "p99_ms",
                        )
                    }
                entry["endpoints"][spec["name"]]["routes"] = routes
            if spec["name"] in POST_MEM_SCENARIOS:
                time.sleep(POST_MEM_WAIT)
                post = read_mem(name)
                if post:
                    entry["endpoints"][spec["name"]]["post_anon_mib"] = round(
                        post["anon"] / 1048576, 1
                    )
            _peak_s = (
                f"{med['peak_anon_mib']:.1f}"
                if med.get("peak_anon_mib") is not None
                else "—"
            )
            log(
                f"{lang} {spec['name']:10} rps={med['rps']:9.1f} p50={med['p50_ms']:7.2f} "
                f"p95={med['p95_ms']:7.2f} p99={med['p99_ms']:7.2f} err={med['errors']} "
                f"peak={_peak_s}MiB"
                + (
                    f" cpu={med['cpu_util_pct']:.0f}%({med['cpu_cores']:.2f}c,{med['cpu_ms_per_req']:.2f}ms/req)"
                    if "cpu_util_pct" in med
                    else ""
                )
                + (
                    f" post={entry['endpoints'][spec['name']]['post_anon_mib']:.1f}MiB"
                    if entry["endpoints"][spec["name"]].get("post_anon_mib") is not None
                    else ""
                )
            )
        if old_entry is None or only is None:
            # Fresh process for sweep/ramp: the long-lived-connection
            # scenarios (sse/ws/grpc) can wedge the scenario process's
            # accept queue, which would zero the sweep ladder. Capture
            # cumulative cache stats first: after the restart the counter
            # belongs to the fresh process and is meaningless.
            if not entry.get("cache_stats"):
                entry["cache_stats"] = fetch_cache_stats(name)
            run(["docker", "rm", "-f", name])
            cold_start(lang)
            time.sleep(0.5)
            reset_db()
            reset_cache()
            collect_tail(lang, name, entry)
        raw["languages"][lang] = entry
        (RESULTS / "raw.json").write_text(json.dumps(raw, indent=2))
        run(["docker", "rm", "-f", name])

    for entry in raw["languages"].values():
        eps = entry.get("endpoints", {})
        entry["endpoints"] = {k: v for k, v in eps.items() if k in spec_names}
    (RESULTS / "raw.json").write_text(json.dumps(raw, indent=2))
    sum_ids = [l for l in LANGS if l in raw["languages"]]

    def ep(lang, n):
        return raw["languages"].get(lang, {}).get("endpoints", {}).get(n)

    lines = [
        "# Real-world benchmark results",
        "",
        f"- date: {time.strftime('%Y-%m-%d %H:%M:%S %Z')}"
        + (" (partial)" if partial else ""),
        "- limits: app containers 2 vCPU / 512 MiB; Postgres 2 vCPU / 1 GiB; Redis 1 vCPU / 256 MiB; tools 2 vCPU / 512 MiB",
        f"- load generator: Go loadgen in `{TOOLS}` container on the same Docker network; c={CONCURRENCY}, warmup {LOADGEN_WARMUP}, measure {LOADGEN_DURATION}, median of {LOADGEN_RUNS} runs",
        f"- cold start: docker run -> first successful /health (poll via docker exec wget)",
        f"- parse expected checksum: {expected_sum}",
        "",
    ]
    lines.append("## Cold start and idle memory\n")
    lines.append("| lang | cold start, ms | idle anon, MiB |")
    lines.append("|---|---:|---:|")
    for lang in sum_ids:
        e = raw["languages"][lang]
        lines.append(
            f"| {lang} | {e.get('cold_start_ms', '—')} | {e.get('idle_anon_mib', '—')} |"
        )
    lines.append("\n## Throughput (RPS, median)\n")
    names = [s["name"] for s in all_specs]
    lines.append("| scenario | " + " | ".join(sum_ids) + " |")
    lines.append("|---|" + "---:|" * len(sum_ids))
    for n in names:
        cells = []
        for l in sum_ids:
            x = ep(l, n)
            cells.append(f"{x['median']['rps']:,.0f}".replace(",", " ") if x else "—")
        lines.append(f"| {n} | " + " | ".join(cells) + " |")
    spread_rows = []
    for l in sum_ids:
        per = []
        for n in names:
            x = ep(l, n)
            if not x:
                continue
            vals = [
                float(r["rps"])
                for r in x.get("runs", [])
                if r.get("rps") and not r.get("invalid")
            ]
            med_rps = x.get("median", {}).get("rps")
            if len(vals) >= 2 and med_rps:
                per.append(((max(vals) - min(vals)) / med_rps * 100.0, n))
        if per:
            spread_rows.append((l, statistics.median(p for p, _ in per), max(per)))
    if spread_rows:
        lines.append(
            "\n## Run-to-run spread, % of median ((max−min)/median over endpoint runs)\n"
        )
        lines.append("| lang | median spread, % | max spread, % (scenario) |")
        lines.append("|---|---:|---:|")
        for l, med_s, (mx, worst) in spread_rows:
            lines.append(f"| {l} | {med_s:.1f} | {mx:.1f} ({worst}) |")
    lines.append("\n## Latency p95 / p99 (ms)\n")
    lines.append("| scenario | " + " | ".join(sum_ids) + " |")
    lines.append("|---|" + "---:|" * len(sum_ids))
    for n in names:
        cells = []
        for l in sum_ids:
            x = ep(l, n)
            cells.append(
                f"{x['median']['p95_ms']:.2f} / {x['median']['p99_ms']:.2f}"
                if x
                else "—"
            )
        lines.append(f"| {n} | " + " | ".join(cells) + " |")
    lines.append("\n## Peak anonymous memory during scenario (MiB)\n")
    lines.append("| scenario | " + " | ".join(sum_ids) + " |")
    lines.append("|---|" + "---:|" * len(sum_ids))
    for n in names:
        cells = []
        for l in sum_ids:
            x = ep(l, n)
            _pk = x["median"].get("peak_anon_mib") if x else None
            cells.append(f"{_pk:.1f}" if _pk is not None else "—")
        lines.append(f"| {n} | " + " | ".join(cells) + " |")
    lines.append("\n## Cache stampede: GET /cache/code-0001 (TTL 100 ms)\n")
    lines.append("| lang | db_queries (all runs) | requests (sum of measured runs) |")
    lines.append("|---|---:|---:|")
    for l in sum_ids:
        e = raw["languages"][l]
        cr = ep(l, "cache_read")
        dbq = (
            e.get("endpoints", {}).get("cache_read", {}).get("cache_db_queries")
            if cr
            else None
        )
        if dbq is None:
            dbq = "—"
        reqs = f"{cr['median']['requests']:,}".replace(",", " ") if cr else "—"
        lines.append(f"| {l} | {dbq} | {reqs} |")
    if any(ep(l, "cache_mixed") for l in sum_ids):
        lines.append(
            f"\n## Cache mixed: 50% hot key (hits) / 50% {CACHE_KEYS} rotating keys (misses), TTL 100 ms\n"
        )
        lines.append(
            "| lang | db_queries (all runs) | requests (sum of measured runs) |"
        )
        lines.append("|---|---:|---:|")
        for l in sum_ids:
            e = raw["languages"][l]
            cm = ep(l, "cache_mixed")
            dbq = e.get("endpoints", {}).get("cache_mixed", {}).get("cache_db_queries")
            reqs = f"{cm['median']['requests']:,}".replace(",", " ") if cm else "—"
            lines.append(f"| {l} | {dbq if dbq is not None else '—'} | {reqs} |")
    lines.append(
        "\n> PHP: singleflight — распределённый Redis-lock (`SET NX PX` + polling) между 8 воркерами FrankenPHP; "
        "остальные 11 реализаций — in-process склейка. В `cache_read`/`cache_mixed` PHP измеряет дополнительный сетевой round-trip в Redis.\n"
    )
    if any(
        ep(l, "db_read") and "cpu_util_pct" in ep(l, "db_read")["median"]
        for l in sum_ids
    ):
        lines.append(
            "\n## CPU utilization and efficiency (median; % of 2 vCPU / cores / CPU ms per request)\n"
        )
        lines.append("| scenario | " + " | ".join(sum_ids) + " |")
        lines.append("|---|" + "---:|" * len(sum_ids))
        for n in names:
            cells = []
            for l in sum_ids:
                x = ep(l, n)
                m = x["median"] if x else {}
                if "cpu_util_pct" in m:
                    cells.append(
                        f"{m['cpu_util_pct']:.0f}% / {m['cpu_cores']:.2f}c / {m['cpu_ms_per_req']:.2f} ms"
                    )
                else:
                    cells.append("—")
            lines.append(f"| {n} | " + " | ".join(cells) + " |")
    lines.append(
        "\n## Mixed workload: 70% DB read, 15% cache read, 10% DB write, 5% QR (p50/p95/p99 — только DB read внутри микса)\n"
    )
    lines.append(
        "| lang | total RPS | db_read p99 isolated, ms | mixed read p99, ms | degradation | mixed read p50 / p95, ms | mixed cache p99, ms | mixed write p99, ms | mixed QR p99, ms |"
    )
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    for l in sum_ids:
        dr = ep(l, "db_read")
        mx = ep(l, "mixed")
        if not dr or not mx or "routes" not in mx:
            lines.append(f"| {l} | — | — | — | — | — | — | — | — |")
            continue
        iso = dr["median"]["p99_ms"]
        read = mx["routes"]["read"]
        ratio = read["p99_ms"] / iso if iso > 0 else 0
        lines.append(
            f"| {l} | {mx['median']['rps']:,.0f} | {iso:.2f} | {read['p99_ms']:.2f} | {ratio:.2f}× | "
            f"{read['p50_ms']:.2f} / {read['p95_ms']:.2f} | {mx['routes']['cache']['p99_ms']:.2f} | {mx['routes']['write']['p99_ms']:.2f} | {mx['routes']['qr']['p99_ms']:.2f} |".replace(
                ",", " "
            )
        )
    post_scenarios = [s["name"] for s in all_specs if s["name"] in POST_MEM_SCENARIOS]
    lines.append(
        "\n## Post-load anon memory (через 2 с после теста; post MiB / retention % от peak)\n"
    )
    lines.append("| scenario | " + " | ".join(sum_ids) + " |")
    lines.append("|---|" + "---:|" * len(sum_ids))
    for n in post_scenarios:
        cells = []
        for l in sum_ids:
            x = ep(l, n)
            if not x:
                cells.append("—")
                continue
            post = x.get("post_anon_mib")
            peak = x["median"]["peak_anon_mib"]
            if post is None:
                cells.append("—")
            elif not peak:
                cells.append(f"{post:.1f}")
            else:
                pct = post / peak * 100.0
                cells.append(f"{post:.1f} / {pct:.0f}%")
        lines.append(f"| {n} | " + " | ".join(cells) + " |")
    lines.append("\n## Concurrency sweep: GET /links/code-0001\n")
    lines.append("| concurrency | " + " | ".join(sum_ids) + " |")
    lines.append("|---|" + "---:|" * len(sum_ids))
    for c in SWEEP:
        cells = []
        for l in sum_ids:
            sw = raw["languages"][l].get("sweep") or []
            row = next((r for r in sw if r.get("concurrency") == c), None)
            if row is None:
                cells.append("—")
                continue
            _er = (
                f"{row['error_rate'] * 100:.1f}%"
                if row.get("error_rate") is not None
                else "—"
            )
            _pk2 = (
                f"{row['peak_anon_mib']:.0f} MiB"
                if row.get("peak_anon_mib") is not None
                else "—"
            )
            cells.append(
                f"{row['rps']:,.0f} rps / p99 {row['p99_ms']:.0f} ms / err {_er} / {_pk2}".replace(
                    ",", " "
                )
            )
        lines.append(f"| {c} | " + " | ".join(cells) + " |")
    if any(raw["languages"][l].get("ramp") for l in sum_ids):
        lines.append("\n## Step-load (SLA 100 ms): Max Clean RPS / Breaking Point\n")
        lines.append(
            "| lang | max clean RPS (p99 < 50 ms, 0 err) | breaking RPS (>1% err/SLA) | last availability, % | last p99, ms |"
        )
        lines.append("|---|---:|---:|---:|---:|")
        for l in sum_ids:
            rmp = raw["languages"][l].get("ramp") or {}
            steps = rmp.get("steps") or []
            last = steps[-1] if steps else {}
            lines.append(
                f"| {l} | {rmp.get('max_clean_rps', '—')} | {rmp.get('breaking_rps', '—')} | "
                f"{last.get('availability_pct', 0):.2f} | {last.get('p99_ms', 0):.2f} |"
            )
    summary = "\n".join(lines) + "\n"
    (RESULTS / "summary.md").write_text(summary)
    print(summary)
    _rp = subprocess.run(
        ["bun", "run", str(ROOT.parent / "report/src/main.tsx")],
        capture_output=True,
        text=True,
    )
    if _rp.returncode != 0:
        print(
            f"WARNING report generator failed rc={_rp.returncode}: {_rp.stderr[-500:]}"
        )
    log("done")


if __name__ == "__main__":
    main()
