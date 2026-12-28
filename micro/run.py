#!/usr/bin/env python3
"""Micro/CLI benchmark: Go, Rust, Kotlin, Node, Bun, Python, PHP (CPU workloads + hyperfine)."""

import json
import os
import shlex
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BIN = ROOT / "bin"
RESULTS = ROOT / "results"
PYTHON = (
    ROOT / ".venv/bin/python"
    if (ROOT / ".venv/bin/python").exists()
    else Path(sys.executable)
)
RUNS = int(os.environ.get("COMPUTE_RUNS", "5"))
BENCHES = [
    "fib",
    "sieve",
    "hash",
    "sha256",
    "gzip",
    "brotli",
    "regex",
    "sort",
    "alloc",
    "json",
    "msgpack",
    "spawn",
    "dot",
    "lru",
    "ed25519",
    "base64",
    "html",
    "hmac",
    "matmul",
    "aesgcm",
    "url",
    "ndjson",
    "datetime",
    "bigint",
    "jsonschema",
]
DATA = ROOT / "data/events.ndjson"
DOCKER = os.environ.get("MICRO_DOCKER", "") in ("1", "true", "yes")
LANG_REGISTRY = json.loads((ROOT.parent / "langs.json").read_text(encoding="utf-8"))[
    "langs"
]
CONTAINER_CMDS = {e["id"]: e["microCmd"] for e in LANG_REGISTRY}


def ensure_ndjson(path: Path, rows: int = 850_000) -> Path:
    services = ("auth-api", "billing-worker", "search-gateway", "media-ingest")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", buffering=1024 * 1024) as f:
            for i in range(rows):
                svc = services[i & 3]
                status = 503 if (i % 17 == 0) else (404 if (i % 11 == 0) else 200)
                ok = "false" if (status >= 500 or i % 13 == 0) else "true"
                lat = f"{(i % 2500) / 100:.2f}"
                f.write(
                    f'{{"id":{i},"service":"{svc}","status":{status},"latency_ms":{lat},"ok":{ok}}}\n'
                )
    return path


LANGS = [e["id"] for e in LANG_REGISTRY]
T0 = time.time()


def php_cmd():
    return [
        "php",
        "-d",
        "opcache.enable_cli=1",
        "-d",
        "opcache.jit=tracing",
        "-d",
        "opcache.jit_buffer_size=64M",
        ROOT / "compute/php/bench.php",
    ]


def compute_impls():
    data = str(DATA)
    return [
        ("go", [BIN / "compute_go", data]),
        ("rust", [ROOT / "compute/rust/target/release/rust_compute", data]),
        (
            "kotlin",
            [
                "java",
                "-cp",
                f"{ROOT / 'compute/kotlin/target/bench.jar'}:{ROOT / 'compute/kotlin/target/lib/*'}",
                "MainKt",
                data,
            ],
        ),
        ("node", ["node", ROOT / "compute/node/bench.ts", data]),
        ("bun", ["bun", ROOT / "compute/bun/bench.ts", data]),
        ("bun-aot", [BIN / "bun-aot", data]),
        (
            "deno",
            [
                "deno",
                "run",
                "--allow-read",
                "--allow-env",
                ROOT / "compute/deno/bench.ts",
                data,
            ],
        ),
        ("elixir", ["elixir", ROOT / "compute/elixir/bench.exs", data]),
        ("python", [PYTHON, ROOT / "compute/python/bench.py", data]),
        ("php", php_cmd() + [data]),
        ("csharp", ["dotnet", BIN / "csharp/bench.dll", data]),
        (
            "java",
            [
                "java",
                "-cp",
                f"{ROOT / 'compute/java/target/bench.jar'}:{ROOT / 'compute/java/target/lib/*'}",
                "Bench",
                data,
            ],
        ),
        ("cpp", [BIN / "cpp/bench_cpp", data]),
        ("dart", [BIN / "dart-bench", data]),
        ("ruby", ["ruby", "--yjit", ROOT / "compute/ruby/bench.rb", data]),
        ("swift", [BIN / "swift-bench", data]),
    ]


def log(msg):
    print(f"[{time.time() - T0:6.1f}s] {msg}", file=sys.stderr, flush=True)


