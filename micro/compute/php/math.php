<?php
declare(strict_types=1);

const FIB_N = 38;
const SIEVE_N = 50000000;
const DOT_N = 4000000;
const LRU_CAP = 4096;
const LRU_OPS = 500000;
const LRU_KEYS = 100000;
const MM_N = 120;
const MM_ITERS = 3;

function fib(int $n): int
{
    return $n < 2 ? $n : fib($n - 1) + fib($n - 2);
}

function sieve(int $n): int
{
    $comp = str_repeat("\0", $n);
    $count = 0;
    for ($i = 2; $i < $n; $i++) {
        if ($comp[$i] === "\0") {
            $count++;
            $ii = $i * $i;
            if ($ii < $n) {
                for ($j = $ii; $j < $n; $j += $i) {
                    $comp[$j] = "\1";
                }
            }
        }
    }
    return $count;
}

function dotBench(): int
{
    $a = [];
    $b = [];
    for ($i = 0; $i < DOT_N; $i++) {
        $a[] = ($i % 1024) * 0.5;
        $b[] = (($i * 31 + 7) % 1024) * 0.25;
    }
    $t = hrtime(true);
    // 5 reps of timed sum; checksum from a single dot product.
    $sum = 0.0;
    for ($rep = 0; $rep < 5; $rep++) {
        $sum = 0.0;
        for ($i = 0; $i < DOT_N; $i++) {
            $sum += $a[$i] * $b[$i];
        }
    }
    $cs = (int) round($sum * 8);
    report("dot", $t, $cs);
    return $cs;
}

function lruBench(): int
{
    $cache = [];
    $acc = 0;
    $x = 2463534242;
    $t = hrtime(true);
    for ($op = 0; $op < LRU_OPS; $op++) {
        $x ^= ($x << 13) & 0xFFFFFFFF;
        $x ^= $x >> 17;
        $x ^= ($x << 5) & 0xFFFFFFFF;
        $x &= 0xFFFFFFFF;
        $key = $x % LRU_KEYS;
        if (isset($cache[$key])) {
            $v = $cache[$key];
            $acc += $v;
            unset($cache[$key]);
            $cache[$key] = $v;
        } else {
            $val = ($op * 31 + 7) % 1000;
            $cache[$key] = $val;
            if (count($cache) > LRU_CAP) {
                $ek = array_key_first($cache);
                $acc += $cache[$ek];
                unset($cache[$ek]);
            }
        }
    }
    report("lru", $t, $acc);
    return $acc;
}

function bigintBench(): int
{
    $acc = gmp_init(1);
    for ($i = 2; $i <= 2000; $i++) {
        $acc = gmp_mul($acc, $i);
    }
    return gmp_intval(gmp_mod($acc, 1000000007));
}

function matmulBench(): void
{
    $n = MM_N;
    $a = [];
    $b = [];
    $c = [];
    for ($i = 0; $i < $n; $i++) {
        $ra = [];
        $rb = [];
        $rc = [];
        for ($j = 0; $j < $n; $j++) {
            $ra[] = (($i * 31 + $j * 17) % 1000) / 1000.0;
            $rb[] = (($i * 13 + $j * 29) % 1000) / 1000.0;
            $rc[] = 0.0;
        }
        $a[] = $ra;
        $b[] = $rb;
        $c[] = $rc;
    }
    $total = 0.0;
    $t = hrtime(true);
    for ($it = 0; $it < MM_ITERS; $it++) {
        $total = 0.0;
        for ($i = 0; $i < $n; $i++) {
            $ai = $a[$i];
            for ($j = 0; $j < $n; $j++) {
                $s = 0.0;
                for ($k = 0; $k < $n; $k++) {
                    $s += $ai[$k] * $b[$k][$j];
                }
                $c[$i][$j] = $s;
                $total += $s;
            }
        }
    }
    report("matmul", $t, (int) round($total * 1000));
}
