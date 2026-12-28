<?php
declare(strict_types=1);

function media_setup_s3(): array
{
    $s3Bucket = getenv('S3_BUCKET') ?: 'bench';
    $s3Client = new Aws\S3\S3Client([
        'version' => 'latest',
        'region' => getenv('S3_REGION') ?: 'us-east-1',
        'endpoint' => getenv('S3_ENDPOINT') ?: 'http://bench-s3:9000',
        'use_path_style_endpoint' => true,
        'credentials' => [
            'key' => getenv('S3_ACCESS_KEY') ?: 'minioadmin',
            'secret' => getenv('S3_SECRET_KEY') ?: 'minioadmin',
        ],
    ]);
    return [$s3Client, $s3Bucket];
}

function media_stream_setup(): array
{
    $base = '';
    for ($i = 0; $i < 256; $i++) {
        $base .= chr(($i * 31 + 7) & 0xff);
    }
    $streamChunk = str_repeat($base, 256);
    $streamTotal = 64 * 1024 * 16;
    return [$streamChunk, $streamTotal];
}

function handle_upload(): void
{
    $files = 0;
    $bytes = 0;
    foreach (['file1', 'file2'] as $field) {
        if (!isset($_FILES[$field]) || ($_FILES[$field]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            continue;
        }
        $dest = '/tmp/upload/' . getmypid() . '-' . worker_id() . '-' . $field . '.bin';
        if (move_uploaded_file($_FILES[$field]['tmp_name'], $dest)) {
            $files++;
            $bytes += filesize($dest);
        }
    }
    if ($files === 0) {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    send_json(['ok' => true, 'files' => $files, 'bytes' => $bytes]);
}

function handle_create_media(Aws\S3\S3Client $s3Client, string $s3Bucket, PDOStatement $stmtMediaInsert): void
{
    static $mediaSeq = 0;
    $raw = file_get_contents('php://input', false, null, 0, 4 << 20);
    $body = is_string($raw) ? $raw : '';
    $mediaSeq++;
    $key = 'media-' . getmypid() . '-' . worker_id() . '-' . $mediaSeq . '.bin';
    try {
        $s3Client->putObject([
            'Bucket' => $s3Bucket,
            'Key' => $key,
            'Body' => $body,
        ]);
    } catch (Throwable $e) {
        send_json(['error' => 's3 error'], 500);
        return;
    }
    try {
        $stmtMediaInsert->execute([$key, strlen($body)]);
    } catch (Throwable $e) {
        send_json(['error' => 'db error'], 500);
        return;
    }
    send_json(['ok' => true, 'bytes' => strlen($body)]);
}

function handle_read_media(Aws\S3\S3Client $s3Client, string $s3Bucket): void
{
    try {
        $result = $s3Client->getObject([
            'Bucket' => $s3Bucket,
            'Key' => 'media-fixture.bin',
        ]);
        $body = (string) $result['Body'];
    } catch (Throwable $e) {
        send_json(['error' => 's3 error'], 500);
        return;
    }
    header('Content-Type: application/octet-stream');
    header('Content-Length: ' . strlen($body));
    echo $body;
}

function handle_stream(string $streamChunk, int $streamTotal): void
{
    header('Content-Type: application/octet-stream');
    header('Content-Length: ' . $streamTotal);
    for ($i = 0; $i < 16; $i++) {
        echo $streamChunk;
    }
}

