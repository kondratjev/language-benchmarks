<?php
declare(strict_types=1);

function send_json(mixed $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($data, JSON_UNESCAPED_SLASHES);
}

function worker_id(): string
{
    static $workerId = null;
    if ($workerId === null) {
        // FrankenPHP runs workers as threads of one process: PID is shared, so seed a per-worker id.
        $workerId = bin2hex(random_bytes(8));
    }
    return $workerId;
}
