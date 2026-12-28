import java.math.BigInteger;

final class MathBench {
    static final int FIB_N = 38;
    static final int SIEVE_N = 50_000_000;
    static final int DOT_N = 4_000_000;
    static final int LRU_CAP = 4096;
    static final int LRU_OPS = 500_000;
    static final int LRU_KEYS = 100_000;
    static final int MM_N = 120;
    static final int MM_ITERS = 3;

    static long fib(long n) {
        return n < 2 ? n : fib(n - 1) + fib(n - 2);
    }

    static int sieve(int n) {
        boolean[] composite = new boolean[n];
        int count = 0;
        for (int i = 2; i < n; i++) {
            if (!composite[i]) {
                count++;
                long ii = (long) i * i;
                if (ii < n) {
                    for (long j = ii; j < n; j += i) composite[(int) j] = true;
                }
            }
        }
        return count;
    }

    static void dotBench() {
        double[] a = new double[DOT_N];
        double[] b = new double[DOT_N];
        for (int i = 0; i < DOT_N; i++) {
            a[i] = (i % 1024) * 0.5;
            b[i] = ((i * 31 + 7) % 1024) * 0.25;
        }
        long t = System.nanoTime();
        // 5 reps: repeat timed dot loop 5x; checksum from a single dot product.
        double sum = 0;
        for (int rep = 0; rep < 5; rep++) {
            sum = 0;
            for (int i = 0; i < DOT_N; i++) sum += a[i] * b[i];
        }
        long checksum = Math.round(sum * 8.0);
        Bench.report("dot", Bench.msSince(t), Long.toString(checksum));
    }

    static void lruBench() {
        java.util.HashMap<Integer, Integer> map = new java.util.HashMap<>(LRU_CAP * 2);
        int[] keys = new int[LRU_CAP];
        int[] vals = new int[LRU_CAP];
        int[] prev = new int[LRU_CAP];
        int[] next = new int[LRU_CAP];
        int head = -1, tail = -1, count = 0;
        long acc = 0;
        int x = 0x92D68CA2;
        long t = System.nanoTime();
        for (int op = 0; op < LRU_OPS; op++) {
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            int key = Integer.remainderUnsigned(x, LRU_KEYS);
            Integer existing = map.get(key);
            if (existing != null) {
                int idx = existing;
                acc += vals[idx];
                if (idx != head) {
                    int p = prev[idx], n = next[idx];
                    if (p >= 0) next[p] = n; else head = n;
                    if (n >= 0) prev[n] = p; else tail = p;
                    prev[idx] = -1;
                    next[idx] = head;
                    if (head >= 0) prev[head] = idx; else tail = idx;
                    head = idx;
                }
            } else {
                int nidx;
                if (count < LRU_CAP) {
                    nidx = count++;
                } else {
                    nidx = tail;
                    acc += vals[nidx];
                    map.remove(keys[nidx]);
                    if (prev[nidx] >= 0) next[prev[nidx]] = -1; else head = -1;
                    tail = prev[nidx];
                }
                keys[nidx] = key;
                vals[nidx] = (op * 31 + 7) % 1000;
                map.put(key, nidx);
                prev[nidx] = -1;
                next[nidx] = head;
                if (head >= 0) prev[head] = nidx; else tail = nidx;
                head = nidx;
            }
        }
        Bench.report("lru", Bench.msSince(t), Long.toString(acc));
    }

    static void matmulBench() {
        int n = MM_N;
        double[][] a = new double[n][n];
        double[][] b = new double[n][n];
        double[][] c = new double[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = 0; j < n; j++) {
                a[i][j] = ((i * 31 + j * 17) % 1000) / 1000.0;
                b[i][j] = ((i * 13 + j * 29) % 1000) / 1000.0;
            }
        }
        double total = 0;
        long t = System.nanoTime();
        for (int it = 0; it < MM_ITERS; it++) {
            total = 0;
            for (int i = 0; i < n; i++) {
                double[] ai = a[i];
                double[] ci = c[i];
                for (int j = 0; j < n; j++) {
                    double s = 0;
                    for (int k = 0; k < n; k++) s += ai[k] * b[k][j];
                    ci[j] = s;
                    total += s;
                }
            }
        }
        Bench.report("matmul", Bench.msSince(t), Long.toString(Math.round(total * 1000)));
    }

    static long bigintBench() {
        BigInteger acc = BigInteger.ONE;
        for (int i = 2; i <= 2000; i++) acc = acc.multiply(BigInteger.valueOf(i));
        return acc.mod(BigInteger.valueOf(1000000007L)).longValue();
    }
}
