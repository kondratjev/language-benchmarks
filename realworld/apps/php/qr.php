<?php
declare(strict_types=1);

const QR_PAYLOAD = 'https://example.com/bench';
const QR_SIZE = 25;
const QR_SCALE = 12;
const QR_BORDER = 4;

function qr_gf_mul(int $x, int $y): int
{
    $z = 0;
    for ($i = 7; $i >= 0; $i--) {
        $z = (($z << 1) ^ (($z >> 7) * 0x11D)) & 0xFF;
        $z ^= (($y >> $i) & 1) * $x;
    }
    return $z;
}

function qr_rs_divisor(int $degree): array
{
    $res = array_merge(array_fill(0, $degree - 1, 0), [1]);
    $root = 1;
    for ($r = 0; $r < $degree; $r++) {
        $n = count($res);
        for ($j = 0; $j < $n; $j++) {
            $res[$j] = qr_gf_mul($res[$j], $root);
            if ($j + 1 < $n) {
                $res[$j] ^= $res[$j + 1];
            }
        }
        $root = qr_gf_mul($root, 2);
    }
    return $res;
}

function qr_rs_remainder(array $data, array $divisor): array
{
    $res = array_fill(0, count($divisor), 0);
    $dlen = count($divisor);
    foreach ($data as $b) {
        $factor = $b ^ array_shift($res);
        $res[] = 0;
        for ($i = 0; $i < $dlen; $i++) {
            $res[$i] ^= qr_gf_mul($divisor[$i], $factor);
        }
    }
    return $res;
}

function qr_data_codewords(string $payload): array
{
    $bits = [];
    $append = static function (int $v, int $n) use (&$bits): void {
        for ($i = $n - 1; $i >= 0; $i--) {
            $bits[] = ($v >> $i) & 1;
        }
    };
    $append(0x4, 4);
    $append(strlen($payload), 8);
    $len = strlen($payload);
    for ($i = 0; $i < $len; $i++) {
        $append(ord($payload[$i]), 8);
    }
    for ($i = 0; $i < 4 && count($bits) < 28 * 8; $i++) {
        $bits[] = 0;
    }
    while (count($bits) % 8 !== 0) {
        $bits[] = 0;
    }
    $data = [];
    $count = count($bits);
    for ($i = 0; $i < $count; $i += 8) {
        $v = 0;
        for ($j = 0; $j < 8; $j++) {
            $v = ($v << 1) | $bits[$i + $j];
        }
        $data[] = $v;
    }
    $pads = [0xEC, 0x11];
    $k = 0;
    while (count($data) < 28) {
        $data[] = $pads[$k % 2];
        $k++;
    }
    return $data;
}

