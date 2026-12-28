import asyncio
import struct
import zlib

from aiohttp import web

from web_util import json_resp

QR_PAYLOAD = "https://example.com/bench"
QR_SCALE = 12
QR_BORDER = 4
QR_SIZE = 25


_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_v = 1
for _i in range(255):
    _GF_EXP[_i] = _v
    _GF_LOG[_v] = _i
    _v <<= 1
    if _v & 0x100:
        _v ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def qr_gf_mul(x: int, y: int) -> int:
    if x == 0 or y == 0:
        return 0
    return _GF_EXP[_GF_LOG[x] + _GF_LOG[y]]


def qr_divisor() -> list[int]:
    res = [0] * 16
    res[15] = 1
    root = 1
    for _ in range(16):
        for j in range(16):
            res[j] = qr_gf_mul(res[j], root)
            if j + 1 < 16:
                res[j] ^= res[j + 1]
        root = qr_gf_mul(root, 2)
    return res


_QR_DIVISOR = qr_divisor()


def qr_remainder(data: list[int], divisor: list[int]) -> list[int]:
    res = [0] * 16
    for b in data:
        factor = b ^ res[0]
        res[0:15] = res[1:16]
        res[15] = 0
        for i in range(16):
            res[i] ^= qr_gf_mul(divisor[i], factor)
    return res


def qr_codewords(payload: bytes) -> list[int]:
    bits = [0] * 224
    blen = 0

    def append_bits(v: int, n: int) -> None:
        nonlocal blen
        for k in range(n - 1, -1, -1):
            bits[blen] = (v >> k) & 1
            blen += 1

    append_bits(0x4, 4)
    append_bits(len(payload), 8)
    for b in payload:
        append_bits(b, 8)
    for _ in range(4):
        if blen >= 224:
            break
        bits[blen] = 0
        blen += 1
    while blen % 8:
        bits[blen] = 0
        blen += 1
    dc = [0] * 28
    full = blen // 8
    for i in range(full):
        v = 0
        for j in range(8):
            v = (v << 1) | bits[i * 8 + j]
        dc[i] = v
    pads = (0xEC, 0x11)
    for k, pos in enumerate(range(full, 28)):
        dc[pos] = pads[k % 2]
    return dc + qr_remainder(dc, _QR_DIVISOR)


def _init_qr_layout():
    modules = bytearray(QR_SIZE * QR_SIZE)
    is_func = bytearray(QR_SIZE * QR_SIZE)

    def set_func(x: int, y: int, dark: bool) -> None:
        if x < 0 or y < 0 or x >= QR_SIZE or y >= QR_SIZE:
            return
        modules[y * QR_SIZE + x] = 1 if dark else 0
        is_func[y * QR_SIZE + x] = 1

    def finder(cx: int, cy: int) -> None:
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                dist = max(abs(dx), abs(dy))
                set_func(cx + dx, cy + dy, dist != 2 and dist != 4)

    def alignment(cx: int, cy: int) -> None:
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                dist = max(abs(dx), abs(dy))
                set_func(cx + dx, cy + dy, dist != 1)

    rem = 0
    for _ in range(10):
        rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    bits = rem ^ 0x5412

    def bit(i: int) -> bool:
        return ((bits >> i) & 1) != 0

    for i in range(6):
        set_func(8, i, bit(i))
    set_func(8, 7, bit(6))
    set_func(8, 8, bit(7))
    set_func(7, 8, bit(8))
    for i in range(9, 15):
        set_func(14 - i, 8, bit(i))
    for i in range(8):
        set_func(24 - i, 8, bit(i))
    for i in range(8, 15):
        set_func(8, 25 - 15 + i, bit(i))
    set_func(8, 25 - 8, True)

    for i in range(QR_SIZE):
        even = i % 2 == 0
        set_func(6, i, even)
        set_func(i, 6, even)
    finder(3, 3)
    finder(QR_SIZE - 4, 3)
    finder(3, QR_SIZE - 4)
    alignment(18, 18)

    place = []
    right = 24
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(QR_SIZE):
            for j in range(2):
                x = right - j
                upward = ((right + 1) & 2) == 0
                y = QR_SIZE - 1 - vert if upward else vert
                idx = y * QR_SIZE + x
                if not is_func[idx] and len(place) < 352:
                    place.append(idx)
        right -= 2
    mask = [
        y * QR_SIZE + x
        for y in range(QR_SIZE)
        for x in range(QR_SIZE)
        if not is_func[y * QR_SIZE + x] and (x + y) % 2 == 0
    ]
    return modules, place, mask


_QR_BASE, _QR_PLACE, _QR_MASK = _init_qr_layout()


def build_qr_matrix(payload: bytes) -> bytearray:
    modules = bytearray(_QR_BASE)
    cws = qr_codewords(payload)
    pos = 0
    for b in cws:
        for k in range(7, -1, -1):
            if (b >> k) & 1:
                modules[_QR_PLACE[pos]] = 1
            pos += 1
    for idx in _QR_MASK:
        modules[idx] ^= 1
    return modules


def make_qr_png() -> bytes:
    modules = build_qr_matrix(QR_PAYLOAD.encode())
    n = QR_SIZE
    px = (n + 2 * QR_BORDER) * QR_SCALE
    rb = (px + 7) // 8
    tail = rb * 8 - px
    white = bytearray(b"\xff" * rb)
    if tail:
        white[rb - 1] = (0xFF << tail) & 0xFF
    line_white = b"\x00" + bytes(white)
    border_rows = line_white * (QR_BORDER * QR_SCALE)
    side = "1" * (QR_BORDER * QR_SCALE)
    raw = bytearray(border_rows)
    for my in range(n):
        base = my * n
        bits = (
            side
            + "".join(
                "0" * QR_SCALE if modules[base + mx] else "1" * QR_SCALE
                for mx in range(n)
            )
            + side
        )
        line = b"\x00" + ((int(bits, 2) << tail).to_bytes(rb, "big"))
        raw.extend(line * QR_SCALE)
    raw.extend(border_rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", px, px, 1, 0, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 1)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


async def qr(_request):
    try:
        png = await asyncio.to_thread(make_qr_png)
    except Exception:
        return json_resp({"error": "qr error"}, 500)
    return web.Response(body=png, content_type="image/png")