def sh(cmd, cwd=ROOT, env=None):
    full_env = {**os.environ, **env} if env else None
    proc = subprocess.run(
        [str(x) for x in cmd],
        cwd=cwd,
        capture_output=True,
        text=True,
        env=full_env,
    )
    if proc.returncode != 0:
        sys.stderr.write(proc.stdout[-4000:])
        sys.stderr.write(proc.stderr[-4000:])
        raise SystemExit(f"command failed: {' '.join(str(x) for x in cmd)}")
    return proc.stdout


def docker_prefix(lang, env=None, extra_volumes=()):
    args = ["docker", "run", "--rm", "-v", f"{DATA}:/data/events.ndjson:ro"]
    if hasattr(os, "getuid"):
        args += ["--user", f"{os.getuid()}:{os.getgid()}"]
    for host, guest in extra_volumes:
        args += ["-v", f"{host}:{guest}"]
    if env:
        for key, value in env.items():
            args += ["-e", f"{key}={value}"]
    return args + [f"micro-{lang}"]


def run_command(lang, env=None):
    if DOCKER:
        return docker_prefix(lang, env) + CONTAINER_CMDS[lang]
    return dict(compute_impls())[lang]


def build_docker(only_langs=None, rebuild=False):
    if not shutil.which("docker"):
        raise SystemExit("docker not found")
    langs = [l for l in LANGS if not only_langs or l in only_langs]
    for lang in langs:
        log(f"build: docker image micro-{lang}")
        cmd = [
            "docker",
            "build",
            "-f",
            str(ROOT / "Dockerfile"),
            "--target",
            lang,
            "-t",
            f"micro-{lang}",
        ]
        if rebuild:
            cmd.append("--no-cache")
        cmd.append(str(ROOT))
        sh(cmd, cwd=ROOT)


def build(only_langs=None, rebuild=False):
    RESULTS.mkdir(exist_ok=True)
    ensure_ndjson(DATA)
    if DOCKER:
        BIN.mkdir(exist_ok=True)
        build_docker(only_langs, rebuild)
        log("build: done")
        return
    BIN.mkdir(exist_ok=True)
    if not only_langs or "bun-aot" in only_langs:
        if not shutil.which("bun"):
            raise SystemExit("bun not found (use --docker for Bun AOT)")
        log("build: bun-aot compute")
        sh(
            [
                "bun",
                "compile",
                "--trim",
                "--no-compile-function-source",
                "--obfuscate",
                str(ROOT / "compute/bun/bench.ts"),
                "--outfile",
                str(BIN / "bun-aot"),
            ],
            cwd=ROOT,
        )
    if not (ROOT / "compute/go/go.sum").exists():
        sh(["go", "mod", "tidy"], cwd=ROOT / "compute/go")
    log("build: go compute")
    sh(["go", "build", "-o", BIN / "compute_go", "."], cwd=ROOT / "compute/go")
    log("build: rust compute")
    sh(
        [
            "cargo",
            "build",
            "--release",
            "--quiet",
            "--manifest-path",
            ROOT / "compute/rust/Cargo.toml",
        ]
    )
    log("build: csharp compute")
    if not shutil.which("dotnet"):
        raise SystemExit("dotnet not found (use --docker for C#)")
    sh(
        [
            "dotnet",
            "publish",
            "-c",
            "Release",
            "-o",
            str(BIN / "csharp"),
            str(ROOT / "compute/csharp/bench.csproj"),
        ],
        cwd=ROOT,
    )
    log("build: java compute")
    if not shutil.which("mvn"):
        raise SystemExit("mvn not found (use --docker for Java)")
    sh(["mvn", "-q", "-B", "-DskipTests", "package"], cwd=ROOT / "compute/java")
    log("build: kotlin compute")
    if not shutil.which("mvn"):
        raise SystemExit("mvn not found (use --docker for Kotlin)")
    sh(["mvn", "-q", "-B", "-DskipTests", "package"], cwd=ROOT / "compute/kotlin")
    log("build: cpp compute")
    cpp_bin = BIN / "cpp" / "bench_cpp"
    cpp_bin.parent.mkdir(parents=True, exist_ok=True)
    cpp_srcs = [str(p) for p in sorted((ROOT / "compute/cpp").glob("*.cpp"))]
    cpp_args = [
        "g++",
        "-std=c++20",
        "-O3",
        "-march=native",
        "-DNDEBUG",
        *cpp_srcs,
        "-o",
        str(cpp_bin),
        "-lssl",
        "-lcrypto",
        "-lz",
        "-lbrotlienc",
        "-lbrotlidec",
        "-lpcre2-8",
        "-pthread",
    ]
    if sys.platform == "darwin":
        cpp_args = [
            "g++",
            "-std=c++20",
            "-O3",
            "-march=native",
            "-DNDEBUG",
            "-I/opt/homebrew/include",
            "-L/opt/homebrew/lib",
            *cpp_srcs,
            "-o",
            str(cpp_bin),
            "-lssl",
            "-lcrypto",
            "-lz",
            "-lbrotlienc",
            "-lbrotlidec",
            "-lpcre2-8",
            "-pthread",
        ]
    sh(cpp_args, cwd=ROOT)
    if not only_langs or "dart" in only_langs:
        if not shutil.which("dart"):
            raise SystemExit("dart not found (use --docker for Dart)")
        log("build: dart compute (AOT)")
        sh(["dart", "pub", "get"], cwd=ROOT / "compute/dart")
        sh(
            [
                "dart",
                "compile",
                "exe",
                "bench.dart",
                "-o",
                str(BIN / "dart-bench"),
            ],
            cwd=ROOT / "compute/dart",
        )
    if not only_langs or "ruby" in only_langs:
        if not shutil.which("ruby"):
            raise SystemExit("ruby not found (use --docker for Ruby)")
        log("build: ruby compute")
        sh(["bundle", "install", "--quiet"], cwd=ROOT / "compute/ruby")
    if not only_langs or "swift" in only_langs:
        if not shutil.which("swift"):
            raise SystemExit("swift not found (use --docker for Swift)")
        log("build: swift compute (release)")
        sh(
            ["swift", "build", "-c", "release", "--product", "Bench"],
            cwd=ROOT / "compute/swift",
        )
        sh(
            [
                "cp",
                str(ROOT / "compute/swift/.build/release/Bench"),
                str(BIN / "swift-bench"),
            ]
        )
    log("build: done")


