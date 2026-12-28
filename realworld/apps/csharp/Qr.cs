using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using Microsoft.AspNetCore.Http;

namespace Rw;

internal static partial class Program
{
    private const string QrPayload = "https://example.com/bench";
    private const int QrSize = 25;

    private static IResult QrPng() => Results.Bytes(BuildQrPng(), "image/png");

    private static byte QrGfMul(byte x, byte y)
    {
        ushort z = 0;
        for (int i = 7; i >= 0; i--)
        {
            z = (ushort)((z << 1) ^ ((z >> 7) * 0x11d));
            if ((y & (1 << i)) != 0) z ^= x;
        }
        return (byte)z;
    }

    private static byte[] QrDivisor()
    {
        var res = new byte[16];
        res[15] = 1;
        byte root = 1;
        for (int i = 0; i < 16; i++)
        {
            for (int j = 0; j < 16; j++)
            {
                res[j] = QrGfMul(res[j], root);
                if (j + 1 < 16) res[j] ^= res[j + 1];
            }
            root = QrGfMul(root, 2);
        }
        return res;
    }

    private static byte[] QrRemainder(byte[] data, byte[] divisor)
    {
        var res = new byte[16];
        for (int d = 0; d < data.Length; d++)
        {
            byte factor = (byte)(data[d] ^ res[0]);
            Array.Copy(res, 1, res, 0, 15);
            res[15] = 0;
            for (int i = 0; i < 16; i++) res[i] ^= QrGfMul(divisor[i], factor);
        }
        return res;
    }

    private static byte[] QrCodewords(byte[] payload)
    {
        var bits = new byte[224];
        int blen = 0;
        void AppendBits(uint v, int n)
        {
            for (int k = n - 1; k >= 0; k--) bits[blen++] = (byte)((v >> k) & 1);
        }
        AppendBits(0x4, 4);
        AppendBits((uint)payload.Length, 8);
        for (int i = 0; i < payload.Length; i++) AppendBits(payload[i], 8);
        for (int t = 0; t < 4 && blen < 224; t++) bits[blen++] = 0;
        while (blen % 8 != 0) bits[blen++] = 0;
        var dc = new byte[28];
        int full = blen / 8;
        for (int i = 0; i < full; i++)
        {
            byte v = 0;
            for (int j = 0; j < 8; j++) v = (byte)((v << 1) | bits[i * 8 + j]);
            dc[i] = v;
        }
        byte[] pads = { 0xEC, 0x11 };
        for (int pos = full, k = 0; pos < 28; pos++, k++) dc[pos] = pads[k % 2];
        var ec = QrRemainder(dc, QrDivisor());
        var outp = new byte[44];
        Array.Copy(dc, 0, outp, 0, 28);
        Array.Copy(ec, 0, outp, 28, 16);
        return outp;
    }

