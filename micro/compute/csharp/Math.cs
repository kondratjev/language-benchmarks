using System.Diagnostics;
using System.Numerics;

namespace Bench;

internal static partial class Program
{
    private const int DotN = 4_000_000;
    private const int LruCap = 4096;
    private const int LruOps = 500_000;
    private const int LruKeys = 100_000;
    private const int MmN = 120;
    private const int MmIters = 3;

    private static long Fib(long n) => n < 2 ? n : Fib(n - 1) + Fib(n - 2);

    private static int Sieve(int n)
    {
        var composite = new bool[n];
        int count = 0;
        for (int i = 2; i < n; i++)
        {
            if (!composite[i])
            {
                count++;
                long ii = (long)i * i;
                if (ii < n)
                {
                    for (long j = ii; j < n; j += i) composite[(int)j] = true;
                }
            }
        }
        return count;
    }

    private static void DotBench()
    {
        var a = new double[DotN];
        var b = new double[DotN];
        for (int i = 0; i < DotN; i++)
        {
            a[i] = (i % 1024) * 0.5;
            b[i] = ((i * 31 + 7) % 1024) * 0.25;
        }
        var sw = Stopwatch.StartNew();
        // 5 reps: repeat timed dot loop 5x; checksum from a single dot product.
        double sum = 0;
        for (int rep = 0; rep < 5; rep++)
        {
            sum = 0;
            for (int i = 0; i < DotN; i++) sum += a[i] * b[i];
        }
        long checksum = (long)Math.Round(sum * 8.0, MidpointRounding.AwayFromZero);
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("dot", ms, checksum.ToString());
    }

    private static void LruBench()
    {
        var map = new Dictionary<uint, int>(LruCap * 2);
        var keys = new uint[LruCap];
        var vals = new int[LruCap];
        var prev = new int[LruCap];
        var next = new int[LruCap];
        int head = -1, tail = -1, count = 0;
        long acc = 0;
        uint x = 2463534242;
        var sw = Stopwatch.StartNew();
        unchecked
        {
            for (int op = 0; op < LruOps; op++)
            {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                uint key = x % (uint)LruKeys;
                if (map.TryGetValue(key, out int idx))
                {
                    acc += vals[idx];
                    if (idx != head)
                    {
                        int p = prev[idx], n = next[idx];
                        if (p >= 0) next[p] = n; else head = n;
                        if (n >= 0) prev[n] = p; else tail = p;
                        prev[idx] = -1;
                        next[idx] = head;
                        if (head >= 0) prev[head] = idx; else tail = idx;
                        head = idx;
                    }
                }
                else
                {
                    int nidx;
                    if (count < LruCap)
                    {
                        nidx = count++;
                    }
                    else
                    {
                        nidx = tail;
                        acc += vals[nidx];
                        map.Remove(keys[nidx]);
                        if (prev[nidx] >= 0) next[prev[nidx]] = -1; else head = -1;
                        tail = prev[nidx];
                    }
                    keys[nidx] = key;
                    vals[nidx] = (op * 31 + 7) % 1000;
                    map[key] = nidx;
                    prev[nidx] = -1;
                    next[nidx] = head;
                    if (head >= 0) prev[head] = nidx; else tail = nidx;
                    head = nidx;
                }
            }
        }
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("lru", ms, acc.ToString());
    }

    private static long BigintBench()
    {
        var acc = BigInteger.One;
        for (int i = 2; i <= 2000; i++) acc *= i;
        return (long)(acc % 1000000007);
    }

    private static void MatmulBench()
    {
        int n = MmN;
        var a = new double[n][];
        var b = new double[n][];
        var c = new double[n][];
        for (int i = 0; i < n; i++)
        {
            a[i] = new double[n];
            b[i] = new double[n];
            c[i] = new double[n];
            for (int j = 0; j < n; j++)
            {
                a[i][j] = ((i * 31 + j * 17) % 1000) / 1000.0;
                b[i][j] = ((i * 13 + j * 29) % 1000) / 1000.0;
            }
        }
        double total = 0;
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < MmIters; it++)
        {
            total = 0;
            for (int i = 0; i < n; i++)
            {
                var ai = a[i];
                var ci = c[i];
                for (int j = 0; j < n; j++)
                {
                    double s = 0;
                    for (int k = 0; k < n; k++) s += ai[k] * b[k][j];
                    ci[j] = s;
                    total += s;
                }
            }
        }
        Report("matmul", sw.Elapsed.TotalMilliseconds, ((long)Math.Round(total * 1000, MidpointRounding.AwayFromZero)).ToString());
    }
}
