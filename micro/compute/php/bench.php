<?php
declare(strict_types=1);
ini_set('memory_limit', '1024M');

require_once __DIR__ . '/math.php';
require_once __DIR__ . '/crypto.php';
require_once __DIR__ . '/text.php';
require_once __DIR__ . '/compression.php';
require_once __DIR__ . '/runtime.php';

function report(string $name, float $start, mixed $checksum, ?int $size = null): void
{
    report_ms($name, (hrtime(true) - $start) / 1e6, $checksum, $size);
}

function report_ms(string $name, float $ms, mixed $checksum, ?int $size = null): void
{
    $row = ["bench" => $name, "ms" => round($ms, 3), "checksum" => (string) $checksum];
    if ($size !== null) {
        $row["size"] = $size;
    }
    echo json_encode($row) . "\n";
}

$onlyEnv = getenv('MICRO_ONLY');
$only = ($onlyEnv !== false && $onlyEnv !== '')
    ? array_flip(array_filter(explode(',', $onlyEnv)))
    : [];
function want(string $name): bool
{
    global $only;
    return !$only || isset($only[$name]);
}

if (want("base64")) {
    base64Bench();
}

if (want("html")) {
    htmlBench();
}

if (want("hmac")) {
    hmacBench();
}

if (want("matmul")) {
    matmulBench();
}

if (want("aesgcm")) {
    aesGcmBench();
}

if (want("url")) {
    urlBench();
}

if (want("fib")) {
    $t = hrtime(true);
    report("fib", $t, fib(FIB_N));
}

if (want("sieve")) {
    $t = hrtime(true);
    report("sieve", $t, sieve(SIEVE_N));
}

if (want("hash") || want("sha256")) {
    $base = '';
    for ($i = 0; $i < 256; $i++) {
        $base .= chr(($i * 31 + 7) & 0xFF);
    }
    $buf = str_repeat($base, HASH_BYTES / 256);
    if (want("hash")) {
        $t = hrtime(true);
        $h = 2166136261;
        $len = strlen($buf);
        for ($p = 0; $p < HASH_PASSES; $p++) {
            for ($i = 0; $i < $len; $i++) {
                $h ^= ord($buf[$i]);
                $h = ($h * 16777619) & 0xFFFFFFFF;
            }
        }
        report("hash", $t, $h);
    }
    if (want("sha256")) {
        $t = hrtime(true);
        report("sha256", $t, hash('sha256', $buf));
    }
}

if (want("gzip")) {
    $pattern = "the quick brown fox jumps over the lazy dog 0123456789\n";
    $gzInp = substr(str_repeat($pattern, intdiv(GZIP_BYTES, strlen($pattern)) + 1), 0, GZIP_BYTES);
    $t = hrtime(true);
    [$acc, $size, $out] = gzipBench($gzInp);
    $ms = (hrtime(true) - $t) / 1e6;
    report_ms("gzip", $ms, fnv1a($out) . ":" . $acc, $size);
}

if (want("brotli")) {
    $pattern = "the quick brown fox jumps over the lazy dog 0123456789\n";
    $brInp = substr(str_repeat($pattern, intdiv(GZIP_BYTES, strlen($pattern)) + 1), 0, GZIP_BYTES);
    $t = hrtime(true);
    [$acc, $size, $out] = brotliBench($brInp);
    $ms = (hrtime(true) - $t) / 1e6;
    report_ms("brotli", $ms, fnv1a($out) . ":" . $acc, $size);
}

if (want("regex")) {
    $t = hrtime(true);
    report("regex", $t, regexBench());
}

if (want("sort")) {
    $t = hrtime(true);
    report("sort", $t, sortBench());
}

if (want("alloc")) {
    $t = hrtime(true);
    report("alloc", $t, allocBench());
}

if (want("json")) {
    $t = hrtime(true);
    report("json", $t, jsonBench());
}

if (want("msgpack")) {
    $mpPayload = json_decode(PAYLOAD, true, 512, JSON_THROW_ON_ERROR);
    $t = hrtime(true);
    report("msgpack", $t, msgpackBench($mpPayload));
}

if (want("spawn")) {
    $t = hrtime(true);
    report("spawn", $t, spawnBench());
}

if (want("datetime")) {
    $t = hrtime(true);
    report("datetime", $t, datetimeBench());
}

if (want("bigint")) {
    $t = hrtime(true);
    report("bigint", $t, bigintBench());
}

if (want("jsonschema")) {
    require_once __DIR__ . '/vendor/autoload.php';
    $t = hrtime(true);
    report("jsonschema", $t, jsonschemaBench());
}

if (want("dot")) {
    dotBench();
}
if (want("lru")) {
    lruBench();
}
if (want("ed25519")) {
    ed25519Bench();
}
if (want("ndjson")) {
    ndjsonBench($argv[1] ?? 'data/events.ndjson');
}
