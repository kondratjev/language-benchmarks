<?php
declare(strict_types=1);
require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/http.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/qr.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/cache.php';
require_once __DIR__ . '/media.php';
require_once __DIR__ . '/compute.php';
require_once __DIR__ . '/kdf.php';
require_once __DIR__ . '/graphql.php';

// Worker-mode init: one PDO connection and prepared statements per worker, reused across requests.
if (!is_dir('/tmp/upload')) {
    mkdir('/tmp/upload', 0777, true);
}
if (!file_exists('/tmp/static.bin')) {
    $pattern = '';
    for ($i = 0; $i < 256; $i++) {
        $pattern .= chr(($i * 31 + 7) & 0xFF);
    }
    file_put_contents('/tmp/static.bin', str_repeat($pattern, 1024), LOCK_EX);
}

[$pdo, $stmtRead, $stmtInsert, $stmtLock, $stmtSub, $stmtAdd, $stmtCache, $stmtMediaInsert] = db_setup();
[$s3Client, $s3Bucket] = media_setup_s3();
$redis = redis_setup();
[$streamChunk, $streamTotal] = media_stream_setup();

$handler = static function () use ($pdo, $stmtRead, $stmtInsert, $stmtLock, $stmtSub, $stmtAdd, $stmtCache, $stmtMediaInsert, $s3Client, $s3Bucket, $redis, $streamChunk, $streamTotal): void {
    argon2_locks();
    worker_id();
    http_response_code(200);
    header_remove();

    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

    if ($method === 'GET' && $path === '/health') {
        header('Content-Type: application/json');
        echo '{"ok":true}';
        return;
    }

    if ($method === 'GET' && $path === '/static.bin') {
        header('Content-Type: application/octet-stream');
        header('Content-Length: 262144');
        readfile('/tmp/static.bin');
        return;
    }

    if ($method === 'GET' && str_starts_with($path, '/links/')) {
        handle_get_link(rawurldecode(substr($path, 7)), $stmtRead);
        return;
    }

    if ($method === 'GET' && $path === '/cache/stats') {
        handle_cache_stats($redis);
        return;
    }

    if ($method === 'GET' && str_starts_with($path, '/cache/')) {
        handle_cache_link(rawurldecode(substr($path, 7)), $redis, $stmtCache);
        return;
    }

    if ($method === 'GET' && $path === '/qr') {
        handle_qr();
        return;
    }

    if ($method === 'POST' && $path === '/password') {
        handle_password();
        return;
    }

    if ($method === 'POST' && $path === '/argon2') {
        handle_argon2();
        return;
    }

    if ($method === 'GET' && $path === '/queries') {
        handle_queries($stmtRead);
        return;
    }

    if ($method === 'POST' && $path === '/transfer') {
        handle_transfer($pdo, $stmtLock, $stmtSub, $stmtAdd);
        return;
    }

    if ($method === 'POST' && $path === '/links') {
        handle_create_link($stmtInsert);
        return;
    }

    if ($method === 'GET' && $path === '/auth/token') {
        handle_auth_token();
        return;
    }

    if ($method === 'GET' && $path === '/auth') {
        handle_auth_verify();
        return;
    }

    if ($method === 'POST' && $path === '/upload') {
        handle_upload();
        return;
    }

    if ($method === 'GET' && $path === '/top-links') {
        handle_top_links($pdo);
        return;
    }

    if ($method === 'GET' && $path === '/pg-types') {
        handle_pg_types($pdo);
        return;
    }

    if ($method === 'GET' && $path === '/range') {
        handle_range($pdo);
        return;
    }

    if ($method === 'POST' && $path === '/batch-write') {
        handle_batch_write($pdo);
        return;
    }

    if ($method === 'POST' && $path === '/media') {
        handle_create_media($s3Client, $s3Bucket, $stmtMediaInsert);
        return;
    }

    if ($method === 'GET' && $path === '/media/read') {
        handle_read_media($s3Client, $s3Bucket);
        return;
    }

    if ($method === 'GET' && $path === '/large-json') {
        handle_large_json();
        return;
    }

    if ($method === 'GET' && $path === '/nested') {
        handle_nested();
        return;
    }

    if ($method === 'POST' && $path === '/csv-import') {
        handle_csv_import($pdo);
        return;
    }

    if ($method === 'GET' && $path === '/csv-export') {
        handle_csv_export();
        return;
    }

    if ($method === 'GET' && $path === '/fortunes') {
        handle_fortunes($pdo);
        return;
    }

    if ($method === 'GET' && $path === '/delay') {
        handle_delay();
        return;
    }

    if ($method === 'GET' && $path === '/stream') {
        handle_stream($streamChunk, $streamTotal);
        return;
    }

    if ($method === 'POST' && $path === '/parse') {
        handle_parse();
        return;
    }

    if ($method === 'POST' && $path === '/hash') {
        handle_hash();
        return;
    }

    if ($method === 'GET' && $path === '/aggregate') {
        handle_aggregate();
        return;
    }

    if ($method === 'POST' && $path === '/graphql') {
        static $schema = null;
        $schema ??= graphql_schema($pdo);
        handle_graphql($schema);
        return;
    }

    send_json(['error' => 'not found'], 404);
};

if (function_exists('frankenphp_handle_request')) {
    while (frankenphp_handle_request($handler)) {
        gc_collect_cycles();
    }
}
