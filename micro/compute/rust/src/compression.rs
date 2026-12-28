// Gzip and brotli compression benchmarks.
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use flate2::Compression;
use std::io::{Read, Write};

const GZIP_BYTES: usize = 65536;
const GZIP_ITERS: usize = 200;
const BROTLI_ITERS: usize = 200;
const GZIP_PATTERN: &[u8] = b"the quick brown fox jumps over the lazy dog 0123456789\n";

pub(crate) fn pattern_input() -> Vec<u8> {
    let mut input = vec![0u8; GZIP_BYTES];
    for (i, b) in input.iter_mut().enumerate() {
        *b = GZIP_PATTERN[i % GZIP_PATTERN.len()];
    }
    input
}

pub(crate) fn gzip_bench(input: &[u8]) -> (usize, usize, Vec<u8>) {
    let mut acc = 0usize;
    let mut size = 0usize;
    let mut last_out = Vec::new();
    for _ in 0..GZIP_ITERS {
        let mut enc = GzEncoder::new(Vec::new(), Compression::new(6));
        enc.write_all(input).expect("gzip write");
        let compressed = enc.finish().expect("gzip finish");
        size = compressed.len();
        let mut dec = GzDecoder::new(&compressed[..]);
        let mut out = Vec::new();
        dec.read_to_end(&mut out).expect("gzip read");
        acc += out.len();
        last_out = out;
    }
    (acc, size, last_out)
}

pub(crate) fn brotli_bench(input: &[u8]) -> (usize, usize, Vec<u8>) {
    let mut params = brotli::enc::BrotliEncoderParams::default();
    params.quality = 4;
    params.lgwin = 22;
    let mut acc = 0usize;
    let mut size = 0usize;
    let mut last_out = Vec::new();
    for _ in 0..BROTLI_ITERS {
        let mut compressed = Vec::new();
        brotli::BrotliCompress(&mut &input[..], &mut compressed, &params).expect("brotli compress");
        let mut out = Vec::new();
        brotli::BrotliDecompress(&mut &compressed[..], &mut out).expect("brotli decompress");
        acc += out.len();
        size = compressed.len();
        last_out = out;
    }
    (acc, size, last_out)
}
