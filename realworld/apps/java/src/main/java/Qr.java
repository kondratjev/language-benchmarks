import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;
import java.util.zip.Deflater;

final class Qr {
    // ---------- QR v2-M (mask 0) + 1-bit PNG ----------
    static final String QR_PAYLOAD = "https://example.com/bench";
    static final int QR_SIZE = 25;

    static int qrGfMul(int x, int y) {
        int z = 0;
        for (int i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >> 7) * 0x11d);
            if ((y & (1 << i)) != 0) z ^= x;
        }
        return z & 0xff;
    }

    static byte[] qrDivisor() {
        byte[] res = new byte[16];
        res[15] = 1;
        int root = 1;
        for (int i = 0; i < 16; i++) {
            for (int j = 0; j < 16; j++) {
                res[j] = (byte) qrGfMul(res[j] & 0xff, root);
                if (j + 1 < 16) res[j] ^= res[j + 1];
            }
            root = qrGfMul(root, 2);
        }
        return res;
    }

    static byte[] qrRemainder(byte[] data, byte[] divisor) {
        byte[] res = new byte[16];
        for (byte b : data) {
            int factor = (b & 0xff) ^ (res[0] & 0xff);
            System.arraycopy(res, 1, res, 0, 15);
            res[15] = 0;
            for (int i = 0; i < 16; i++) res[i] ^= (byte) qrGfMul(divisor[i] & 0xff, factor);
        }
        return res;
    }

    static byte[] qrCodewords(byte[] payload) {
        byte[] bits = new byte[224];
        int blen = 0;
        int[] blenRef = {0};
        java.util.function.BiConsumer<Integer, Integer> appendBits = (v, n) -> {
            for (int k = n - 1; k >= 0; k--) bits[blenRef[0]++] = (byte) ((v >> k) & 1);
        };
        appendBits.accept(0x4, 4);
        appendBits.accept(payload.length, 8);
        for (byte b : payload) appendBits.accept(b & 0xff, 8);
        blen = blenRef[0];
        for (int t = 0; t < 4 && blen < 224; t++) bits[blen++] = 0;
        while (blen % 8 != 0) bits[blen++] = 0;
        byte[] dc = new byte[28];
        int full = blen / 8;
        for (int i = 0; i < full; i++) {
            int v = 0;
            for (int j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j];
            dc[i] = (byte) v;
        }
        byte[] pads = {(byte) 0xEC, 0x11};
        for (int pos = full, k = 0; pos < 28; pos++, k++) dc[pos] = pads[k % 2];
        byte[] ec = qrRemainder(dc, qrDivisor());
        byte[] out = new byte[44];
        System.arraycopy(dc, 0, out, 0, 28);
        System.arraycopy(ec, 0, out, 28, 16);
        return out;
    }

    static byte[] buildQrMatrix(byte[] payload) {
        byte[] modules = new byte[QR_SIZE * QR_SIZE];
        byte[] isFunc = new byte[QR_SIZE * QR_SIZE];
        // helpers via arrays and local loops (methods can't capture)
        byte[] cws = qrCodewords(payload);
        // timing + finders + alignment + format(0) are inlined below
        java.util.function.BiConsumer<Integer, Boolean>[] dummy = null;
        // Instead use a small inner class
        QrBuilder q = new QrBuilder(modules, isFunc);
        for (int i = 0; i < QR_SIZE; i++) {
            boolean even = (i & 1) == 0;
            q.setFunc(6, i, even);
            q.setFunc(i, 6, even);
        }
        q.finder(3, 3);
        q.finder(21, 3);
        q.finder(3, 21);
        q.alignment(18, 18);
        q.format(0);
        byte[] bitStream = new byte[352];
        int bpos = 0;
        for (byte b : cws) for (int k = 7; k >= 0; k--) bitStream[bpos++] = (byte) ((b >> k) & 1);
        int idx = 0;
        for (int right = 24; right >= 1; right -= 2) {
            if (right == 6) right = 5;
            for (int vert = 0; vert < QR_SIZE; vert++) {
                for (int j = 0; j < 2; j++) {
                    int x = right - j;
                    boolean upward = ((right + 1) & 2) == 0;
                    int y = upward ? QR_SIZE - 1 - vert : vert;
                    if (isFunc[y * QR_SIZE + x] == 0 && idx < 352) {
                        modules[y * QR_SIZE + x] = bitStream[idx++];
                    }
                }
            }
        }
        for (int y = 0; y < QR_SIZE; y++) {
            for (int x = 0; x < QR_SIZE; x++) {
                if (isFunc[y * QR_SIZE + x] == 0 && ((x + y) & 1) == 0) modules[y * QR_SIZE + x] ^= 1;
            }
        }
        q.format(0);
        return modules;
    }

    static final class QrBuilder {
        final byte[] modules;
        final byte[] isFunc;
        QrBuilder(byte[] modules, byte[] isFunc) { this.modules = modules; this.isFunc = isFunc; }
        void setFunc(int x, int y, boolean dark) {
            if (x < 0 || y < 0 || x >= QR_SIZE || y >= QR_SIZE) return;
            modules[y * QR_SIZE + x] = (byte) (dark ? 1 : 0);
            isFunc[y * QR_SIZE + x] = 1;
        }
        void finder(int cx, int cy) {
            for (int dy = -4; dy <= 4; dy++) {
                for (int dx = -4; dx <= 4; dx++) {
                    int dist = Math.max(Math.abs(dx), Math.abs(dy));
                    setFunc(cx + dx, cy + dy, dist != 2 && dist != 4);
                }
            }
        }
        void alignment(int cx, int cy) {
            for (int dy = -2; dy <= 2; dy++) {
                for (int dx = -2; dx <= 2; dx++) {
                    int dist = Math.max(Math.abs(dx), Math.abs(dy));
                    setFunc(cx + dx, cy + dy, dist != 1);
                }
            }
        }
        void format(int mask) {
            int data = mask;
            int rem = data;
            for (int k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
            int bits = ((data << 10) | rem) ^ 0x5412;
            for (int i = 0; i < 6; i++) setFunc(8, i, ((bits >> i) & 1) != 0);
            setFunc(8, 7, ((bits >> 6) & 1) != 0);
            setFunc(8, 8, ((bits >> 7) & 1) != 0);
            setFunc(7, 8, ((bits >> 8) & 1) != 0);
            for (int i = 9; i < 15; i++) setFunc(14 - i, 8, ((bits >> i) & 1) != 0);
            for (int i = 0; i < 8; i++) setFunc(24 - i, 8, ((bits >> i) & 1) != 0);
            for (int i = 8; i < 15; i++) setFunc(8, 25 - 15 + i, ((bits >> i) & 1) != 0);
            setFunc(8, 25 - 8, true);
        }
    }

    static byte[] zlibCompress(byte[] data) {
        Deflater def = new Deflater(Deflater.BEST_SPEED);
        try {
            def.setInput(data);
            def.finish();
            ByteArrayOutputStream out = new ByteArrayOutputStream(2048);
            byte[] buf = new byte[4096];
            while (!def.finished()) {
                int n = def.deflate(buf);
                if (n > 0) out.write(buf, 0, n);
                else if (def.needsInput()) break;
            }
            return out.toByteArray();
        } finally {
            def.end();
        }
    }

    static void writePngChunk(ByteArrayOutputStream out, String tag, byte[] data) throws IOException {
        byte[] tagBytes = tag.getBytes(StandardCharsets.US_ASCII);
        out.write((data.length >>> 24) & 0xff);
        out.write((data.length >>> 16) & 0xff);
        out.write((data.length >>> 8) & 0xff);
        out.write(data.length & 0xff);
        out.write(tagBytes);
        out.write(data);
        CRC32 crc = new CRC32();
        crc.update(tagBytes);
        crc.update(data);
        long c = crc.getValue();
        out.write((int) ((c >>> 24) & 0xff));
        out.write((int) ((c >>> 16) & 0xff));
        out.write((int) ((c >>> 8) & 0xff));
        out.write((int) (c & 0xff));
    }

    static byte[] buildQrPng() {
        final int scale = 12, border = 4;
        byte[] matrix = buildQrMatrix(QR_PAYLOAD.getBytes(StandardCharsets.US_ASCII));
        final int px = (QR_SIZE + border * 2) * scale;
        final int rb = (px + 7) / 8;
        final int stride = 1 + rb;
        final int tail = rb * 8 - px;
        byte[] raw = new byte[px * stride];
        byte[] white = new byte[rb];
        java.util.Arrays.fill(white, (byte) 0xff);
        white[rb - 1] = (byte) (0xff << tail);
        byte[] row = new byte[rb];
        int y = 0;
        for (int i = 0; i < border * scale; i++) {
            raw[y * stride] = 0;
            System.arraycopy(white, 0, raw, y * stride + 1, rb);
            y++;
        }
        for (int my = 0; my < QR_SIZE; my++) {
            System.arraycopy(white, 0, row, 0, rb);
            for (int mx = 0; mx < QR_SIZE; mx++) {
                if (matrix[my * QR_SIZE + mx] == 0) continue;
                int start = (border + mx) * scale;
                for (int x = start; x < start + scale; x++) {
                    row[x >> 3] &= (byte) ~(0x80 >> (x & 7));
                }
            }
            for (int s = 0; s < scale; s++) {
                raw[y * stride] = 0;
                System.arraycopy(row, 0, raw, y * stride + 1, rb);
                y++;
            }
        }
        for (int i = 0; i < border * scale; i++) {
            raw[y * stride] = 0;
            System.arraycopy(white, 0, raw, y * stride + 1, rb);
            y++;
        }
        byte[] idat = zlibCompress(raw);
        byte[] ihdr = new byte[13];
        ihdr[0] = (byte) (px >>> 24);
        ihdr[1] = (byte) (px >>> 16);
        ihdr[2] = (byte) (px >>> 8);
        ihdr[3] = (byte) px;
        ihdr[4] = (byte) (px >>> 24);
        ihdr[5] = (byte) (px >>> 16);
        ihdr[6] = (byte) (px >>> 8);
        ihdr[7] = (byte) px;
        ihdr[8] = 1;
        ihdr[9] = 0;
        ByteArrayOutputStream png = new ByteArrayOutputStream(idat.length + 128);
        try {
            png.write(new byte[]{(byte) 137, 80, 78, 71, 13, 10, 26, 10});
            writePngChunk(png, "IHDR", ihdr);
            writePngChunk(png, "IDAT", idat);
            writePngChunk(png, "IEND", new byte[0]);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        return png.toByteArray();
    }
}
