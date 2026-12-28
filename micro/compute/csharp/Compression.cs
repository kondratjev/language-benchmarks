using System.Diagnostics;
using System.IO.Compression;

namespace Bench;

internal static partial class Program
{
    private const int GzipBytes = 65536;
    private const int GzipIters = 200;
    private const int BrotliIters = 200;
    private const string GzipPattern = "the quick brown fox jumps over the lazy dog 0123456789\n";

    private static (long Acc, int Size, byte[] Out) BrotliBench(byte[] input)
    {
        long acc = 0;
        int size = 0;
        var ms = new MemoryStream(1024);
        var output = new byte[GzipBytes];
        for (int i = 0; i < BrotliIters; i++)
        {
            ms.SetLength(0);
            using (var br = new BrotliStream(ms, CompressionLevel.Optimal, leaveOpen: true))
            {
                br.Write(input, 0, input.Length);
            }
            size = (int)ms.Length;
            ms.Position = 0;
            using (var br = new BrotliStream(ms, CompressionMode.Decompress, leaveOpen: true))
            {
                int total = 0;
                int n;
                while ((n = br.Read(output, 0, output.Length)) > 0) total += n;
                acc += total;
            }
        }
        return (acc, size, output);
    }

    private static (long Acc, int Size, byte[] Out) GzipBench(byte[] input)
    {
        long acc = 0;
        int size = 0;
        var compressed = new MemoryStream(1024);
        var output = new byte[GzipBytes];
        for (int i = 0; i < GzipIters; i++)
        {
            compressed.SetLength(0);
            using (var gz = new GZipStream(compressed, CompressionLevel.Optimal, leaveOpen: true))
            {
                gz.Write(input, 0, input.Length);
            }
            size = (int)compressed.Length;
            compressed.Position = 0;
            using (var gz = new GZipStream(compressed, CompressionMode.Decompress, leaveOpen: true))
            {
                int total = 0;
                int n;
                while ((n = gz.Read(output, 0, output.Length)) > 0) total += n;
                acc += total;
            }
        }
        return (acc, size, output);
    }
}
