// Self-contained QR Code v2-M (25x25, mask 0) PNG generator.
use crate::http::{json_status, ErrorResp};
use axum::{
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};
use std::io::Write;

const QR_PAYLOAD: &[u8] = b"https://example.com/bench";

fn png_chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    let start = out.len();
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    let crc = crc32fast::hash(&out[start..]);
    out.extend_from_slice(&crc.to_be_bytes());
}

const QR_SIZE: usize = 25;

fn qr_gf_mul(x: u8, y: u8) -> u8 {
    let mut z: u16 = 0;
    let mut i = 7i32;
    while i >= 0 {
        z = (z << 1) ^ ((z >> 7) * 0x11d);
        if y & (1 << i) != 0 {
            z ^= x as u16;
        }
        i -= 1;
    }
    z as u8
}

fn qr_divisor() -> [u8; 16] {
    let mut res = [0u8; 16];
    res[15] = 1;
    let mut root = 1u8;
    for _ in 0..16 {
        for j in 0..16 {
            res[j] = qr_gf_mul(res[j], root);
            if j + 1 < 16 {
                res[j] ^= res[j + 1];
            }
        }
        root = qr_gf_mul(root, 2);
    }
    res
}

fn qr_remainder(data: &[u8], divisor: &[u8; 16]) -> [u8; 16] {
    let mut res = [0u8; 16];
    for &b in data {
        let factor = b ^ res[0];
        res.copy_within(1..16, 0);
        res[15] = 0;
        for i in 0..16 {
            res[i] ^= qr_gf_mul(divisor[i], factor);
        }
    }
    res
}

fn qr_codewords(payload: &[u8]) -> [u8; 44] {
    let mut bits = [0u8; 224];
    let mut blen = 0usize;
    let append_bits = |v: u32, n: usize, bits: &mut [u8; 224], blen: &mut usize| {
        for k in (0..n).rev() {
            bits[*blen] = ((v >> k) & 1) as u8;
            *blen += 1;
        }
    };
    append_bits(0x4, 4, &mut bits, &mut blen);
    append_bits(payload.len() as u32, 8, &mut bits, &mut blen);
    for &b in payload {
        append_bits(b as u32, 8, &mut bits, &mut blen);
    }
    for _ in 0..4 {
        if blen >= 224 {
            break;
        }
        bits[blen] = 0;
        blen += 1;
    }
    while blen % 8 != 0 {
        bits[blen] = 0;
        blen += 1;
    }
    let mut dc = [0u8; 28];
    let full = blen / 8;
    for i in 0..full {
        let mut v = 0u8;
        for j in 0..8 {
            v = (v << 1) | bits[i * 8 + j];
        }
        dc[i] = v;
    }
    let pads = [0xECu8, 0x11];
    for (k, pos) in (full..28).enumerate() {
        dc[pos] = pads[k % 2];
    }
    let ec = qr_remainder(&dc, &qr_divisor());
    let mut out = [0u8; 44];
    out[..28].copy_from_slice(&dc);
    out[28..].copy_from_slice(&ec);
    out
}

struct QrBuilder {
    modules: [[bool; QR_SIZE]; QR_SIZE],
    is_func: [[bool; QR_SIZE]; QR_SIZE],
}

impl QrBuilder {
    fn set_func(&mut self, x: i32, y: i32, dark: bool) {
        if x < 0 || y < 0 || x >= QR_SIZE as i32 || y >= QR_SIZE as i32 {
            return;
        }
        self.modules[y as usize][x as usize] = dark;
        self.is_func[y as usize][x as usize] = true;
    }

    fn finder(&mut self, cx: i32, cy: i32) {
        for dy in -4i32..=4 {
            for dx in -4i32..=4 {
                let dist = dx.abs().max(dy.abs());
                self.set_func(cx + dx, cy + dy, dist != 2 && dist != 4);
            }
        }
    }

    fn alignment(&mut self, cx: i32, cy: i32) {
        for dy in -2i32..=2 {
            for dx in -2i32..=2 {
                let dist = dx.abs().max(dy.abs());
                self.set_func(cx + dx, cy + dy, dist != 1);
            }
        }
    }

    fn format(&mut self, mask: u32) {
        let data = mask;
        let mut rem = data;
        for _ in 0..10 {
            rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        }
        let bits = ((data << 10) | rem) ^ 0x5412;
        let bit = |i: i32| (bits >> i) & 1 != 0;
        for i in 0..6 {
            self.set_func(8, i, bit(i));
        }
        self.set_func(8, 7, bit(6));
        self.set_func(8, 8, bit(7));
        self.set_func(7, 8, bit(8));
        for i in 9..15 {
            self.set_func(14 - i, 8, bit(i));
        }
        for i in 0..8 {
            self.set_func(24 - i, 8, bit(i));
        }
        for i in 8..15 {
            self.set_func(8, 25 - 15 + i, bit(i));
        }
        self.set_func(8, 25 - 8, true);
    }
}