def parse_rows(text):
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("{"):
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict) or "bench" not in row or "checksum" not in row:
            continue
        try:
            ms = float(row.get("ms"))
        except (TypeError, ValueError):
            continue
        if not (ms > 0):
            continue
        rows.append(row)
    return rows


def compute_bench(only_benches=None, only_langs=None):
    env = {"MICRO_ONLY": ",".join(only_benches)} if only_benches else None
    impls = [
        (lang, run_command(lang, env))
        for lang in LANGS
        if not only_langs or lang in only_langs
    ]
    raw, samples, checksums = {}, {}, {}
    for lang, cmd in impls:
        log(f"compute: {lang} warmup" + (" (docker)" if DOCKER else ""))
        sh(cmd, env=None if DOCKER else env)
        raw[lang] = []
        for i in range(RUNS):
            log(f"compute: {lang} run {i + 1}/{RUNS}")
            rows = parse_rows(sh(cmd, env=None if DOCKER else env))
            if only_benches:
                rows = [r for r in rows if r["bench"] in only_benches]
            if not rows:
                raise SystemExit(f"no output from {lang}")
            raw[lang].append(rows)
            for row in rows:
                key = f"{lang}:{row['bench']}"
                samples.setdefault(key, []).append(float(row["ms"]))
                checksums.setdefault(key, set()).add(str(row["checksum"]))
    for bench in only_benches or BENCHES:
        present = [
            checksums[f"{lang}:{bench}"]
            for lang in (only_langs or LANGS)
            if f"{lang}:{bench}" in checksums
        ]
        values = set().union(*present) if present else set()
        if any(len(v) != 1 for v in present):
            raise SystemExit(f"checksum mismatch within lang: {bench} {checksums}")
        if len(present) > 1 and len(values) != 1:
            raise SystemExit(f"checksum mismatch across langs: {bench} {checksums}")
    return raw, samples


