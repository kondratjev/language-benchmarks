import com.aayushatharva.brotli4j.Brotli4jLoader;
import com.aayushatharva.brotli4j.decoder.Decoder;
import com.aayushatharva.brotli4j.encoder.Encoder;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class Compression {
    static final int GZIP_BYTES = 65536;
    static final int GZIP_ITERS = 200;
    static final int BROTLI_ITERS = 200;
    static final String GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n";

    record ZRes(long acc, int size, byte[] out) {}

    static final class Gzip6OutputStream extends java.util.zip.GZIPOutputStream {
        Gzip6OutputStream(java.io.OutputStream out) throws IOException {
            super(out);
            def.setLevel(6);
        }
    }

    static ZRes gzipBench(byte[] input) throws IOException {
        long acc = 0;
        byte[] outBuf = new byte[GZIP_BYTES];
        ByteArrayOutputStream compressed = new ByteArrayOutputStream(1024);
        for (int i = 0; i < GZIP_ITERS; i++) {
            compressed.reset();
            try (var gz = new Gzip6OutputStream(compressed)) {
                gz.write(input);
            }
            try (var in = new java.util.zip.GZIPInputStream(new ByteArrayInputStream(compressed.toByteArray()))) {
                int total = 0;
                int n;
                while ((n = in.read(outBuf)) > 0) total += n;
                acc += total;
            }
        }
        return new ZRes(acc, compressed.size(), outBuf);
    }

    static ZRes brotliBench(byte[] input) throws IOException {
        Brotli4jLoader.ensureAvailability();
        Encoder.Parameters params = Encoder.Parameters.create(4, 22, Encoder.Mode.GENERIC);
        long acc = 0;
        int size = 0;
        byte[] lastOut = new byte[0];
        for (int i = 0; i < BROTLI_ITERS; i++) {
            byte[] comp = Encoder.compress(input, params);
            byte[] out = Decoder.decompress(comp).getDecompressedData();
            acc += out.length;
            size = comp.length;
            lastOut = out;
        }
        return new ZRes(acc, size, lastOut);
    }
}
