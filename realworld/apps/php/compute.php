<?php
declare(strict_types=1);

use GuzzleHttp\Client;
use GuzzleHttp\Promise\Utils;

const SLOW_BASE_DEFAULT = 'http://bench-slow:9000';

function nested_node(int $depth, int $acc): array
{
    $v = $depth * 1000 + $acc;
    if ($depth === 6) {
        return ['v' => $v];
    }
    $children = [];
    for ($i = 0; $i < 4; $i++) {
        $children[] = nested_node($depth + 1, $acc * 4 + $i);
    }
    return ['v' => $v, 'c' => $children];
}

function handle_nested(): void
{
    send_json(nested_node(0, 0));
}

function csv_field(string $s): string
{
    if (strpbrk($s, ",\"\r\n") !== false) {
        return '"' . str_replace('"', '""', $s) . '"';
    }
    return $s;
}

function handle_csv_export(): void
{
    $out = "id,name,quote,note\r\n";
    for ($i = 1; $i <= 10000; $i++) {
        $name = 'user-' . $i;
        if ($i % 997 === 0) {
            $quote = 'he said "hi, there"';
        } elseif ($i % 991 === 0) {
            $quote = "line1\nline2";
        } else {
            $quote = 'quote-' . $i;
        }
        $note = $i % 991 === 0 ? 'multi,part' : 'note-' . $i;
        $out .= $i . ',' . csv_field($name) . ',' . csv_field($quote) . ',' . csv_field($note) . "\r\n";
    }
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Length: ' . strlen($out));
    echo $out;
}

function handle_csv_import(PDO $pdo): void
{
    $file = $_FILES['file'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_string($file['tmp_name'] ?? null) || $file['tmp_name'] === '') {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    $fh = fopen($file['tmp_name'], 'rb');
    if ($fh === false) {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    try {
        $header = fgetcsv($fh, null, ',', '"', '');
        if ($header !== ['id', 'name', 'quote', 'note']) {
            fclose($fh);
            send_json(['error' => 'bad request'], 400);
            return;
        }
        $rows = 0;
        $checksum = 0;
        $stmt = $pdo->prepare('INSERT INTO csv_items(id,name,quote,note) VALUES (?,?,?,?) ON CONFLICT (id) DO NOTHING');
        $pdo->beginTransaction();
        while (($row = fgetcsv($fh, null, ',', '"', '')) !== false) {
            if (count($row) !== 4) {
                $pdo->rollBack();
                fclose($fh);
                send_json(['error' => 'bad request'], 400);
                return;
            }
            $idStr = trim((string) $row[0]);
            $digits = str_starts_with($idStr, '-') ? substr($idStr, 1) : $idStr;
            if ($digits === '' || !ctype_digit($digits)) {
                $pdo->rollBack();
                fclose($fh);
                send_json(['error' => 'bad request'], 400);
                return;
            }
            $id = (int) $idStr;
            $checksum += $id;
            $rows++;
            $stmt->execute([$id, (string) $row[1], (string) $row[2], (string) $row[3]]);
        }
        $pdo->commit();
    } catch (Throwable) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fclose($fh);
        send_json(['error' => 'db error'], 500);
        return;
    }
    fclose($fh);
    send_json(['rows' => $rows, 'checksum' => $checksum]);
}

function handle_fortunes(PDO $pdo): void
{
    try {
        $rows = $pdo->query('SELECT id, message FROM fortunes')->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    $rows[] = ['id' => 0, 'message' => 'Additional fortune added at request time.'];
    usort($rows, static fn(array $a, array $b): int => strcmp((string) $a['message'], (string) $b['message']));
    header('Content-Type: text/html; charset=utf-8');
    echo '<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>';
    foreach ($rows as $row) {
        echo '<tr><td>' . (int) $row['id'] . '</td><td>'
            . htmlspecialchars((string) $row['message'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8')
            . '</td></tr>';
    }
    echo '</table></body></html>';
}

function handle_delay(): void
{
    $raw = $_GET['ms'] ?? '10';
    $ms = is_numeric($raw) ? (int) $raw : 10;
    $ms = max(0, min(1000, $ms));
    if ($ms > 0) {
        usleep($ms * 1000);
    }
    send_json(['ms' => $ms]);
}

function handle_large_json(): void
{
    $items = [];
    for ($i = 0; $i < 2000; $i++) {
        $items[] = [
            'id' => $i,
            'name' => 'user-' . $i,
            'email' => 'user-' . $i . '@example.com',
            'active' => $i % 2 === 0,
            'score' => ($i * 37) % 1000,
        ];
    }
    if (str_contains($_SERVER['HTTP_ACCEPT_ENCODING'] ?? '', 'gzip')) {
        $body = gzencode(json_encode($items, JSON_UNESCAPED_SLASHES), 6);
        header('Content-Type: application/json');
        header('Content-Encoding: gzip');
        header('Content-Length: ' . strlen($body));
        echo $body;
        return;
    }
    send_json($items);
}

function handle_parse(): void
{
    $data = json_decode(file_get_contents('php://input'), true);
    if (!is_array($data)) {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    $sum = 0;
    foreach ($data as $item) {
        $sum += $item['value'];
    }
    send_json(['count' => count($data), 'sum' => $sum]);
}

function handle_hash(): void
{
    $body = (string) file_get_contents('php://input');
    header('Content-Type: application/json');
    echo '{"sha256":"' . hash('sha256', $body) . '","bytes":' . strlen($body) . '}';
}

function handle_aggregate(): void
{
    $slowBase = rtrim(getenv('SLOW_BASE') ?: SLOW_BASE_DEFAULT, '/');
    static $client = null;
    $client ??= new Client(['timeout' => 10]);
    $promises = [];
    try {
        foreach (['a', 'b', 'c'] as $name) {
            $promises[] = $client->getAsync($slowBase . '/' . $name);
        }
    } catch (Throwable) {
        send_json(['error' => 'upstream error'], 502);
        return;
    }
    $sum = 0;
    foreach (Utils::settle($promises)->wait() as $result) {
        if ($result['state'] !== 'fulfilled') {
            send_json(['error' => 'upstream error'], 502);
            return;
        }
        $decoded = json_decode((string) $result['value']->getBody(), true);
        if (!is_array($decoded) || !isset($decoded['value']) || !is_numeric($decoded['value'])) {
            send_json(['error' => 'upstream error'], 502);
            return;
        }
        $sum += $decoded['value'];
    }
    send_json(['ok' => true, 'sum' => $sum]);
}
