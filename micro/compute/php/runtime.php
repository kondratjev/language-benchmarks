<?php
declare(strict_types=1);

const SORT_N = 2000000;
const ALLOC_N = 500000;
const SPAWN_N = 100000;

function sortBench(): int
{
    $arr = [];
    $x = 2463534242;
    for ($i = 0; $i < SORT_N; $i++) {
        $x ^= ($x << 13) & 0xFFFFFFFF;
        $x ^= $x >> 17;
        $x ^= ($x << 5) & 0xFFFFFFFF;
        $x &= 0xFFFFFFFF;
        $arr[] = $x;
    }
    sort($arr, SORT_NUMERIC);
    $sum = 0;
    foreach ($arr as $v) {
        $sum += $v;
    }
    return $sum;
}

function allocBench(): int
{
    // 10 reps: rebuild fresh records each rep; return single-build total.
    $total = 0;
    for ($rep = 0; $rep < 10; $rep++) {
        $recs = [];
        for ($i = 0; $i < ALLOC_N; $i++) {
            $recs[] = ['id' => $i, 'v' => ($i * 17) % 1000];
        }
        $total = 0;
        foreach ($recs as $r) {
            if (($r['id'] & 1) === 0) {
                $total += $r['v'];
            }
        }
    }
    return $total;
}

function spawnBench(): int
{
    $n = SPAWN_N;
    $tasks = [];
    for ($i = 0; $i < $n; $i++) {
        $tasks[] = (static function (int $i) {
            yield (($i * 31 + 7) % 1000);
        })($i);
    }
    $total = 0;
    foreach ($tasks as $task) {
        $total += $task->current();
    }
    return $total;
}