function qr_matrix(): array
{
    $size = QR_SIZE;
    $dataCw = qr_data_codewords(QR_PAYLOAD);
    $ec = qr_rs_remainder($dataCw, qr_rs_divisor(16));
    $allcw = array_merge($dataCw, $ec);

    $modules = array_fill(0, $size, array_fill(0, $size, false));
    $isFunc = array_fill(0, $size, array_fill(0, $size, false));

    $setFunc = static function (int $x, int $y, bool $dark) use (&$modules, &$isFunc, $size): void {
        if ($x >= 0 && $x < $size && $y >= 0 && $y < $size) {
            $modules[$y][$x] = $dark;
            $isFunc[$y][$x] = true;
        }
    };

    for ($i = 0; $i < $size; $i++) {
        $setFunc(6, $i, $i % 2 === 0);
        $setFunc($i, 6, $i % 2 === 0);
    }

    $drawFinder = static function (int $cx, int $cy) use ($setFunc): void {
        for ($dy = -4; $dy <= 4; $dy++) {
            for ($dx = -4; $dx <= 4; $dx++) {
                $dist = max(abs($dx), abs($dy));
                $setFunc($cx + $dx, $cy + $dy, $dist !== 2 && $dist !== 4);
            }
        }
    };
    $drawFinder(3, 3);
    $drawFinder($size - 4, 3);
    $drawFinder(3, $size - 4);

    $drawAlign = static function (int $cx, int $cy) use ($setFunc): void {
        for ($dy = -2; $dy <= 2; $dy++) {
            for ($dx = -2; $dx <= 2; $dx++) {
                $dist = max(abs($dx), abs($dy));
                $setFunc($cx + $dx, $cy + $dy, $dist !== 1);
            }
        }
    };
    $drawAlign(18, 18);

    $getBit = static fn(int $x, int $i): bool => (($x >> $i) & 1) !== 0;
    $drawFormat = static function (int $mask) use ($setFunc, $size, $getBit): void {
        $data = $mask;
        $rem = $data;
        for ($i = 0; $i < 10; $i++) {
            $rem = ($rem << 1) ^ (($rem >> 9) * 0x537);
        }
        $bits = (($data << 10) | $rem) ^ 0x5412;
        for ($i = 0; $i < 6; $i++) {
            $setFunc(8, $i, $getBit($bits, $i));
        }
        $setFunc(8, 7, $getBit($bits, 6));
        $setFunc(8, 8, $getBit($bits, 7));
        $setFunc(7, 8, $getBit($bits, 8));
        for ($i = 9; $i < 15; $i++) {
            $setFunc(14 - $i, 8, $getBit($bits, $i));
        }
        for ($i = 0; $i < 8; $i++) {
            $setFunc($size - 1 - $i, 8, $getBit($bits, $i));
        }
        for ($i = 8; $i < 15; $i++) {
            $setFunc(8, $size - 15 + $i, $getBit($bits, $i));
        }
        $setFunc(8, $size - 8, true);
    };
    $drawFormat(0);

    $bitStream = [];
    foreach ($allcw as $b) {
        for ($i = 7; $i >= 0; $i--) {
            $bitStream[] = ($b >> $i) & 1;
        }
    }
    $idx = 0;
    $bitLen = count($bitStream);
    $right = $size - 1;
    while ($right >= 1) {
        if ($right === 6) {
            $right = 5;
        }
        for ($vert = 0; $vert < $size; $vert++) {
            for ($j = 0; $j < 2; $j++) {
                $x = $right - $j;
                $upward = (($right + 1) & 2) === 0;
                $y = $upward ? ($size - 1 - $vert) : $vert;
                if (!$isFunc[$y][$x] && $idx < $bitLen) {
                    $modules[$y][$x] = $bitStream[$idx] === 1;
                    $idx++;
                }
            }
        }
        $right -= 2;
    }

    for ($y = 0; $y < $size; $y++) {
        for ($x = 0; $x < $size; $x++) {
            if (!$isFunc[$y][$x] && ($x + $y) % 2 === 0) {
                $modules[$y][$x] = !$modules[$y][$x];
            }
        }
    }
    // draw_format(0) re-applied after data masking, matching the reference.
    $drawFormat(0);
    return $modules;
}

function qr_png(): string
{
    $modules = qr_matrix();
    $n = count($modules);
    $px = ($n + 2 * QR_BORDER) * QR_SCALE;
    $rb = intdiv($px + 7, 8);
    $tail = $rb * 8 - $px;
    $white = str_repeat("\xff", $rb);
    if ($tail > 0) {
        $white[$rb - 1] = chr((0xFF << $tail) & 0xFF);
    }
    $lineWhite = "\x00" . $white;
    $borderBlock = str_repeat($lineWhite, QR_BORDER * QR_SCALE);
    $raw = $borderBlock;
    for ($my = 0; $my < $n; $my++) {
        $bits = $white;
        $m = $modules[$my];
        for ($mx = 0; $mx < $n; $mx++) {
            if (!$m[$mx]) {
                continue;
            }
            $start = (QR_BORDER + $mx) * QR_SCALE;
            for ($x = $start; $x < $start + QR_SCALE; $x++) {
                $bi = $x >> 3;
                $bits[$bi] = chr(ord($bits[$bi]) & ~(0x80 >> ($x & 7)) & 0xFF);
            }
        }
        $raw .= str_repeat("\x00" . $bits, QR_SCALE);
    }
    $raw .= $borderBlock;
    $chunk = static function (string $tag, string $data): string {
        return pack('N', strlen($data)) . $tag . $data . pack('N', crc32($tag . $data));
    };
    $ihdr = pack('NNCCCCC', $px, $px, 1, 0, 0, 0, 0);
    $idat = gzcompress($raw, 1);
    return "\x89PNG\r\n\x1a\n"
        . $chunk('IHDR', $ihdr)
        . $chunk('IDAT', $idat)
        . $chunk('IEND', '');
}

function handle_qr(): void
{
    try {
        $png = qr_png();
    } catch (Throwable $e) {
        send_json(['error' => 'qr error'], 500);
        return;
    }
    http_response_code(200);
    header('Content-Type: image/png');
    header('Content-Length: ' . strlen($png));
    echo $png;
}
