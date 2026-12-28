#include "bench.h"

#include <boost/multiprecision/cpp_int.hpp>
#include <cmath>
#include <cstdint>
#include <deque>
#include <string>
#include <unordered_map>
#include <vector>

// Numeric kernels: fibonacci, sieve, dot, matmul, LRU, and bigint.

int64_t fib(int64_t n)
{
    if (n < 2) return n;
    return fib(n - 1) + fib(n - 2);
}

int sieve(int n)
{
    std::vector<uint8_t> composite(static_cast<size_t>(n), 0);
    int count = 0;
    for (int i = 2; i < n; ++i) {
        if (!composite[i]) {
            ++count;
            if (static_cast<int64_t>(i) * i < n) {
                for (int j = i * i; j < n; j += i) composite[j] = 1;
            }
        }
    }
    return count;
}

void dotBench()
{
    constexpr int DOT_N = 4000000;
    std::vector<double> a(DOT_N), b(DOT_N);
    for (int i = 0; i < DOT_N; ++i) {
        a[i] = double(i % 1024) * 0.5;
        b[i] = double((i * 31 + 7) % 1024) * 0.25;
    }
    begin();
    // 5 reps of timed sum; checksum from a single dot product.
    double sum = 0.0;
    for (int rep = 0; rep < 5; ++rep) {
        sum = 0.0;
        for (int i = 0; i < DOT_N; ++i) sum += a[i] * b[i];
    }
    int64_t checksum = static_cast<int64_t>(std::llround(sum * 8.0));
    report("dot", elapsedMs(), std::to_string(checksum));
}

struct LruNode {
    uint32_t key;
    uint32_t val;
    LruNode* prev;
    LruNode* next;
};

void lruBench()
{
    constexpr int LRU_CAP = 4096;
    constexpr int LRU_OPS = 500000;
    constexpr int LRU_KEYS = 100000;
    std::unordered_map<uint32_t, LruNode*> cache;
    cache.reserve(LRU_CAP * 2);
    std::deque<LruNode> nodes;
    LruNode* head = nullptr;
    LruNode* tail = nullptr;
    auto unlink = [&](LruNode* n) {
        if (n->prev) n->prev->next = n->next; else head = n->next;
        if (n->next) n->next->prev = n->prev; else tail = n->prev;
        n->prev = n->next = nullptr;
    };
    auto pushFront = [&](LruNode* n) {
        n->next = head;
        if (head) head->prev = n; else tail = n;
        head = n;
    };
    begin();
    int64_t acc = 0;
    uint32_t x = 2463534242u;
    for (int op = 0; op < LRU_OPS; ++op) {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        uint32_t key = x % LRU_KEYS;
        auto it = cache.find(key);
        if (it != cache.end()) {
            LruNode* n = it->second;
            acc += n->val;
            if (n != head) { unlink(n); pushFront(n); }
        } else {
            nodes.push_back(LruNode{key, uint32_t((op * 31 + 7) % 1000), nullptr, nullptr});
            LruNode* n = &nodes.back();
            cache[key] = n;
            pushFront(n);
            if (static_cast<int>(cache.size()) > LRU_CAP) {
                LruNode* old = tail;
                unlink(old);
                cache.erase(old->key);
                acc += old->val;
            }
        }
    }
    report("lru", elapsedMs(), std::to_string(acc));
}

void matmulBench()
{
    constexpr int MM = 120;
    std::vector<double> a(MM * MM), b(MM * MM), c(MM * MM);
    for (int i = 0; i < MM; ++i) {
        for (int j = 0; j < MM; ++j) {
            a[i * MM + j] = double((i * 31 + j * 17) % 1000) / 1000.0;
            b[i * MM + j] = double((i * 13 + j * 29) % 1000) / 1000.0;
        }
    }
    begin();
    double total = 0;
    for (int it = 0; it < 3; ++it) {
        total = 0;
        for (int i = 0; i < MM; ++i) {
            const double* ai = &a[i * MM];
            double* ci = &c[i * MM];
            for (int j = 0; j < MM; ++j) {
                double sum = 0;
                for (int k = 0; k < MM; ++k) sum += ai[k] * b[k * MM + j];
                ci[j] = sum;
                total += sum;
            }
        }
    }
    int64_t checksum = static_cast<int64_t>(std::llround(total * 1000.0));
    report("matmul", elapsedMs(), std::to_string(checksum));
}

void bigintBench()
{
    using boost::multiprecision::cpp_int;
    begin();
    cpp_int acc = 1;
    for (int i = 2; i <= 2000; ++i) acc *= i;
    cpp_int mod = acc % 1000000007;
    report("bigint", elapsedMs(), std::to_string(mod.convert_to<int64_t>()));
}
