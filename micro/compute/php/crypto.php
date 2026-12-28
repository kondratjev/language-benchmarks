<?php
declare(strict_types=1);

const HASH_BYTES = 67108864;
const HASH_PASSES = 4;
const ED_ITERS = 10000;
const HMAC_ITERS = 20000;
const HMAC_MSG_BYTES = 4096;
const AES_ITERS = 20000;
const AES_MSG_BYTES = 4096;

function fnv1a(string $s): int
{
    $h = 2166136261;
    $len = strlen($s);
    for ($i = 0; $i < $len; $i++) {
        $h ^= ord($s[$i]);
        $h = ($h * 16777619) & 0xFFFFFFFF;
    }
    return $h;
}

function ed25519Bench(): int
{
    $seed = '';
    for ($i = 0; $i < 32; $i++) {
        $seed .= chr($i);
    }
    $msg = '';
    for ($i = 0; $i < 64; $i++) {
        $msg .= chr(($i * 7 + 3) & 0xff);
    }
    $keypair = sodium_crypto_sign_seed_keypair($seed);
    $sk = substr($keypair, 0, 64);
    $pk = substr($keypair, 64, 32);
    $t = hrtime(true);
    $sig = '';
    for ($i = 0; $i < ED_ITERS; $i++) {
        $sig = sodium_crypto_sign_detached($msg, $sk);
        if (!sodium_crypto_sign_verify_detached($sig, $msg, $pk)) {
            throw new RuntimeException('ed25519 verify failed');
        }
    }
    $v = unpack('N', substr($sig, 0, 4));
    $cs = $v[1];
    report("ed25519", $t, $cs);
    return $cs;
}

function hmacBench(): string
{
    $key = '';
    for ($i = 0; $i < 32; $i++) {
        $key .= chr(($i * 7 + 3) & 0xFF);
    }
    $msg = '';
    for ($i = 0; $i < HMAC_MSG_BYTES; $i++) {
        $msg .= chr(($i * 31 + 7) & 0xFF);
    }
    $digest = '';
    $t = hrtime(true);
    for ($it = 0; $it < HMAC_ITERS; $it++) {
        $digest = hash_hmac('sha256', $msg, $key);
    }
    report("hmac", $t, $digest);
    return $digest;
}

function aesGcmBench(): string
{
    $key = '';
    for ($i = 0; $i < 32; $i++) {
        $key .= chr(($i * 7 + 3) & 0xFF);
    }
    $iv = '';
    for ($i = 0; $i < 8; $i++) {
        $iv .= chr(($i * 3 + 11) & 0xFF);
    }
    $msg = '';
    for ($i = 0; $i < AES_MSG_BYTES; $i++) {
        $msg .= chr(($i * 31 + 7) & 0xFF);
    }
    $aad = 'bench-aad-000001';
    $tag = '';
    $t = hrtime(true);
    for ($it = 0; $it < AES_ITERS; $it++) {
        $nonce = $iv . pack('N', $it);
        $ct = openssl_encrypt($msg, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag, $aad, 16);
        if ($ct === false) {
            throw new RuntimeException('aes encrypt');
        }
        $pt = openssl_decrypt($ct, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag, $aad);
        if ($pt === false || $pt[0] !== $msg[0] || $pt[AES_MSG_BYTES - 1] !== $msg[AES_MSG_BYTES - 1]) {
            throw new RuntimeException('aes failed');
        }
    }
    $hex = bin2hex($tag);
    report("aesgcm", $t, $hex);
    return $hex;
}
