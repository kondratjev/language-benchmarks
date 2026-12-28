<?php
declare(strict_types=1);

// FALLBACK (Ratchet infeasible: cboden/ratchet 0.4.4 and the plesk fork both
// pin guzzlehttp/psr7 ^2, advisory-blocked by current Composer and a downgrade
// of the AWS SDK's psr7 ^3): hand-rolled RFC6455 handshake+framing over
// ext-sockets, as side processes on port 8001 with SO_REUSEPORT (FrankenPHP
// worker mode cannot upgrade to WS; other routes stay on FrankenPHP :8000).
// Per-process socket_select loop (~1000 streams/process by FD_SETSIZE):
// 101 handshake, tick0 then a text frame every 250ms, ping->pong, close on EOF.

function ws_frame(string $payload, int $opcode = 1): string
{
    $len = strlen($payload);
    $head = chr(0x80 | $opcode);
    if ($len < 126) {
        $head .= chr($len);
    } elseif ($len < 65536) {
        $head .= chr(126) . pack('n', $len);
    } else {
        $head .= chr(127) . pack('J', $len);
    }
    return $head . $payload;
}

$server = socket_create(AF_INET, SOCK_STREAM, SOL_TCP);
if ($server === false) {
    exit(1);
}
socket_set_option($server, SOL_SOCKET, SO_REUSEADDR, 1);
socket_set_option($server, SOL_SOCKET, SO_REUSEPORT, 1);
if (!socket_bind($server, '0.0.0.0', 8001) || !socket_listen($server, 8192)) {
    exit(1);
}
socket_set_nonblock($server);

/** clients keyed by spl_object_id: [sock, buf, out, hs(bool), tick, next(float), closing(bool), bcast(bool)] */
$clients = [];

