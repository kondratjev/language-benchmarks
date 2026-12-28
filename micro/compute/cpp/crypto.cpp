#include "bench.h"

#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/sha.h>

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

// Crypto workloads: FNV-1a, SHA-256, Ed25519, HMAC, and AES-256-GCM.

void hashSha256()
{
    constexpr size_t HASH_BYTES = 64u * 1024 * 1024;
    std::vector<uint8_t> buf(HASH_BYTES);
    for (size_t i = 0; i < HASH_BYTES; ++i) buf[i] = uint8_t(i * 31 + 7);
    begin();
    unsigned char md[EVP_MAX_MD_SIZE];
    unsigned int len = 0;
    EVP_Digest(buf.data(), buf.size(), md, &len, EVP_sha256(), nullptr);
    report("sha256", elapsedMs(), hexStr(md, len));
}

void hashFnv()
{
    constexpr size_t HASH_BYTES = 64u * 1024 * 1024;
    std::vector<uint8_t> buf(HASH_BYTES);
    for (size_t i = 0; i < HASH_BYTES; ++i) buf[i] = uint8_t(i * 31 + 7);
    begin();
    uint32_t h = fnv1a(buf.data(), buf.size(), 4);
    report("hash", elapsedMs(), std::to_string(h));
}

void ed25519Bench()
{
    constexpr int ITERS = 10000;
    unsigned char seed[32];
    for (int i = 0; i < 32; ++i) seed[i] = static_cast<unsigned char>(i);
    unsigned char msg[64];
    for (int i = 0; i < 64; ++i) msg[i] = static_cast<unsigned char>((i * 7 + 3) & 0xff);
    EVP_PKEY* pkey = EVP_PKEY_new_raw_private_key(EVP_PKEY_ED25519, nullptr, seed, 32);
    unsigned char pub[32];
    size_t pubLen = sizeof(pub);
    EVP_PKEY_get_raw_public_key(pkey, pub, &pubLen);
    EVP_MD_CTX* signCtx = EVP_MD_CTX_new();
    EVP_MD_CTX* verifyCtx = EVP_MD_CTX_new();
    unsigned char sig[64];
    size_t sigLen = 0;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        EVP_DigestSignInit(signCtx, nullptr, nullptr, nullptr, pkey);
        sigLen = sizeof(sig);
        EVP_DigestSign(signCtx, sig, &sigLen, msg, sizeof(msg));
        EVP_DigestVerifyInit(verifyCtx, nullptr, nullptr, nullptr, pkey);
        if (EVP_DigestVerify(verifyCtx, sig, sigLen, msg, sizeof(msg)) != 1) {
            std::fprintf(stderr, "ed25519 verify failed\n");
            std::exit(1);
        }
    }
    uint32_t checksum = (uint32_t(sig[0]) << 24) | (uint32_t(sig[1]) << 16) |
                        (uint32_t(sig[2]) << 8) | uint32_t(sig[3]);
    EVP_MD_CTX_free(signCtx);
    EVP_MD_CTX_free(verifyCtx);
    EVP_PKEY_free(pkey);
    report("ed25519", elapsedMs(), std::to_string(checksum));
}

void hmacBench()
{
    constexpr int ITERS = 20000;
    constexpr size_t MSG_BYTES = 4096;
    unsigned char key[32];
    for (int i = 0; i < 32; ++i) key[i] = static_cast<unsigned char>(i * 7 + 3);
    std::vector<unsigned char> msg(MSG_BYTES);
    for (size_t i = 0; i < MSG_BYTES; ++i) msg[i] = static_cast<unsigned char>(i * 31 + 7);
    unsigned char digest[EVP_MAX_MD_SIZE];
    unsigned int dlen = 0;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        HMAC(EVP_sha256(), key, 32, msg.data(), msg.size(), digest, &dlen);
    }
    report("hmac", elapsedMs(), hexStr(digest, dlen));
}

void aesBench()
{
    constexpr int ITERS = 20000;
    constexpr int MSG_BYTES = 4096;
    unsigned char key[32], nonceBase[8];
    for (int i = 0; i < 32; ++i) key[i] = static_cast<unsigned char>(i * 7 + 3);
    for (int i = 0; i < 8; ++i) nonceBase[i] = static_cast<unsigned char>(i * 3 + 11);
    std::vector<unsigned char> msg(MSG_BYTES);
    for (int i = 0; i < MSG_BYTES; ++i) msg[i] = static_cast<unsigned char>(i * 31 + 7);
    const unsigned char aad[] = "bench-aad-000001";
    std::vector<unsigned char> ct(MSG_BYTES + 16), pt(MSG_BYTES + 16);
    unsigned char nonce[12];
    memcpy(nonce, nonceBase, 8);
    EVP_CIPHER_CTX* ctx = EVP_CIPHER_CTX_new();
    unsigned char tag[16];
    begin();
    for (int it = 0; it < ITERS; ++it) {
        nonce[8] = static_cast<unsigned char>((it >> 24) & 0xff);
        nonce[9] = static_cast<unsigned char>((it >> 16) & 0xff);
        nonce[10] = static_cast<unsigned char>((it >> 8) & 0xff);
        nonce[11] = static_cast<unsigned char>(it & 0xff);
        int len = 0, len2 = 0;
        EVP_EncryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, nullptr, nullptr);
        EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_SET_IVLEN, 12, nullptr);
        EVP_EncryptInit_ex(ctx, nullptr, nullptr, key, nonce);
        EVP_EncryptUpdate(ctx, nullptr, &len, aad, sizeof(aad) - 1);
        EVP_EncryptUpdate(ctx, ct.data(), &len, msg.data(), MSG_BYTES);
        EVP_EncryptFinal_ex(ctx, ct.data() + len, &len2);
        EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_GET_TAG, 16, tag);
        int totalLen = len + len2;

        EVP_DecryptInit_ex(ctx, EVP_aes_256_gcm(), nullptr, nullptr, nullptr);
        EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_SET_IVLEN, 12, nullptr);
        EVP_DecryptInit_ex(ctx, nullptr, nullptr, key, nonce);
        EVP_DecryptUpdate(ctx, nullptr, &len, aad, sizeof(aad) - 1);
        EVP_DecryptUpdate(ctx, pt.data(), &len, ct.data(), totalLen);
        EVP_CIPHER_CTX_ctrl(ctx, EVP_CTRL_GCM_SET_TAG, 16, tag);
        int ok = EVP_DecryptFinal_ex(ctx, pt.data() + len, &len2);
        if (ok != 1 || pt[0] != msg[0] || pt[MSG_BYTES - 1] != msg[MSG_BYTES - 1]) {
            std::fprintf(stderr, "aes failed\n");
            std::exit(1);
        }
    }
    EVP_CIPHER_CTX_free(ctx);
    report("aesgcm", elapsedMs(), hexStr(tag, 16));
}
