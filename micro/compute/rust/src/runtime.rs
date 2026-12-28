// Spawn, sort, and allocation benchmarks.
use crate::report;
use std::hint::black_box;
use std::time::Instant;
use tokio::sync::mpsc;

const SORT_N: usize = 2_000_000;
const ALLOC_N: usize = 500_000;
const SPAWN_N: usize = 100_000;

struct AllocRec {
    id: usize,
    v: usize,
}

pub(crate) fn sort_bench() -> u64 {
    let mut arr = vec![0u32; SORT_N];
    let mut x: u32 = 2463534242;
    for slot in arr.iter_mut() {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        *slot = x;
    }
    let start = Instant::now();
    arr.sort_unstable();
    let mut sum: u64 = 0;
    for &v in &arr {
        sum += v as u64;
    }
    report("sort", start, black_box(sum));
    sum
}

pub(crate) fn alloc_bench() -> i64 {
    let start = Instant::now();
    // 10 reps: steady-state timing, same checksum
    let mut total: i64 = 0;
    for _ in 0..10 {
        let mut recs: Vec<AllocRec> = Vec::with_capacity(ALLOC_N);
        for i in 0..ALLOC_N {
            recs.push(AllocRec {
                id: i,
                v: (i * 17) % 1000,
            });
        }
        total = 0;
        for r in &recs {
            if r.id % 2 == 0 {
                total += r.v as i64;
            }
        }
        let _ = black_box(total);
    }
    report("alloc", start, black_box(total));
    total
}

pub(crate) fn spawn_bench() -> i64 {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("tokio runtime");
    let start = Instant::now();
    let total = rt.block_on(async {
        let (tx, mut rx) = mpsc::channel::<i64>(SPAWN_N);
        for i in 0..SPAWN_N {
            let tx = tx.clone();
            tokio::spawn(async move {
                let _ = tx.send(((i * 31 + 7) % 1000) as i64).await;
            });
        }
        drop(tx);
        let mut total: i64 = 0;
        while let Some(v) = rx.recv().await {
            total += v;
        }
        total
    });
    report("spawn", start, black_box(total));
    total
}
