<?php
declare(strict_types=1);

// Worker-mode init: one PDO connection and prepared statements per worker, reused across requests.
function db_setup(): array
{
    $host = getenv('PGHOST') ?: 'bench-pg';
    $port = getenv('PGPORT') ?: '5432';
    $dbName = getenv('PGDATABASE') ?: 'bench';
    $user = getenv('PGUSER') ?: 'bench';
    $pass = getenv('PGPASSWORD') ?: 'bench';

    $pdo = new PDO(
        "pgsql:host={$host};port={$port};dbname={$dbName}",
        $user,
        $pass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
    $stmtRead = $pdo->prepare('SELECT code, url FROM links WHERE code = ?');
    $stmtInsert = $pdo->prepare('INSERT INTO links(code, url) VALUES (?, ?)');
    $stmtLock = $pdo->prepare('SELECT balance FROM accounts WHERE id = ? FOR UPDATE');
    $stmtSub = $pdo->prepare('UPDATE accounts SET balance = balance - ? WHERE id = ?');
    $stmtAdd = $pdo->prepare('UPDATE accounts SET balance = balance + ? WHERE id = ?');
    $stmtCache = $pdo->prepare('SELECT url FROM links WHERE code = ?');
    $stmtMediaInsert = $pdo->prepare('INSERT INTO media(object_key, bytes) VALUES (?, ?)');

    return [$pdo, $stmtRead, $stmtInsert, $stmtLock, $stmtSub, $stmtAdd, $stmtCache, $stmtMediaInsert];
}

function handle_get_link(string $code, PDOStatement $stmtRead): void
{
    try {
        $stmtRead->execute([$code]);
        $row = $stmtRead->fetch();
        if (!$row) {
            send_json(['error' => 'not found'], 404);
            return;
        }
        send_json(['code' => $row['code'], 'url' => $row['url']]);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
    }
}

function handle_queries(PDOStatement $stmtRead): void
{
    $count = 20;
    if (isset($_GET['count']) && is_string($_GET['count'])) {
        $parsed = (int) $_GET['count'];
        if ($parsed > 0) {
            $count = $parsed;
        }
    }
    if ($count > 100) {
        $count = 100;
    }
    try {
        $sum = 0;
        for ($i = 1; $i <= $count; $i++) {
            $stmtRead->execute([sprintf('code-%04d', $i)]);
            $row = $stmtRead->fetch();
            if (!$row) {
                send_json(['error' => 'not found'], 404);
                return;
            }
            $sum += strlen($row['url']);
        }
        send_json(['count' => $count, 'sum' => $sum]);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
    }
}

function handle_transfer(PDO $pdo, PDOStatement $stmtLock, PDOStatement $stmtSub, PDOStatement $stmtAdd): void
{
    $body = json_decode(file_get_contents('php://input'), true);
    $src = is_array($body) ? ($body['from'] ?? null) : null;
    $dst = is_array($body) ? ($body['to'] ?? null) : null;
    $amount = is_array($body) ? ($body['amount'] ?? null) : null;
    if (
        !is_int($src) || !is_int($dst) || !is_int($amount) ||
        $src < 1 || $src > 10 || $dst < 1 || $dst > 10 || $src === $dst || $amount <= 0
    ) {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    try {
        $pdo->beginTransaction();
        [$a, $b] = $src < $dst ? [$src, $dst] : [$dst, $src];
        $stmtLock->execute([$a]);
        $ra = $stmtLock->fetch();
        $stmtLock->execute([$b]);
        $rb = $stmtLock->fetch();
        $balFrom = (int) ($src === $a ? $ra['balance'] : $rb['balance']);
        if ($balFrom < $amount) {
            $pdo->rollBack();
            send_json(['error' => 'insufficient'], 400);
            return;
        }
        $stmtSub->execute([$amount, $src]);
        $stmtAdd->execute([$amount, $dst]);
        $pdo->commit();
        send_json(['ok' => true]);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        send_json(['error' => 'db error'], 500);
    }
}

function handle_create_link(PDOStatement $stmtInsert): void
{
    static $seq = 0;
    $body = json_decode(file_get_contents('php://input'), true);
    $url = is_array($body) ? ($body['url'] ?? null) : null;
    if (!is_string($url) || $url === '') {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    try {
        $seq++;
        $code = 'gen-' . worker_id() . '-' . $seq;
        $stmtInsert->execute([$code, $url]);
        send_json(['ok' => true]);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
    }
}

function handle_top_links(PDO $pdo): void
{
    try {
        $rows = $pdo->query(
            'SELECT l.id::int AS id, l.code, l.url, s.clicks::int AS clicks, s.updated_at::int AS updated_at '
            . 'FROM links l JOIN link_stats s ON s.link_id = l.id '
            . 'ORDER BY s.clicks DESC, l.id ASC LIMIT 100'
        )->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id'];
            $row['clicks'] = (int) $row['clicks'];
            $row['updated_at'] = (int) $row['updated_at'];
        }
        unset($row);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    send_json($rows);
}

function handle_pg_types(PDO $pdo): void
{
    try {
        $stmt = $pdo->prepare(
            'SELECT i::smallint AS i2, i::integer AS i4, (1234567890123)::bigint + i AS i8, '
            . '(12345.670)::numeric(14,3) AS num, 1.5::real AS f4, -0.125::double precision AS f8, '
            . "true AS b, 'txt-' || i::text AS txt, ('vc-' || i::text)::varchar(20) AS vc, "
            . "'ab'::char(8) AS bp, 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid AS uu, "
            . "date '2024-02-29' AS d, timestamp '2024-02-29 12:34:56.789' AS ts, "
            . "timestamptz '2024-02-29 12:34:56.789+00' AS tstz, "
            . '\'{"k":1,"arr":[1,2],"s":"é"}\'::jsonb AS js, '
            . "ARRAY[1,-2,i]::integer[] AS ia, ARRAY['a','b,c','d\"e']::text[] AS ta, "
            . "'\\xdeadbeef'::bytea AS by "
            . 'FROM generate_series(1, ?) AS i'
        );
        $stmt->execute([50]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    $enc = static fn(mixed $v): string => (string) json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $rawNum = static function (mixed $v): string {
        if (is_int($v) || is_float($v)) {
            return (string) json_encode($v, JSON_UNESCAPED_SLASHES);
        }
        $s = (string) $v;
        return preg_match('/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/', $s) === 1 ? $s : '0';
    };
    $parsePgArray = static function (mixed $v): array {
        if (is_array($v)) {
            return $v;
        }
        $s = (string) $v;
        if (strlen($s) < 2 || $s[0] !== '{' || $s[strlen($s) - 1] !== '}') {
            return $s === '' ? [] : [$s];
        }
        $inner = substr($s, 1, -1);
        if ($inner === '') {
            return [];
        }
        $outArr = [];
        $len = strlen($inner);
        $i = 0;
        while ($i < $len) {
            $val = '';
            if ($inner[$i] === '"') {
                $i++;
                while ($i < $len) {
                    $c = $inner[$i];
                    if ($c === '\\' && $i + 1 < $len) {
                        $val .= $inner[$i + 1];
                        $i += 2;
                        continue;
                    }
                    if ($c === '"') {
                        $i++;
                        break;
                    }
                    $val .= $c;
                    $i++;
                }
            } else {
                while ($i < $len && $inner[$i] !== ',') {
                    $c = $inner[$i];
                    if ($c === '\\' && $i + 1 < $len) {
                        $val .= $inner[$i + 1];
                        $i += 2;
                        continue;
                    }
                    $val .= $c;
                    $i++;
                }
            }
            $outArr[] = $val;
            if ($i < $len && $inner[$i] === ',') {
                $i++;
            }
        }
        return $outArr;
    };
    $out = '[';
    $first = true;
    foreach ($rows as $row) {
        if (!$first) {
            $out .= ',';
        }
        $first = false;
        $ts = (new DateTimeImmutable((string) $row['ts']))->format('Y-m-d\TH:i:s.v');
        $tstz = (new DateTimeImmutable((string) $row['tstz']))
            ->setTimezone(new DateTimeZone('UTC'))
            ->format('Y-m-d\TH:i:s.v\Z');
        $js = $enc(json_decode((string) $row['js'], true));
        $ia = $enc(array_map(static fn(mixed $v): int => (int) $v, $parsePgArray($row['ia'])));
        $ta = $enc(array_map(static fn(mixed $v): string => (string) $v, $parsePgArray($row['ta'])));
        $byRaw = $row['by'];
        if (is_resource($byRaw)) {
            $byStr = stream_get_contents($byRaw);
            if ($byStr === false || $byStr === '') {
                rewind($byRaw);
                $byStr = stream_get_contents($byRaw);
            }
            $byStr = $byStr === false ? '' : $byStr;
        } else {
            $byStr = (string) $byRaw;
        }
        $b = ($row['b'] === true || $row['b'] === 1 || $row['b'] === '1' || $row['b'] === 't' || $row['b'] === 'true') ? 'true' : 'false';
        $out .= '{"i2":' . (int) $row['i2']
            . ',"i4":' . (int) $row['i4']
            . ',"i8":' . (int) $row['i8']
            . ',"num":' . $rawNum($row['num'])
            . ',"f4":' . $rawNum($row['f4'])
            . ',"f8":' . $rawNum($row['f8'])
            . ',"b":' . $b
            . ',"txt":' . $enc((string) $row['txt'])
            . ',"vc":' . $enc((string) $row['vc'])
            . ',"bp":' . $enc(str_pad((string) $row['bp'], 8, ' '))
            . ',"uu":' . $enc(strtolower((string) $row['uu']))
            . ',"d":' . $enc((string) $row['d'])
            . ',"ts":' . $enc($ts)
            . ',"tstz":' . $enc($tstz)
            . ',"js":' . $js
            . ',"ia":' . $ia
            . ',"ta":' . $ta
            . ',"by":' . $enc('\\x' . bin2hex($byStr))
            . '}';
    }
    $out .= "]\n";
    header('Content-Type: application/json');
    echo $out;
}

function handle_range(PDO $pdo): void
{
    $start = 1;
    if (isset($_GET['start']) && is_string($_GET['start'])) {
        $parsed = filter_var($_GET['start'], FILTER_VALIDATE_INT);
        if ($parsed !== false) {
            $start = $parsed;
        }
    }
    $length = 20;
    if (isset($_GET['len']) && is_string($_GET['len'])) {
        $parsed = filter_var($_GET['len'], FILTER_VALIDATE_INT);
        if ($parsed !== false) {
            $length = $parsed;
        }
    }
    if ($start < 1) {
        $start = 1;
    }
    $length = max(1, min(100, $length));
    try {
        $stmt = $pdo->prepare('SELECT id, code, url FROM links WHERE id >= ? ORDER BY id LIMIT ?');
        $stmt->bindValue(1, $start, PDO::PARAM_INT);
        $stmt->bindValue(2, $length, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    $enc = static fn(mixed $v): string => (string) json_encode($v, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $out = '[';
    $first = true;
    foreach ($rows as $row) {
        if (!$first) {
            $out .= ',';
        }
        $first = false;
        $out .= '{"id":' . (int) $row['id']
            . ',"code":' . $enc((string) $row['code'])
            . ',"url":' . $enc((string) $row['url'])
            . '}';
    }
    $out .= "]\n";
    header('Content-Type: application/json');
    echo $out;
}

function handle_batch_write(PDO $pdo): void
{
    $body = json_decode(file_get_contents('php://input'), true);
    $count = is_array($body) ? ($body['count'] ?? null) : null;
    if (!is_int($count) || $count < 1 || $count > 100) {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    $placeholders = [];
    $params = [];
    for ($i = 0; $i < $count; $i++) {
        $placeholders[] = '(?,?)';
        $params[] = $i;
        $params[] = sprintf('batch-%d-%s', $i, str_repeat('x', 32));
    }
    try {
        $stmt = $pdo->prepare('INSERT INTO batch_items(n, payload) VALUES ' . implode(',', $placeholders));
        $stmt->execute($params);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    send_json(['ok' => true, 'rows' => $count]);
}
