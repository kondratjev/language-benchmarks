<?php
declare(strict_types=1);

// SSE side process on :8002 (SO_REUSEPORT x N processes, like ws.php):
// FrankenPHP's 8 workers cap concurrent streams, so /events is served
// here instead: plain HTTP chunked tick stream, one socket_select loop
// per process. Each client: tick 0 immediately, then every 250 ms.

$server = socket_create(AF_INET, SOCK_STREAM, SOL_TCP);
if ($server === false) {
    exit(1);
}
socket_set_option($server, SOL_SOCKET, SO_REUSEADDR, 1);
socket_set_option($server, SOL_SOCKET, SO_REUSEPORT, 1);
if (!socket_bind($server, '0.0.0.0', 8002) || !socket_listen($server, 8192)) {
    exit(1);
}
socket_set_nonblock($server);

$clients = [];   // id => ['sock','tick','next','buf','req','live']
$head = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n"
    . "Cache-Control: no-cache\r\nTransfer-Encoding: chunked\r\n\r\n";

while (true) {
    $read = [$server];
    foreach ($clients as $c) {
        $read[] = $c['sock'];
    }
    $write = null;
    $except = null;
    $n = @socket_select($read, $write, $except, 0, 100000);
    if ($n === false) {
        break;
    }
    if ($n > 0 && in_array($server, $read, true)) {
        while (($conn = @socket_accept($server)) !== false) {
            socket_set_nonblock($conn);
            socket_set_option($conn, SOL_SOCKET, SO_SNDBUF, 65536);
            $clients[spl_object_id($conn)] = [
                'sock' => $conn,
                'tick' => 0,
                'next' => 0.0,
                'buf' => '',
                'req' => '',
                'live' => false,
            ];
        }
    }
    $now = microtime(true);
    foreach ($clients as $id => $c) {
        if ($n > 0 && in_array($c['sock'], $read, true)) {
            $chunk = @socket_read($c['sock'], 8192);
            if ($chunk === false || $chunk === '') {
                socket_close($c['sock']);
                unset($clients[$id]);
                continue;
            }
            if (!$c['live']) {
                $c['req'] .= $chunk;
                if (str_contains($c['req'], "\r\n\r\n")) {
                    if (str_contains($c['req'], 'GET /events')) {
                        $c['live'] = true;
                        $c['buf'] .= $head;
                        $c['next'] = $now;
                    } else {
                        socket_close($c['sock']);
                        unset($clients[$id]);
                        continue;
                    }
                } elseif (strlen($c['req']) > 16384) {
                    socket_close($c['sock']);
                    unset($clients[$id]);
                    continue;
                }
            }
        }
        if ($c['live'] && $now >= $c['next']) {
            $payload = 'data: {"tick":' . $c['tick'] . "}\n\n";
            $c['buf'] .= dechex(strlen($payload)) . "\r\n" . $payload . "\r\n";
            $c['tick']++;
            $c['next'] = $now + 0.25;
            if (strlen($c['buf']) > 262144) {
                socket_close($c['sock']);
                unset($clients[$id]);
                continue;
            }
        }
        if ($c['buf'] !== '') {
            $written = @socket_write($c['sock'], $c['buf']);
            if ($written === false) {
                socket_close($c['sock']);
                unset($clients[$id]);
                continue;
            }
            $c['buf'] = substr($c['buf'], $written);
        }
        $clients[$id] = $c;
    }
}
