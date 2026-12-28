using System.Diagnostics;

namespace Bench;

internal static partial class Program
{
    private const int SortN = 2_000_000;
    private const int AllocN = 500_000;
    private const int SpawnN = 100_000;

    private struct AllocRec
    {
        public int Id;
        public int V;
    }

    private static void SortBench()
    {
        var arr = new uint[SortN];
        uint x = 2463534242;
        unchecked
        {
            for (int i = 0; i < SortN; i++)
            {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                arr[i] = x;
            }
        }
        var sw = Stopwatch.StartNew();
        Array.Sort(arr);
        ulong sum = 0;
        for (int i = 0; i < arr.Length; i++) sum += arr[i];
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("sort", ms, sum.ToString());
    }

    private static void AllocBench()
    {
        var sw = Stopwatch.StartNew();
        // 10 reps: rebuild fresh array + even-id sum 10x; total is same each rep.
        long total = 0;
        for (int rep = 0; rep < 10; rep++)
        {
            var recs = new AllocRec[AllocN];
            for (int i = 0; i < recs.Length; i++) recs[i] = new AllocRec { Id = i, V = (i * 17) % 1000 };
            total = 0;
            for (int i = 0; i < recs.Length; i++)
            {
                if ((recs[i].Id & 1) == 0) total += recs[i].V;
            }
        }
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("alloc", ms, total.ToString());
    }

    private static void SpawnBench()
    {
        var sw = Stopwatch.StartNew();
        var tasks = new Task<int>[SpawnN];
        for (int i = 0; i < SpawnN; i++)
        {
            int v = i;
            tasks[i] = Task.Run(() => (v * 31 + 7) % 1000);
        }
        long total = 0;
        for (int i = 0; i < SpawnN; i++) total += tasks[i].Result;
        double ms = sw.Elapsed.TotalMilliseconds;
        Report("spawn", ms, total.ToString());
    }
}