def hyperfine_by_bench(only_langs=None, rebuild=False):
    """Per-bench hyperfine: wall/CPU/RSS for each bench via MICRO_ONLY."""
    if not DOCKER and not shutil.which("hyperfine"):
        print("hyperfine not found; skipping", file=sys.stderr)
        return None
    if DOCKER:
        BIN.mkdir(exist_ok=True)
        build_docker(only_langs, rebuild)
    else:
        build(only_langs, rebuild)
    langs = [l for l in LANGS if not only_langs or l in only_langs]
    out = {}
    for lang in langs:
        out[lang] = {}
        for bench in BENCHES:
            tmp = RESULTS / f"hfbb-{lang}-{bench}.json"
            hf_args = [
                "hyperfine",
                "--warmup",
                "1",
                "--runs",
                "3",
                "--metrics",
                "time_wall_clock,time_cpu,memory_peak_resident",
                "--export-json",
                str(tmp) if not DOCKER else f"/results/{tmp.name}",
                "--command-name",
                bench,
            ]
            env = None
            if DOCKER:
                cmd_str = shlex.join(CONTAINER_CMDS[lang])
                args = (
                    docker_prefix(
                        lang,
                        {"MICRO_ONLY": bench},
                        extra_volumes=[(RESULTS, "/results")],
                    )
                    + hf_args
                    + [cmd_str]
                )
            else:
                cmd_str = shlex.join([str(x) for x in dict(compute_impls())[lang]])
                args = hf_args + [cmd_str]
                env = {**os.environ, "MICRO_ONLY": bench}
            log(f"hfbb: {lang}:{bench}")
            proc = subprocess.run(args, cwd=ROOT, stdin=subprocess.DEVNULL, env=env)
            if proc.returncode != 0:
                raise SystemExit(f"hyperfine-by-bench failed for {lang}:{bench}")
            summary = json.loads(tmp.read_text())["results"][0]["summary"]
            out[lang][bench] = {
                "wall_s": summary["time_wall_clock"]["mean"],
                "cpu_s": summary["time_cpu"]["mean"],
                "rss_mib": summary["memory_peak_resident"]["mean"] / 1048576,
            }
            tmp.unlink(missing_ok=True)
    return out


def hyperfine_bench(only_langs=None):
    if not DOCKER and not shutil.which("hyperfine"):
        print("hyperfine not found; skipping", file=sys.stderr)
        return None
    langs = [l for l in LANGS if not only_langs or l in only_langs]
    results = []
    for lang in langs:
        out = RESULTS / f"hyperfine-{lang}.json"
        hf_args = [
            "hyperfine",
            "--warmup",
            "1",
            "--runs",
            str(RUNS),
            "--metrics",
            "time_wall_clock,time_cpu,memory_peak_resident",
            "--export-json",
            str(out) if not DOCKER else f"/results/{out.name}",
            "--command-name",
            lang,
        ]
        if DOCKER:
            cmd_str = shlex.join(CONTAINER_CMDS[lang])
            args = (
                docker_prefix(lang, None, extra_volumes=[(RESULTS, "/results")])
                + hf_args
                + [cmd_str]
            )
            log(f"hyperfine: {lang} (docker)")
        else:
            cmd_str = shlex.join([str(x) for x in dict(compute_impls())[lang]])
            args = hf_args + [cmd_str]
            log(f"hyperfine: {lang}")
        proc = subprocess.run(args, cwd=ROOT, stdin=subprocess.DEVNULL)
        if proc.returncode != 0:
            raise SystemExit(f"hyperfine failed for {lang}")
        results.extend(json.loads(out.read_text()).get("results", []))
    prev = []
    prev_path = RESULTS / "hyperfine.json"
    if prev_path.exists():
        try:
            prev = json.loads(prev_path.read_text()).get("results", [])
        except ValueError:
            prev = []
    rerun = set(langs)
    combined = {
        "results": [
            x for x in prev if x.get("name") not in rerun and x.get("name") in LANGS
        ]
        + results
    }
    (RESULTS / "hyperfine.json").write_text(json.dumps(combined, indent=2))
    return combined


def hyperfine_by_lang(hf):
    out = {}
    for item in (hf or {}).get("results", []):
        name = item.get("name") or str(item.get("command", "")).split()[0]
        if name in LANGS:
            out[name] = item
    return out


