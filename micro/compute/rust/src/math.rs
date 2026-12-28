// Numeric kernels: fibonacci, sieve, dot, matmul, and LRU.
use crate::report;
use num_bigint::BigUint;
use std::collections::HashMap;
use std::hint::black_box;
use std::time::Instant;

pub(crate) const FIB_N: u64 = 38;
pub(crate) const SIEVE_N: usize = 50_000_000;
const DOT_N: usize = 4_000_000;
const LRU_CAP: usize = 4096;
const LRU_OPS: usize = 500_000;
const LRU_KEYS: u32 = 100_000;
const MM_N: usize = 120;
const MM_ITERS: usize = 3;

pub(crate) fn fib(n: u64) -> u64 {
    if n < 2 {
        n
    } else {
        fib(n - 1) + fib(n - 2)
    }
}

pub(crate) fn sieve(n: usize) -> u64 {
    let mut composite = vec![0u8; n];
    let mut count: u64 = 0;
    let mut i = 2usize;
    while i < n {
        if composite[i] == 0 {
            count += 1;
            let ii = i * i;
            if ii < n {
                let mut j = ii;
                while j < n {
                    composite[j] = 1;
                    j += i;
                }
            }
        }
        i += 1;
    }
    count
}

pub(crate) fn dot_bench() -> i64 {
    let mut a = vec![0.0f64; DOT_N];
    let mut b = vec![0.0f64; DOT_N];
    for i in 0..DOT_N {
        a[i] = (i % 1024) as f64 * 0.5;
        b[i] = ((i * 31 + 7) % 1024) as f64 * 0.25;
    }
    let start = Instant::now();
    // 5 reps: steady-state timing, same checksum
    let mut sum = 0.0f64;
    for _ in 0..5 {
        sum = 0.0;
        for i in 0..DOT_N {
            sum += a[i] * b[i];
        }
        let _ = black_box(sum);
    }
    let checksum = (sum * 8.0).round() as i64;
    report("dot", start, black_box(checksum));
    checksum
}

pub(crate) fn matmul_bench() {
    let mut a = vec![vec![0f64; MM_N]; MM_N];
    let mut b = vec![vec![0f64; MM_N]; MM_N];
    let mut c = vec![vec![0f64; MM_N]; MM_N];
    for i in 0..MM_N {
        for j in 0..MM_N {
            a[i][j] = ((i * 31 + j * 17) % 1000) as f64 / 1000.0;
            b[i][j] = ((i * 13 + j * 29) % 1000) as f64 / 1000.0;
        }
    }
    let start = Instant::now();
    let mut total = 0f64;
    for _ in 0..MM_ITERS {
        total = 0.0;
        for i in 0..MM_N {
            for j in 0..MM_N {
                let mut sum = 0f64;
                for k in 0..MM_N {
                    sum += a[i][k] * b[k][j];
                }
                c[i][j] = sum;
                total += sum;
            }
        }
    }
    let checksum = (black_box(total) * 1000.0).round() as i64;
    report("matmul", start, checksum);
}

struct LNode {
    key: u32,
    val: u32,
    prev: i32,
    next: i32,
}

fn lru_unlink(nodes: &mut [LNode], head: &mut i32, tail: &mut i32, idx: usize) {
    let p = nodes[idx].prev;
    let n = nodes[idx].next;
    if p != -1 {
        nodes[p as usize].next = n;
    } else {
        *head = n;
    }
    if n != -1 {
        nodes[n as usize].prev = p;
    } else {
        *tail = p;
    }
    nodes[idx].prev = -1;
    nodes[idx].next = -1;
}

fn lru_push_front(nodes: &mut [LNode], head: &mut i32, tail: &mut i32, idx: usize) {
    nodes[idx].prev = -1;
    nodes[idx].next = *head;
    if *head != -1 {
        nodes[*head as usize].prev = idx as i32;
    } else {
        *tail = idx as i32;
    }
    *head = idx as i32;
}

pub(crate) fn lru_bench() -> i64 {
    let mut nodes: Vec<LNode> = Vec::with_capacity(LRU_OPS / 2);
    let mut map: HashMap<u32, usize> = HashMap::with_capacity(LRU_CAP * 2);
    let mut head: i32 = -1;
    let mut tail: i32 = -1;
    let mut acc: i64 = 0;
    let mut x: u32 = 2463534242;
    let start = Instant::now();
    for op in 0..LRU_OPS {
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        let key = x % LRU_KEYS;
        if let Some(&idx) = map.get(&key) {
            acc += nodes[idx].val as i64;
            if idx as i32 != head {
                lru_unlink(&mut nodes, &mut head, &mut tail, idx);
                lru_push_front(&mut nodes, &mut head, &mut tail, idx);
            }
        } else {
            let idx = nodes.len();
            nodes.push(LNode {
                key,
                val: ((op * 31 + 7) % 1000) as u32,
                prev: -1,
                next: -1,
            });
            map.insert(key, idx);
            lru_push_front(&mut nodes, &mut head, &mut tail, idx);
            if map.len() > LRU_CAP {
                let t = tail as usize;
                lru_unlink(&mut nodes, &mut head, &mut tail, t);
                let old = nodes[t].key;
                map.remove(&old);
                acc += nodes[t].val as i64;
            }
        }
    }
    report("lru", start, black_box(acc));
    acc
}

pub(crate) fn bigint_bench() -> u64 {
    let mut acc = BigUint::from(1u32);
    for i in 2..=2000u32 {
        acc *= i;
    }
    let m = BigUint::from(1000000007u32);
    (acc % m).to_string().parse::<u64>().expect("mod fits u64")
}
