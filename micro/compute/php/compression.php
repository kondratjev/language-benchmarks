<?php
declare(strict_types=1);

const GZIP_BYTES = 65536;
const GZIP_ITERS = 200;
const BROTLI_ITERS = 200;

function gzipBench(string $inp): array
{
    $acc = 0;
    $size = 0;
    $out = "";
    for ($i = 0; $i < GZIP_ITERS; $i++) {
        $comp = gzencode($inp, 6);
        $out = gzdecode($comp);
        $acc += strlen($out);
        $size = strlen($comp);
    }
    return [$acc, $size, $out];
}

function brotliBench(string $inp): array
{
    $acc = 0;
    $size = 0;
    $out = "";
    for ($i = 0; $i < BROTLI_ITERS; $i++) {
        $comp = brotli_compress($inp, 4);
        if ($comp === false) {
            throw new RuntimeException("brotli compress failed");
        }
        $out = brotli_uncompress($comp);
        if ($out === false) {
            throw new RuntimeException("brotli decompress failed");
        }
        $acc += strlen($out);
        $size = strlen($comp);
    }
    return [$acc, $size, $out];
}
