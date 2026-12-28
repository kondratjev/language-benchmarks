#include "bench.h"

#include <algorithm>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

// Runtime workloads: sort, alloc, and spawn.

void sortBench()
{
    constexpr int SORT_N = 2000000;
    std::vector<uint32_t> arr(SORT_N);
    uint32_t x = 2463534242u;
    for (int i = 0; i < SORT_N; ++i) {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        arr[i] = x;
    }
    begin();
    std::sort(arr.begin(), arr.end());
    uint64_t sum = 0;
    for (uint32_t v : arr) sum += v;
    report("sort", elapsedMs(), std::to_string(sum));
}

void allocBench()
{
    struct Rec { int id; int v; };
    constexpr int N = 500000;
    // 10 reps: rebuild fresh records each rep; report single-build total.
    int64_t total = 0;
    begin();
    for (int rep = 0; rep < 10; ++rep) {
        std::vector<Rec> recs;
        recs.reserve(N);
        for (int i = 0; i < N; ++i) recs.push_back(Rec{i, (i * 17) % 1000});
        total = 0;
        for (const auto& r : recs) if (r.id % 2 == 0) total += r.v;
    }
    report("alloc", elapsedMs(), std::to_string(total));
}

void spawnBench()
{
    constexpr int SPAWN_N = 100000;
    constexpr int THREADS = 4;
    struct Task { uint32_t i; Task* next; };
    std::mutex mu;
    std::condition_variable cv;
    Task* head = nullptr;
    Task* tail = nullptr;
    int spawned = 0;
    int64_t sums[THREADS] = {};
    bool done = false;
    auto worker = [&](int slot) {
        int64_t sum = 0;
        while (true) {
            Task* t = nullptr;
            {
                std::unique_lock<std::mutex> lk(mu);
                cv.wait(lk, [&] { return head != nullptr || done; });
                if (head) {
                    t = head;
                    head = t->next;
                    if (!head) tail = nullptr;
                } else {
                    break;
                }
            }
            sum += int64_t((uint64_t(t->i) * 31 + 7) % 1000);
            delete t;
        }
        sums[slot] = sum;
    };
    begin();
    std::vector<std::thread> workers;
    for (int i = 0; i < THREADS; ++i) workers.emplace_back(worker, i);
    for (int i = 0; i < SPAWN_N; ++i) {
        Task* t = new Task{uint32_t(i), nullptr};
        {
            std::lock_guard<std::mutex> lk(mu);
            if (tail) tail->next = t; else head = t;
            tail = t;
        }
        cv.notify_one();
        spawned++;
    }
    {
        std::lock_guard<std::mutex> lk(mu);
        done = true;
    }
    cv.notify_all();
    for (auto& th : workers) th.join();
    int64_t total = 0;
    for (auto s : sums) total += s;
    report("spawn", elapsedMs(), std::to_string(total));
}
