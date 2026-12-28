import base64
import json
import re
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit, parse_qsl

import msgpack

from bench import report
from crypto import fnv1a

JSON_ITERS = 100_000
REGEX_ITERS = 100_000
MSGPACK_ITERS = 200_000

PAYLOAD = '{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}'
MP_PAYLOAD = json.loads(PAYLOAD)
REGEX_PATTERN = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
JSON_SCHEMA_DOC = '{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}'
REGEX_INPUTS = [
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
]

URL_TARGETS = [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
]
FORM_BODIES = [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
]


def regex_bench():
    matches = 0
    for _ in range(REGEX_ITERS):
        for s in REGEX_INPUTS:
            if REGEX_PATTERN.match(s):
                matches += 1
    return matches


def json_bench():
    acc = 0
    loads = json.loads
    dumps = json.dumps
    for _ in range(JSON_ITERS):
        v = loads(PAYLOAD)
        s = dumps(v, separators=(",", ":"))
        acc += len(s) + v["meta"]["level"]
    return acc


def msgpack_bench():
    seed = msgpack.packb(MP_PAYLOAD, use_bin_type=True)
    acc = 0
    for _ in range(MSGPACK_ITERS):
        v = msgpack.unpackb(seed, raw=False)
        b = msgpack.packb(v, use_bin_type=True)
        acc += len(b) + v["id"] + v["meta"]["level"] + sum(v["values"])
    return acc


def ndjson_bench(path):
    matched = 0
    id_sum = 0
    lat_sum = 0
    start = time.perf_counter()
    with open(path, "rb") as f:
        for line in f:
            ev = json.loads(line)
            if ev["ok"] is True and ev["status"] < 500:
                matched += 1
                id_sum += ev["id"]
                lat_sum += int(ev["latency_ms"] * 100 + 0.5)
    report("ndjson", start, f"{matched}:{id_sum}:{lat_sum}")


def base64_bench():
    buf = bytes((i * 31 + 7) & 0xFF for i in range(65536))
    acc = 0
    start = time.perf_counter()
    for _ in range(200):
        enc = base64.b64encode(buf)
        dec = base64.b64decode(enc)
        if dec != buf:
            raise RuntimeError("base64 failed")
        acc += len(enc) + enc[0] + enc[-1] + dec[0] + dec[-1]
    report("base64", start, acc)


def html_bench():
    pattern = bytes(
        [
            97,
            98,
            60,
            38,
            62,
            34,
            39,
            32,
            10,
            208,
            159,
            209,
            128,
            208,
            184,
            208,
            178,
            208,
            181,
            209,
            130,
            240,
            159,
            154,
            128,
            32,
            32,
            32,
            32,
            32,
            32,
            32,
        ]
    )
    inp = pattern * 2048
    escaped = b""
    start = time.perf_counter()
    for _ in range(1000):
        inp.decode("utf-8")
        escaped = (
            inp.replace(b"&", b"&amp;")
            .replace(b"<", b"&lt;")
            .replace(b">", b"&gt;")
            .replace(b'"', b"&quot;")
            .replace(b"'", b"&#39;")
        )
    report("html", start, fnv1a(escaped, 1))


def url_bench():
    total = 0
    start = time.perf_counter()
    for _ in range(2000):
        for target in URL_TARGETS:
            u = urlsplit(target)
            total += len(u.scheme) + len(u.hostname) + u.port + len(u.path)
            for k, v in parse_qsl(u.query, keep_blank_values=True):
                total += len(k.encode("utf-8")) + len(v.encode("utf-8"))
        for form in FORM_BODIES:
            for k, v in parse_qsl(form, keep_blank_values=True):
                total += len(k.encode("utf-8")) + len(v.encode("utf-8"))
    report("url", start, total)


def datetime_bench():
    acc = 0
    for i in range(10000):
        epoch = 1700000000 + i * 10007
        s = datetime.fromtimestamp(epoch, tz=timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        t = datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        acc += int(t.timestamp())
    return acc


def jsonschema_bench():
    from jsonschema import Draft202012Validator

    validator = Draft202012Validator(json.loads(JSON_SCHEMA_DOC))
    is_valid = validator.is_valid
    valid = 0
    for i in range(2000):
        doc = {
            "id": i,
            "name": f"user-{i}",
            "score": i % 101,
            "tags": [f"t{i % 7}"],
            "child": {"flag": i % 2 == 0},
        }
        m = i % 5
        if m == 1:
            doc["score"] = 150
        elif m == 2:
            doc["name"] = "BAD NAME"
        elif m == 3:
            del doc["tags"]
        elif m == 4:
            doc["child"] = {"flag": "yes"}
        if is_valid(doc):
            valid += 1
    return valid
