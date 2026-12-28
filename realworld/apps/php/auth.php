<?php
declare(strict_types=1);

use Firebase\JWT\JWT;
use Firebase\JWT\Key;

const JWT_SECRET = 'realworld-secret-2026-32-bytes-key';

function b64url_decode(string $text): string|false
{
    $text = strtr($text, '-_', '+/');
    $pad = strlen($text) % 4;
    if ($pad > 0) {
        $text .= str_repeat('=', 4 - $pad);
    }
    return base64_decode($text, true);
}

function verify_jwt(?string $auth): ?string
{
    if ($auth === null || !str_starts_with($auth, 'Bearer ')) {
        return null;
    }
    try {
        $claims = (array) JWT::decode(substr($auth, 7), new Key(JWT_SECRET, 'HS256'));
    } catch (Throwable $e) {
        return null;
    }
    if (!isset($claims['sub'], $claims['exp']) || !is_string($claims['sub']) || $claims['sub'] === '') {
        return null;
    }
    if (!is_numeric($claims['exp']) || $claims['exp'] < time()) {
        return null;
    }
    return $claims['sub'];
}

function handle_auth_token(): void
{
    try {
        $token = JWT::encode(
            ['sub' => 'bench', 'exp' => 4102444800, 'iat' => time()],
            JWT_SECRET,
            'HS256'
        );
    } catch (Throwable $e) {
        send_json(['error' => 'jwt error'], 500);
        return;
    }
    send_json(['token' => $token]);
}

function handle_auth_verify(): void
{
    $sub = verify_jwt($_SERVER['HTTP_AUTHORIZATION'] ?? null);
    if ($sub === null) {
        send_json(['error' => 'unauthorized'], 401);
        return;
    }
    send_json(['ok' => true, 'sub' => $sub]);
}
