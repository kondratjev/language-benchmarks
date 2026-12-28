<?php
declare(strict_types=1);

function redis_setup(): ?Redis
{
    $redisHost = 'bench-redis';
    $redisPort = 6379;
    $redisParts = parse_url(getenv('REDIS_URL') ?: 'redis://bench-redis:6379');
    if (is_array($redisParts)) {
        $redisHost = $redisParts['host'] ?? $redisHost;
        $redisPort = (int) ($redisParts['port'] ?? $redisPort);
    }
    $redis = null;
    try {
        $rc = new Redis();
        if ($rc->connect($redisHost, $redisPort, 1.0)) {
            $redis = $rc;
        }
    } catch (Throwable $e) {
        $redis = null;
    }
    return $redis;
}

function redis_get_strict(Redis $redis, string $key): string|false
{
    $redis->clearLastError();
    $v = $redis->get($key);
    if ($v === false && $redis->getLastError() !== null) {
        throw new RuntimeException('redis get failed');
    }
    return $v;
}

function redis_set_strict(Redis $redis, string $key, string $value, array $opts): bool
{
    $redis->clearLastError();
    $r = $redis->set($key, $value, $opts);
    if ($r === false && $redis->getLastError() !== null) {
        throw new RuntimeException('redis set failed');
    }
    return (bool) $r;
}

function redis_incr_strict(Redis $redis, string $key): int
{
    $redis->clearLastError();
    $r = $redis->incr($key);
    if ($r === false && $redis->getLastError() !== null) {
        throw new RuntimeException('redis incr failed');
    }
    return (int) $r;
}

function handle_cache_stats(?Redis $redis): void
{
    if ($redis === null) {
        send_json(['error' => 'cache error'], 500);
        return;
    }
    try {
        $v = redis_get_strict($redis, 'cache:stats:db_queries');
        send_json(['db_queries' => $v === false ? 0 : (int) $v]);
    } catch (Throwable $e) {
        send_json(['error' => 'cache error'], 500);
    }
}

function handle_cache_link(string $code, ?Redis $redis, PDOStatement $stmtCache): void
{
    if ($redis === null) {
        send_json(['error' => 'cache error'], 500);
        return;
    }
    $key = 'cache:link:' . $code;
    $lockKey = 'cache:link:lock:' . $code;

    $queryDb = static function () use ($stmtCache, $redis, $code): ?string {
        $stmtCache->execute([$code]);
        $row = $stmtCache->fetch();
        redis_incr_strict($redis, 'cache:stats:db_queries');
        if (!$row) {
            return null;
        }
        return (string) $row['url'];
    };

    try {
        $cached = redis_get_strict($redis, $key);
        if ($cached !== false && $cached !== null) {
            send_json(['code' => $code, 'url' => $cached]);
            return;
        }

        $token = bin2hex(random_bytes(8));
        $locked = redis_set_strict($redis, $lockKey, $token, ['NX', 'PX' => 2000]);

        if (!$locked) {
            $deadline = microtime(true) + 0.1;
            do {
                usleep(2000);
                $cached = redis_get_strict($redis, $key);
                if ($cached !== false && $cached !== null) {
                    send_json(['code' => $code, 'url' => $cached]);
                    return;
                }
            } while (microtime(true) < $deadline);
            // Leader never filled the cache: fall back to a direct DB query.
            $url = $queryDb();
            if ($url === null) {
                send_json(['error' => 'not found'], 404);
                return;
            }
            redis_set_strict($redis, $key, $url, ['PX' => 100]);
            send_json(['code' => $code, 'url' => $url]);
            return;
        }

        try {
            $cached = redis_get_strict($redis, $key);
            if ($cached !== false && $cached !== null) {
                send_json(['code' => $code, 'url' => $cached]);
                return;
            }
            $url = $queryDb();
            if ($url === null) {
                send_json(['error' => 'not found'], 404);
                return;
            }
            redis_set_strict($redis, $key, $url, ['PX' => 100]);
            send_json(['code' => $code, 'url' => $url]);
        } finally {
            try {
                $redis->del($lockKey);
            } catch (Throwable $e) {
            }
        }
    } catch (PDOException $e) {
        send_json(['error' => 'db error'], 500);
    } catch (Throwable $e) {
        send_json(['error' => 'cache error'], 500);
    }
}
