<?php
declare(strict_types=1);

use Opis\JsonSchema\Validator;

const JSON_ITERS = 100000;
const REGEX_ITERS = 100000;
const MSGPACK_ITERS = 200000;
const BASE64_BYTES = 65536;
const BASE64_ITERS = 200;
const HTML_BYTES = 65536;
const HTML_ITERS = 1000;
const URL_ITERS = 2000;
const URL_TARGETS = [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
];
const FORM_BODIES = [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
];

const PAYLOAD = '{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}';
const JSON_SCHEMA_DOC = '{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}';
const REGEX_PATTERN = '~^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$~';

$REGEX_INPUTS = [
    "alice@example.com", "bob.smith+tag@sub.example.co.uk", "not-an-email",
    "user@localhost", "USER@EXAMPLE.COM", "a@b.cd", "a@b.c",
    "first.last@domain.io", "first..last@domain.io", "user@domain..com",
    "user@-domain.com", "test_123@example.org", "test@sub-domain.example.com",
    " space@example.com", "user@example.com ", "plainaddress",
];

function regexBench(): int
{
    global $REGEX_INPUTS;
    $matches = 0;
    for ($i = 0; $i < REGEX_ITERS; $i++) {
        foreach ($REGEX_INPUTS as $s) {
            if (preg_match(REGEX_PATTERN, $s) === 1) {
                $matches++;
            }
        }
    }
    return $matches;
}

function jsonBench(): int
{
    $acc = 0;
    for ($i = 0; $i < JSON_ITERS; $i++) {
        $v = json_decode(PAYLOAD);
        $s = json_encode($v);
        $acc += strlen($s) + $v->meta->level;
    }
    return $acc;
}

function mpUint(int $n): string
{
    if ($n < 128) {
        return chr($n);
    }
    if ($n < 256) {
        return "\xcc" . chr($n);
    }
    if ($n < 65536) {
        return "\xcd" . pack("n", $n);
    }
    if ($n < 4294967296) {
        return "\xce" . pack("N", $n);
    }
    return "\xcf" . pack("J", $n);
}

function msgpackBench(array $payload): int
{
    $seed = msgpack_pack($payload);
    $acc = 0;
    for ($i = 0; $i < MSGPACK_ITERS; $i++) {
        $v = msgpack_unpack($seed);
        $b = msgpack_pack($v);
        $acc += strlen($b) + $v['id'] + $v['meta']['level'] + array_sum($v['values']);
    }
    return $acc;
}

function ndjsonBench(string $path): string
{
    $fp = fopen($path, 'rb');
    if ($fp === false) {
        throw new RuntimeException('cannot open ' . $path);
    }
    $matched = 0;
    $idSum = 0;
    $latSum = 0;
    $t = hrtime(true);
    while (($line = fgets($fp)) !== false) {
        $ev = json_decode($line, true);
        if ($ev['ok'] === true && $ev['status'] < 500) {
            $matched++;
            $idSum += $ev['id'];
            $latSum += (int) round($ev['latency_ms'] * 100);
        }
    }
    fclose($fp);
    $cs = $matched . ':' . $idSum . ':' . $latSum;
    report("ndjson", $t, $cs);
    return $cs;
}

function base64Bench(): void
{
    $buf = '';
    for ($i = 0; $i < BASE64_BYTES; $i++) {
        $buf .= chr(($i * 31 + 7) & 0xFF);
    }
    $acc = 0;
    $t = hrtime(true);
    for ($it = 0; $it < BASE64_ITERS; $it++) {
        $enc = base64_encode($buf);
        $dec = base64_decode($enc, true);
        if ($dec === false || strlen($dec) !== strlen($buf) || $dec[0] !== $buf[0] || $dec[strlen($buf) - 1] !== $buf[strlen($buf) - 1]) {
            throw new RuntimeException('base64 failed');
        }
        $acc += strlen($enc) + ord($enc[0]) + ord($enc[strlen($enc) - 1]) + ord($dec[0]) + ord($dec[strlen($dec) - 1]);
    }
    report("base64", $t, $acc);
}

function htmlBench(): void
{
    $pattern = '';
    foreach ([97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178, 208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32] as $b) {
        $pattern .= chr($b);
    }
    $input = str_repeat($pattern, intdiv(HTML_BYTES, 32));
    $map = ['&' => '&amp;', '<' => '&lt;', '>' => '&gt;', '"' => '&quot;', "'" => '&#39;'];
    $escaped = '';
    $t = hrtime(true);
    for ($it = 0; $it < HTML_ITERS; $it++) {
        if (preg_match('//u', $input) !== 1) {
            throw new RuntimeException('utf8 failed');
        }
        $escaped = strtr($input, $map);
    }
    $h = 2166136261;
    $len = strlen($escaped);
    for ($i = 0; $i < $len; $i++) {
        $h ^= ord($escaped[$i]);
        $h = ($h * 16777619) & 0xFFFFFFFF;
    }
    report("html", $t, $h);
}

function urlBench(): int
{
    $acc = 0;
    $t = hrtime(true);
    for ($it = 0; $it < URL_ITERS; $it++) {
        foreach (URL_TARGETS as $target) {
            $u = parse_url($target);
            if (!is_array($u)) {
                throw new RuntimeException('url parse failed');
            }
            $acc += strlen($u['scheme']) + strlen($u['host']) + ($u['port'] ?? 0) + strlen($u['path'] ?? '');
            if (isset($u['query'])) {
                parse_str($u['query'], $q);
                foreach ($q as $k => $v) {
                    $acc += strlen((string) $k) + strlen((string) $v);
                }
            }
        }
        foreach (FORM_BODIES as $form) {
            parse_str($form, $q);
            foreach ($q as $k => $v) {
                $acc += strlen((string) $k) + strlen((string) $v);
            }
        }
    }
    report("url", $t, $acc);
    return $acc;
}

function datetimeBench(): int
{
    $tz = new DateTimeZone('UTC');
    $acc = 0;
    for ($i = 0; $i < 10000; $i++) {
        $epoch = 1700000000 + $i * 10007;
        $s = gmdate('Y-m-d\TH:i:s\Z', $epoch);
        $d = DateTimeImmutable::createFromFormat('Y-m-d\TH:i:s\Z', $s, $tz);
        if ($d === false) {
            throw new RuntimeException('datetime parse failed');
        }
        $acc += $d->getTimestamp();
    }
    return $acc;
}

function jsonschemaBench(): int
{
    $validator = new Validator();
    $schema = json_decode(JSON_SCHEMA_DOC);
    $valid = 0;
    for ($i = 0; $i < 2000; $i++) {
        $name = "user-$i";
        $score = $i % 101;
        $tags = ["t" . ($i % 7)];
        $flag = $i % 2 === 0;
        $omitTags = false;
        switch ($i % 5) {
            case 1:
                $score = 150;
                break;
            case 2:
                $name = "BAD NAME";
                break;
            case 3:
                $omitTags = true;
                break;
            case 4:
                $flag = "yes";
                break;
        }
        $doc = new stdClass();
        $doc->id = $i;
        $doc->name = $name;
        $doc->score = $score;
        if (!$omitTags) {
            $doc->tags = $tags;
        }
        $child = new stdClass();
        $child->flag = $flag;
        $doc->child = $child;
        if ($validator->validate($doc, $schema)->isValid()) {
            $valid++;
        }
    }
    return $valid;
}
