<?php
declare(strict_types=1);

function argon2_locks(): array
{
    static $locks = null;
    if ($locks === null) {
        $locks = [];
        for ($i = 0; $i < 8; $i++) {
            $fp = fopen(sys_get_temp_dir() . '/argon2-slot-' . $i . '.lock', 'c');
            if ($fp !== false) {
                $locks[] = $fp;
            }
        }
    }
    return $locks;
}

function handle_password(): void
{
    $body = json_decode(file_get_contents('php://input'), true);
    $pw = is_array($body) ? ($body['password'] ?? null) : null;
    if (!is_string($pw) || $pw === '') {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    try {
        $hash = password_hash($pw, PASSWORD_BCRYPT, ['cost' => 10]);
        if (!is_string($hash)) {
            throw new RuntimeException('hash failed');
        }
        send_json(['ok' => password_verify($pw, $hash)]);
    } catch (Throwable $e) {
        send_json(['error' => 'server error'], 500);
    }
}

function handle_argon2(): void
{
    $body = json_decode(file_get_contents('php://input'), true);
    $pw = is_array($body) ? ($body['password'] ?? null) : null;
    if (!is_string($pw) || $pw === '') {
        send_json(['error' => 'bad request'], 400);
        return;
    }
    $argon2Locks = argon2_locks();
    $slot = null;
    while ($slot === null) {
        foreach ($argon2Locks as $fp) {
            if (flock($fp, LOCK_EX | LOCK_NB)) {
                $slot = $fp;
                break;
            }
        }
        if ($slot === null) {
            usleep(500);
        }
    }
    try {
        $hash = password_hash($pw, PASSWORD_ARGON2ID, [
            'memory_cost' => 16384,
            'time_cost' => 2,
            'threads' => 1,
        ]);
        if (!is_string($hash)) {
            throw new RuntimeException('hash failed');
        }
        $ok = password_verify($pw, $hash);
    } catch (Throwable $e) {
        send_json(['error' => 'server error'], 500);
        return;
    } finally {
        flock($slot, LOCK_UN);
    }
    send_json(['ok' => $ok]);
}