    private static byte[] BuildQrMatrix(byte[] payload)
    {
        const int N = QrSize;
        var modules = new byte[N * N];
        var isFunc = new byte[N * N];

        void SetFunc(int x, int y, bool dark)
        {
            if (x < 0 || y < 0 || x >= N || y >= N) return;
            modules[y * N + x] = (byte)(dark ? 1 : 0);
            isFunc[y * N + x] = 1;
        }
        void Finder(int cx, int cy)
        {
            for (int dy = -4; dy <= 4; dy++)
            for (int dx = -4; dx <= 4; dx++)
            {
                int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                SetFunc(cx + dx, cy + dy, dist != 2 && dist != 4);
            }
        }
        void Alignment(int cx, int cy)
        {
            for (int dy = -2; dy <= 2; dy++)
            for (int dx = -2; dx <= 2; dx++)
            {
                int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                SetFunc(cx + dx, cy + dy, dist != 1);
            }
        }
        void Format(uint mask)
        {
            uint data = mask;
            uint rem = data;
            for (int k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
            uint bitsF = ((data << 10) | rem) ^ 0x5412;
            bool Bit(int i) => ((bitsF >> i) & 1) != 0;
            for (int i = 0; i < 6; i++) SetFunc(8, i, Bit(i));
            SetFunc(8, 7, Bit(6));
            SetFunc(8, 8, Bit(7));
            SetFunc(7, 8, Bit(8));
            for (int i = 9; i < 15; i++) SetFunc(14 - i, 8, Bit(i));
            for (int i = 0; i < 8; i++) SetFunc(24 - i, 8, Bit(i));
            for (int i = 8; i < 15; i++) SetFunc(8, 25 - 15 + i, Bit(i));
            SetFunc(8, 25 - 8, true);
        }

        var cws = QrCodewords(payload);
        for (int i = 0; i < N; i++)
        {
            bool even = i % 2 == 0;
            SetFunc(6, i, even);
            SetFunc(i, 6, even);
        }
        Finder(3, 3);
        Finder(21, 3);
        Finder(3, 21);
        Alignment(18, 18);
        Format(0);
        var bitStream = new byte[352];
        int bpos = 0;
        for (int c = 0; c < cws.Length; c++)
        {
            for (int k = 7; k >= 0; k--) bitStream[bpos++] = (byte)((cws[c] >> k) & 1);
        }
        int idx = 0;
        for (int right = 24; right >= 1; right -= 2)
        {
            if (right == 6) right = 5;
            for (int vert = 0; vert < N; vert++)
            {
                for (int j = 0; j < 2; j++)
                {
                    int x = right - j;
                    bool upward = ((right + 1) & 2) == 0;
                    int y = upward ? N - 1 - vert : vert;
                    if (isFunc[y * N + x] == 0 && idx < 352)
                    {
                        modules[y * N + x] = bitStream[idx];
                        idx++;
                    }
                }
            }
        }
        for (int y = 0; y < N; y++)
        for (int x = 0; x < N; x++)
        {
            if (isFunc[y * N + x] == 0 && ((x + y) & 1) == 0) modules[y * N + x] ^= 1;
        }
        Format(0);
        return modules;
    }

    private static readonly uint[] CrcTable = BuildCrcTable();

    private static uint[] BuildCrcTable()
    {
        var t = new uint[256];
        for (uint i = 0; i < 256; i++)
        {
            uint c = i;
            for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            t[i] = c;
        }
        return t;
    }

    private static uint Crc32(ReadOnlySpan<byte> a, ReadOnlySpan<byte> b)
    {
        uint c = 0xFFFFFFFFu;
        for (int i = 0; i < a.Length; i++) c = CrcTable[(c ^ a[i]) & 0xff] ^ (c >> 8);
        for (int i = 0; i < b.Length; i++) c = CrcTable[(c ^ b[i]) & 0xff] ^ (c >> 8);
        return c ^ 0xFFFFFFFFu;
    }

    private static void WriteChunk(Stream s, string tag, ReadOnlySpan<byte> data)
    {
        Span<byte> len = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(len, (uint)data.Length);
        s.Write(len);
        var tb = Encoding.ASCII.GetBytes(tag);
        s.Write(tb, 0, tb.Length);
        s.Write(data);
        uint crc = Crc32(tb, data);
        Span<byte> cb = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(cb, crc);
        s.Write(cb);
    }

    private static byte[] BuildQrPng()
    {
        const int scale = 12, border = 4;
        var matrix = BuildQrMatrix(Encoding.ASCII.GetBytes(QrPayload));
        const int px = (QrSize + border * 2) * scale;
        const int rb = (px + 7) / 8;
        const int stride = 1 + rb;
        const int tail = rb * 8 - px;
        var raw = new byte[px * stride];
        var white = new byte[rb];
        Array.Fill(white, (byte)0xff);
        white[rb - 1] = unchecked((byte)(0xff << tail));
        var row = new byte[rb];
        int y = 0;
        void PutRow(byte[] r)
        {
            raw[y * stride] = 0;
            Array.Copy(r, 0, raw, y * stride + 1, rb);
            y++;
        }
        for (int i = 0; i < border * scale; i++) PutRow(white);
        for (int my = 0; my < QrSize; my++)
        {
            Array.Copy(white, row, rb);
            for (int mx = 0; mx < QrSize; mx++)
            {
                if (matrix[my * QrSize + mx] == 0) continue;
                int start = (border + mx) * scale;
                for (int x = start; x < start + scale; x++)
                    row[x >> 3] &= (byte)~(0x80 >> (x & 7));
            }
            for (int s = 0; s < scale; s++) PutRow(row);
        }
        for (int i = 0; i < border * scale; i++) PutRow(white);

        using var idatMs = new MemoryStream(2048);
        using (var z = new ZLibStream(idatMs, CompressionLevel.Fastest, leaveOpen: true))
        {
            z.Write(raw, 0, raw.Length);
        }
        byte[] idat = idatMs.ToArray();

        var ihdr = new byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(ihdr.AsSpan(0, 4), px);
        BinaryPrimitives.WriteUInt32BigEndian(ihdr.AsSpan(4, 4), px);
        ihdr[8] = 1;
        ihdr[9] = 0;
        using var png = new MemoryStream(idat.Length + 128);
        png.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        WriteChunk(png, "IHDR", ihdr);
        WriteChunk(png, "IDAT", idat);
        WriteChunk(png, "IEND", Array.Empty<byte>());
        return png.ToArray();
    }
}
