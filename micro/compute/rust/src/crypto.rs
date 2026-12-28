// Hashing and cryptography benchmarks.
use crate::{hex, report};
use ed25519_dalek::{Signer, SigningKey, Verifier};
use hmac::{Hmac, Mac};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use sha2::{Digest, Sha256};
use std::hint::black_box;
use std::time::Instant;

pub(crate) const HASH_BYTES: usize = 64 * 1024 * 1024;
pub(crate) const HASH_PASSES: usize = 4;
const ED_ITERS: usize = 10_000;
const HMAC_ITERS: usize = 20_000;
const HMAC_MSG_BYTES: usize = 4096;
const AES_ITERS: usize = 20_000;
const AES_MSG_BYTES: usize = 4096;
type HmacSha256 = Hmac<Sha256>;

pub(crate) fn fnv1a(buf: &[u8], passes: usize) -> u32 {
    let mut h: u32 = 2166136261;
    for _ in 0..passes {
        for &b in buf {
            h ^= b as u32;
            h = h.wrapping_mul(16777619);
        }
    }
    h
}

pub(crate) fn sha256_digest(buf: &[u8]) -> [u8; 32] {
    Sha256::digest(buf).into()
}

pub(crate) fn ed25519_bench() -> u32 {
    let mut seed = [0u8; 32];
    for (i, b) in seed.iter_mut().enumerate() {
        *b = i as u8;
    }
    let mut msg = [0u8; 64];
    for (i, b) in msg.iter_mut().enumerate() {
        *b = ((i * 7 + 3) & 0xff) as u8;
    }
    let sk = SigningKey::from_bytes(&seed);
    let vk = sk.verifying_key();
    let start = Instant::now();
    let mut sig_bytes = [0u8; 64];
    for _ in 0..ED_ITERS {
        let sig = sk.sign(&msg);
        vk.verify(&msg, &sig).expect("ed25519 verify failed");
        sig_bytes = sig.to_bytes();
    }
    let checksum = u32::from_be_bytes(sig_bytes[0..4].try_into().unwrap());
    report("ed25519", start, black_box(checksum));
    checksum
}

pub(crate) fn hmac_bench() {
    let mut key = [0u8; 32];
    for (i, b) in key.iter_mut().enumerate() {
        *b = (i * 7 + 3) as u8;
    }
    let mut msg = vec![0u8; HMAC_MSG_BYTES];
    for (i, b) in msg.iter_mut().enumerate() {
        *b = (i * 31 + 7) as u8;
    }
    let start = Instant::now();
    let mut digest = [0u8; 32];
    for _ in 0..HMAC_ITERS {
        let mut mac = <HmacSha256 as Mac>::new_from_slice(&key).expect("hmac key");
        mac.update(black_box(&msg));
        let out = mac.finalize().into_bytes();
        digest.copy_from_slice(&out);
    }
    report("hmac", start, hex(&digest));
}

pub(crate) fn aes_bench() {
    let mut key = [0u8; 32];
    for (i, b) in key.iter_mut().enumerate() {
        *b = (i * 7 + 3) as u8;
    }
    let mut nonce = [0u8; 12];
    for (i, b) in nonce.iter_mut().enumerate() {
        *b = (i * 3 + 11) as u8;
    }
    let mut msg = vec![0u8; AES_MSG_BYTES];
    for (i, b) in msg.iter_mut().enumerate() {
        *b = (i * 31 + 7) as u8;
    }
    let aad = b"bench-aad-000001";
    // ring AES-256-GCM uses ARMv8 crypto extensions; the pure-Rust aes-gcm
    // crate has no asm path on aarch64 and was ~20x slower. Output bytes
    // (incl. tag) are identical: AES-GCM is a standardized construction.
    let cipher = LessSafeKey::new(UnboundKey::new(&AES_256_GCM, &key).expect("aes key"));
    let mut ct: Vec<u8> = Vec::with_capacity(AES_MSG_BYTES + 16);
    let start = Instant::now();
    for it in 0..AES_ITERS {
        nonce[8..12].copy_from_slice(&(it as u32).to_be_bytes());
        ct.clear();
        ct.extend_from_slice(&msg);
        cipher
            .seal_in_place_append_tag(Nonce::assume_unique_for_key(nonce), Aad::from(aad), &mut ct)
            .expect("aes encrypt");
        let mut pt = ct.clone();
        let opened = cipher
            .open_in_place(Nonce::assume_unique_for_key(nonce), Aad::from(aad), &mut pt)
            .expect("aes decrypt");
        if opened.len() != msg.len()
            || opened[0] != msg[0]
            || opened[opened.len() - 1] != msg[msg.len() - 1]
        {
            panic!("aes failed");
        }
    }
    report("aesgcm", start, hex(&ct[ct.len() - 16..]));
}