def write_summary(raw):
    compute_median = raw["compute"]["median_ms"]
    lines = [
        "# Micro/CLI benchmark results",
        "",
        f"- date: {raw['meta']['date']}",
        f"- mode: {'docker (linux containers)' if raw['meta'].get('docker') else 'local host'}",
        f"- compute: median of {RUNS} runs, ms (lower is better)",
        "",
        "| bench | " + " | ".join(LANGS) + " |",
        "|---|" + "---:|" * len(LANGS),
    ]
    for bench in BENCHES:
        cells = []
        for lang in LANGS:
            v = compute_median.get(f"{lang}:{bench}")
            cells.append(f"{v:.1f}" if v is not None else "—")
        lines.append(f"| {bench} | " + " | ".join(cells) + " |")
    compute_raw = raw.get("compute", {}).get("raw", {})
    spread_rows = []
    n_runs = 0
    for lang in LANGS:
        runs = compute_raw.get(lang) or []
        n_runs = max(n_runs, len(runs))
        per = []
        for bench in BENCHES:
            vals = [
                float(row["ms"])
                for run in runs
                for row in run
                if row.get("bench") == bench and float(row.get("ms", 0)) > 0
            ]
            if len(vals) >= 2:
                m = statistics.median(vals)
                per.append(((max(vals) - min(vals)) / m * 100.0, bench))
        if per:
            spread_rows.append((lang, statistics.median(x for x, _ in per), max(per)))
    if spread_rows:
        lines += [
            "",
            f"## Run-to-run spread, % of median ((max−min)/median over {n_runs} runs)",
            "",
            "| lang | median spread, % | max spread, % (bench) |",
            "|---|---:|---:|",
        ]
        for lang, med_s, (mx, worst) in spread_rows:
            lines.append(f"| {lang} | {med_s:.1f} | {mx:.1f} ({worst}) |")
    by_lang = hyperfine_by_lang(raw.get("hyperfine"))
    if by_lang:
        lines += [
            "",
            "## Process-level (hyperfine, whole compute suite)",
            "",
            "| lang | wall mean, s | stddev | CPU mean, s | peak RSS, MiB |",
            "|---|---:|---:|---:|---:|",
        ]
        for lang in LANGS:
            item = by_lang.get(lang)
            if not item:
                continue
            s = item.get("summary", {})
            cpu = s.get("time_cpu", {})
            ms = item.get("measurements", [])
            walls = [
                m.get("time_wall_clock", {}).get("value")
                for m in ms
                if m.get("time_wall_clock")
            ]
            wall_mean = statistics.mean(walls) if walls else 0.0
            wall_sd = statistics.pstdev(walls) if len(walls) > 1 else 0.0
            rsss = [
                m.get("memory_peak_resident", {}).get("value")
                for m in ms
                if m.get("memory_peak_resident")
            ]
            rss_peak = max(rsss) if rsss else 0
            lines.append(
                f"| {lang} | {wall_mean:.3f} | {wall_sd:.3f} | "
                f"{cpu.get('mean', 0):.3f} | {rss_peak / 1048576:.1f} |"
            )
    summary = "\n".join(lines) + "\n"
    (RESULTS / "summary.md").write_text(summary)
    print(summary)


def parse_args():
    only = langs = None
    force_hf = False
    hfbb = False
    docker = DOCKER
    rebuild = False
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--hyperfine":
            force_hf = True
        elif a == "--hyperfine-by-bench":
            hfbb = True
        elif a == "--docker":
            docker = True
        elif a == "--local":
            docker = False
        elif a == "--rebuild":
            rebuild = True
        elif a in ("--only", "--langs"):
            i += 1
            if i >= len(args):
                raise SystemExit(f"{a} needs a value")
            val = args[i]
            bucket = [x for x in val.split(",") if x]
            if a == "--only":
                only = bucket
            else:
                langs = bucket
        elif a.startswith("--only="):
            only = [x for x in a.split("=", 1)[1].split(",") if x]
        elif a.startswith("--langs="):
            langs = [x for x in a.split("=", 1)[1].split(",") if x]
        else:
            raise SystemExit(f"unknown argument: {a}")
        i += 1
    return only, langs, force_hf, docker, rebuild, hfbb


def merge_runs(old_runs, new_runs):
    old_runs = old_runs or []
    new_runs = new_runs or []
    merged_all = []
    for i in range(max(len(old_runs), len(new_runs))):
        old_by = {r["bench"]: r for r in old_runs[i]} if i < len(old_runs) else {}
        new_by = {r["bench"]: r for r in new_runs[i]} if i < len(new_runs) else {}
        merged = []
        seen = set()
        for b, row in old_by.items():
            merged.append(new_by.get(b, row))
            seen.add(b)
        for b, row in new_by.items():
            if b not in seen:
                merged.append(row)
        merged_all.append(merged)
    return merged_all