while (true) {
    $read = [$server];
    $now = microtime(true);
    $timeoutUs = 250000;
    foreach ($clients as $c) {
        $read[] = $c['sock'];
        if ($c['hs'] && !$c['closing'] && empty($c['bcast'])) {
            $until = (int)(($c['next'] - $now) * 1_000_000);
            if ($until < $timeoutUs) {
                $timeoutUs = max(0, $until);
            }
        }
    }
    $write = null;
    $except = null;
    $n = @socket_select($read, $write, $except, intdiv($timeoutUs, 1_000_000), $timeoutUs % 1_000_000);
    if ($n === false) {
        break;
    }
    $now = microtime(true);

    if ($n > 0) {
        foreach ($read as $sock) {
            if ($sock === $server) {
                while (($conn = @socket_accept($server)) !== false) {
                    socket_set_nonblock($conn);
                    socket_set_option($conn, SOL_SOCKET, SO_SNDBUF, 65536);
                    $clients[spl_object_id($conn)] = ['sock' => $conn, 'buf' => '', 'out' => '', 'hs' => false, 'tick' => 0, 'next' => 0.0, 'closing' => false, 'bcast' => false];
                }
                continue;
            }
            $id = spl_object_id($sock);
            if (!isset($clients[$id])) {
                continue;
            }
            $data = @socket_read($sock, 16384);
            if ($data === false) {
                if (socket_last_error($sock) === SOCKET_EAGAIN) {
                    continue;
                }
                socket_close($sock);
                unset($clients[$id]);
                continue;
            }
            if ($data === '') {
                socket_close($sock);
                unset($clients[$id]);
                continue;
            }
            $clients[$id]['buf'] .= $data;

            if (!$clients[$id]['hs']) {
                $end = strpos($clients[$id]['buf'], "\r\n\r\n");
                if ($end === false) {
                    if (strlen($clients[$id]['buf']) > 16384) {
                        socket_close($sock);
                        unset($clients[$id]);
                    }
                    continue;
                }
                $head = substr($clients[$id]['buf'], 0, $end);
                $clients[$id]['buf'] = substr($clients[$id]['buf'], $end + 4);
                $lines = explode("\r\n", $head);
                $first = $lines[0] ?? '';
                $key = '';
                foreach ($lines as $line) {
                    if (stripos($line, 'Sec-WebSocket-Key:') === 0) {
                        $key = trim(substr($line, strlen('Sec-WebSocket-Key:')));
                    }
                }
                $path = '';
                if (preg_match('#^\S+ (\S+)#', $first, $m) === 1) {
                    $path = parse_url($m[1], PHP_URL_PATH) ?: '';
                }
                if (($path !== '/ws' && $path !== '/ws-broadcast') || $key === '') {
                    $clients[$id]['out'] .= "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                    $clients[$id]['closing'] = true;
                    continue;
                }
                $accept = base64_encode(sha1($key . '258EAFA5-E914-47DA-95CA-C5AB0DC85B11', true));
                $clients[$id]['out'] .= "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $accept\r\n\r\n";
                $clients[$id]['hs'] = true;
                if ($path === '/ws-broadcast') {
                    // In-process registry only (this side process's $clients
                    // with bcast=true); no cross-process fan-out.
                    $clients[$id]['bcast'] = true;
                } else {
                    $clients[$id]['out'] .= ws_frame('{"tick":0}');
                    $clients[$id]['tick'] = 1;
                    $clients[$id]['next'] = $now + 0.25;
                }
            }

            // parse client frames (masked): ping->pong, close->close, rest ignored
            while (isset($clients[$id]) && strlen($clients[$id]['buf']) >= 2) {
                $buf = $clients[$id]['buf'];
                $opcode = ord($buf[0]) & 0x0f;
                $masked = (ord($buf[1]) & 0x80) !== 0;
                $len = ord($buf[1]) & 0x7f;
                $off = 2;
                if ($len === 126) {
                    if (strlen($buf) < 4) break;
                    $len = unpack('n', substr($buf, 2, 2))[1];
                    $off = 4;
                } elseif ($len === 127) {
                    if (strlen($buf) < 10) break;
                    $len = unpack('J', substr($buf, 2, 8))[1];
                    $off = 10;
                }
                if ($masked) {
                    if (strlen($buf) < $off + 4) break;
                    $off += 4;
                }
                if (strlen($buf) < $off + $len) break;
                $payload = substr($buf, $off, $len);
                if ($masked) {
                    $mask = substr($buf, $off - 4, 4);
                    $len2 = strlen($payload);
                    for ($i = 0; $i < $len2; $i++) {
                        $payload[$i] = $payload[$i] ^ $mask[$i % 4];
                    }
                }
                $clients[$id]['buf'] = substr($buf, $off + $len);
                if ($opcode === 9) {
                    $clients[$id]['out'] .= ws_frame($payload, 10);
                } elseif ($opcode === 8) {
                    $clients[$id]['out'] .= ws_frame('', 8);
                    $clients[$id]['closing'] = true;
                    $clients[$id]['buf'] = '';
                    break;
                } elseif (($opcode === 1 || $opcode === 2) && !empty($clients[$id]['bcast'])) {
                    $frame = ws_frame($payload);
                    foreach ($clients as $peerId => $peer) {
                        if ($peer['hs'] && !empty($peer['bcast']) && !$peer['closing']) {
                            $clients[$peerId]['out'] .= $frame;
                        }
                    }
                }
            }
        }
    }

    // due ticks
    foreach ($clients as $id => $c) {
        if ($c['hs'] && !$c['closing'] && empty($c['bcast']) && $now >= $c['next']) {
            $clients[$id]['out'] .= ws_frame('{"tick":' . $c['tick'] . '}');
            $clients[$id]['tick']++;
            $clients[$id]['next'] += 0.25;
            if ($clients[$id]['next'] <= $now) {
                $clients[$id]['next'] = $now + 0.25;
            }
        }
    }

    // flush
    foreach ($clients as $id => $c) {
        if ($c['out'] !== '') {
            $written = @socket_write($c['sock'], $c['out']);
            if ($written === false) {
                if (socket_last_error($c['sock']) === SOCKET_EAGAIN) {
                    continue;
                }
                socket_close($c['sock']);
                unset($clients[$id]);
                continue;
            }
            if ($written > 0) {
                $clients[$id]['out'] = substr($c['out'], $written);
            }
        }
        if ($clients[$id]['closing'] && $clients[$id]['out'] === '') {
            socket_close($c['sock']);
            unset($clients[$id]);
        }
    }
}
