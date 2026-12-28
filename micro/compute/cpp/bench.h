#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

// Shared timing/reporting helpers (bench.cpp)
void begin();
double elapsedMs();
void report(const char* name, double ms, const std::string& checksum);
void reportSize(const char* name, double ms, const std::string& checksum, size_t size);
std::string hexStr(const unsigned char* p, size_t n);
uint32_t fnv1a(const unsigned char* data, size_t len, int passes);

// Math
int64_t fib(int64_t n);
int sieve(int n);
void dotBench();
void lruBench();
void matmulBench();
void bigintBench();

// Runtime
void sortBench();
void allocBench();
void spawnBench();

// Crypto
void hashSha256();
void hashFnv();
void ed25519Bench();
void hmacBench();
void aesBench();

// Text
void regexBench();
void jsonBench();
void msgpackBench();
void ndjsonBench(const std::string& path);
void htmlBench();
void base64Bench();
void urlBench();
void datetimeBench();
void jsonschemaBench();

// Compression
void gzipBench();
void brotliBench();