def main():
    global DOCKER
    only, langs_filter, force_hf, docker, rebuild, hfbb = parse_args()
    DOCKER = docker
    if hfbb:
        if langs_filter:
            bad = [l for l in langs_filter if l not in LANGS]
            if bad:
                raise SystemExit(f"unknown lang: {', '.join(bad)}")
        RESULTS.mkdir(exist_ok=True)
        ensure_ndjson(DATA)
        res = hyperfine_by_bench(langs_filter, rebuild)
        raw_path = RESULTS / "raw.json"
        prev = {}
        if raw_path.exists():
            try:
                prev = json.loads(raw_path.read_text())
            except ValueError:
                prev = {}
        merged = dict(prev.get("hyperfine_by_bench") or {})
        for lang, benches in (res or {}).items():
            merged[lang] = benches
        prev["hyperfine_by_bench"] = merged
        raw_path.write_text(json.dumps(prev, indent=2))
        if shutil.which("bun"):
            _rp = subprocess.run(
                ["bun", "run", str(ROOT.parent / "report/src/main.tsx")],
                capture_output=True,
                text=True,
            )
            if _rp.returncode != 0:
                print(
                    f"WARNING report generator failed rc={_rp.returncode}: {_rp.stderr[-500:]}",
                    file=sys.stderr,
                )
        log("hyperfine-by-bench done")
        return
    if only:
        bad = [b for b in only if b not in BENCHES]
        if bad:
            raise SystemExit(f"unknown bench: {', '.join(bad)}")
    if langs_filter:
        bad = [l for l in langs_filter if l not in LANGS]
        if bad:
            raise SystemExit(f"unknown lang: {', '.join(bad)}")
    partial = bool(only or langs_filter)
    build(langs_filter, rebuild)
    raw_path = RESULTS / "raw.json"
    prev = {}
    if raw_path.exists():
        try:
            prev = json.loads(raw_path.read_text())
        except ValueError:
            prev = {}
    compute_raw = {
        l: v
        for l, v in dict(prev.get("compute", {}).get("raw", {})).items()
        if l in LANGS
    }
    new_raw, _ = compute_bench(only, langs_filter)
    for lang, runs in new_raw.items():
        compute_raw[lang] = merge_runs(compute_raw.get(lang), runs)
    samples = {}
    for lang, runs in compute_raw.items():
        if lang not in LANGS:
            continue
        for run in runs:
            for row in run:
                try:
                    _ms = float(row.get("ms"))
                except (TypeError, ValueError):
                    continue
                if _ms > 0:
                    samples.setdefault(f"{lang}:{row['bench']}", []).append(_ms)
    compute_median = {k: statistics.median(v) for k, v in samples.items()}
    if not partial or force_hf:
        hf = hyperfine_bench(langs_filter if partial else None)
        if hf is None:
            hf = prev.get("hyperfine")
            if hf is None and (RESULTS / "hyperfine.json").exists():
                hf = json.loads((RESULTS / "hyperfine.json").read_text())
    else:
        hf = prev.get("hyperfine")
        if hf is None and (RESULTS / "hyperfine.json").exists():
            hf = json.loads((RESULTS / "hyperfine.json").read_text())
    raw = {
        "meta": {
            "date": time.strftime("%Y-%m-%d %H:%M:%S %Z"),
            "partial": not all(
                f"{l}:{b}" in compute_median for l in LANGS for b in BENCHES
            ),
            "docker": DOCKER,
        },
        "compute": {"raw": compute_raw, "median_ms": compute_median},
        "hyperfine": hf,
    }
    raw_path.write_text(json.dumps(raw, indent=2))
    write_summary(raw)
    if not shutil.which("bun"):
        print("WARNING bun not found; skipping report generation", file=sys.stderr)
    else:
        _rp = subprocess.run(
            ["bun", "run", str(ROOT.parent / "report/src/main.tsx")],
            capture_output=True,
            text=True,
        )
        if _rp.returncode != 0:
            print(
                f"WARNING report generator failed rc={_rp.returncode}: {_rp.stderr[-500:]}",
                file=sys.stderr,
            )
    log("done")


if __name__ == "__main__":
    main()