fn build_qr_matrix(payload: &[u8]) -> [[bool; QR_SIZE]; QR_SIZE] {
    let mut q = QrBuilder {
        modules: [[false; QR_SIZE]; QR_SIZE],
        is_func: [[false; QR_SIZE]; QR_SIZE],
    };
    let cws = qr_codewords(payload);
    for i in 0..QR_SIZE {
        let even = i % 2 == 0;
        q.set_func(6, i as i32, even);
        q.set_func(i as i32, 6, even);
    }
    q.finder(3, 3);
    q.finder(QR_SIZE as i32 - 4, 3);
    q.finder(3, QR_SIZE as i32 - 4);
    q.alignment(18, 18);
    q.format(0);
    let mut bit_stream = [0u8; 352];
    let mut bpos = 0usize;
    for &b in &cws {
        for k in (0..8).rev() {
            bit_stream[bpos] = (b >> k) & 1;
            bpos += 1;
        }
    }
    let mut idx = 0usize;
    let mut right = 24i32;
    while right >= 1 {
        if right == 6 {
            right = 5;
        }
        for vert in 0..QR_SIZE {
            for j in 0..2 {
                let x = (right - j) as usize;
                let upward = ((right + 1) & 2) == 0;
                let y = if upward { QR_SIZE - 1 - vert } else { vert };
                if !q.is_func[y][x] && idx < bit_stream.len() {
                    q.modules[y][x] = bit_stream[idx] == 1;
                    idx += 1;
                }
            }
        }
        right -= 2;
    }
    for y in 0..QR_SIZE {
        for x in 0..QR_SIZE {
            if !q.is_func[y][x] && (x + y) % 2 == 0 {
                q.modules[y][x] = !q.modules[y][x];
            }
        }
    }
    q.format(0);
    q.modules
}

pub(crate) async fn qr() -> Response {
    let matrix = build_qr_matrix(QR_PAYLOAD);
    let modules = QR_SIZE;
    const BORDER: usize = 4;
    const SCALE: usize = 12;
    let size = (modules + BORDER * 2) * SCALE;
    let row_bytes = size.div_ceil(8);
    let stride = 1 + row_bytes;
    let tail = row_bytes * 8 - size;
    let mut white = vec![0xffu8; row_bytes];
    if tail > 0 {
        white[row_bytes - 1] = 0xffu8 << tail;
    }
    let mut raw = Vec::with_capacity(stride * size);
    let mut row = white.clone();
    let push_rows = |row: &[u8], count: usize, out: &mut Vec<u8>| {
        let mut line = Vec::with_capacity(stride);
        line.push(0u8);
        line.extend_from_slice(row);
        for _ in 0..count {
            out.extend_from_slice(&line);
        }
    };
    push_rows(&white, BORDER * SCALE, &mut raw);
    for my in 0..modules {
        row.copy_from_slice(&white);
        for mx in 0..modules {
            if matrix[my][mx] {
                let start = (BORDER + mx) * SCALE;
                for x in start..start + SCALE {
                    row[x / 8] &= !(0x80u8 >> (x % 8));
                }
            }
        }
        push_rows(&row, SCALE, &mut raw);
    }
    push_rows(&white, BORDER * SCALE, &mut raw);
    let mut zlib = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());
    if zlib.write_all(&raw).is_err() {
        return json_status(
            StatusCode::INTERNAL_SERVER_ERROR,
            ErrorResp { error: "qr error" },
        );
    }
    let idat = match zlib.finish() {
        Ok(v) => v,
        Err(_) => {
            return json_status(
                StatusCode::INTERNAL_SERVER_ERROR,
                ErrorResp { error: "qr error" },
            )
        }
    };
    let mut png = Vec::with_capacity(idat.len() + 128);
    png.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);
    let mut ihdr = [0u8; 13];
    ihdr[0..4].copy_from_slice(&(size as u32).to_be_bytes());
    ihdr[4..8].copy_from_slice(&(size as u32).to_be_bytes());
    ihdr[8] = 1;
    ihdr[9] = 0;
    png_chunk(&mut png, b"IHDR", &ihdr);
    png_chunk(&mut png, b"IDAT", &idat);
    png_chunk(&mut png, b"IEND", &[]);
    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, "image/png")],
        png,
    )
        .into_response()
}
