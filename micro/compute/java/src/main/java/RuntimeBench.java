import java.util.Arrays;

final class RuntimeBench {
    static final int SORT_N = 2_000_000;
    static final int ALLOC_N = 500_000;
    static final int SPAWN_N = 100_000;

    static class AllocRec {
        int id;
        int v;
    }

    static void sortBench() {
        int[] arr = new int[SORT_N];
        int x = 0x92D68CA2;
        for (int i = 0; i < SORT_N; i++) {
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            arr[i] = x;
        }
        long t = System.nanoTime();
        Arrays.sort(arr);
        long sum = 0;
        for (int v : arr) sum += Integer.toUnsignedLong(v);
        Bench.report("sort", Bench.msSince(t), Long.toString(sum));
    }

    static void allocBench() {
        long t = System.nanoTime();
        // 10 reps: rebuild fresh array + even-id sum 10x; total is same each rep.
        long total = 0;
        for (int rep = 0; rep < 10; rep++) {
            AllocRec[] recs = new AllocRec[ALLOC_N];
            for (int i = 0; i < ALLOC_N; i++) {
                AllocRec r = new AllocRec();
                r.id = i;
                r.v = (i * 17) % 1000;
                recs[i] = r;
            }
            total = 0;
            for (AllocRec r : recs) if ((r.id & 1) == 0) total += r.v;
        }
        Bench.report("alloc", Bench.msSince(t), Long.toString(total));
    }

    static void spawnBench() throws InterruptedException {
        int[] results = new int[SPAWN_N];
        Thread[] threads = new Thread[SPAWN_N];
        long t = System.nanoTime();
        for (int i = 0; i < SPAWN_N; i++) {
            final int v = i;
            threads[i] = Thread.ofVirtual().unstarted(() -> results[v] = (v * 31 + 7) % 1000);
            threads[i].start();
        }
        for (Thread th : threads) th.join();
        long total = 0;
        for (int r : results) total += r;
        Bench.report("spawn", Bench.msSince(t), Long.toString(total));
    }
}
