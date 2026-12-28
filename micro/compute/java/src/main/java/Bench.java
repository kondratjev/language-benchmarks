import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public final class Bench {
    public static void main(String[] args) throws Exception {
        Locale.setDefault(Locale.ROOT);
        String onlyEnv = System.getenv("MICRO_ONLY");
        Set<String> only = null;
        if (onlyEnv != null && !onlyEnv.isEmpty()) {
            only = new HashSet<>(Arrays.asList(onlyEnv.split(",")));
        }
        final Set<String> onlySet = only;
        String ndjsonPath = args.length > 0 ? args[0] : "data/events.ndjson";

        if (want(onlySet, "fib")) {
            long t = System.nanoTime();
            long r = MathBench.fib(MathBench.FIB_N);
            report("fib", msSince(t), Long.toString(r));
        }
        if (want(onlySet, "sieve")) {
            long t = System.nanoTime();
            int r = MathBench.sieve(MathBench.SIEVE_N);
            report("sieve", msSince(t), Integer.toString(r));
        }
        byte[] buf = null;
        if (want(onlySet, "hash") || want(onlySet, "sha256")) {
            buf = new byte[Crypto.HASH_BYTES];
            for (int i = 0; i < buf.length; i++) buf[i] = (byte) (i * 31 + 7);
        }
        if (want(onlySet, "hash")) {
            long t = System.nanoTime();
            int r = Crypto.fnv1a(buf, Crypto.HASH_PASSES);
            report("hash", msSince(t), Integer.toUnsignedString(r));
        }
        if (want(onlySet, "sha256")) {
            long t = System.nanoTime();
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(buf);
            String hex = Crypto.hex(digest);
            report("sha256", msSince(t), hex);
        }
        if (want(onlySet, "gzip")) {
            byte[] pattern = Compression.GZIP_PATTERN.getBytes(StandardCharsets.US_ASCII);
            byte[] input = new byte[Compression.GZIP_BYTES];
            for (int i = 0; i < input.length; i++) input[i] = pattern[i % pattern.length];
            long t = System.nanoTime();
            Compression.ZRes gr = Compression.gzipBench(input);
            double ms = (System.nanoTime() - t) / 1e6;
            report("gzip", ms, Integer.toUnsignedString(Crypto.fnv1a(gr.out(), 1)) + ":" + gr.acc(), gr.size());
        }
        if (want(onlySet, "brotli")) {
            byte[] pattern = Compression.GZIP_PATTERN.getBytes(StandardCharsets.US_ASCII);
            byte[] input = new byte[Compression.GZIP_BYTES];
            for (int i = 0; i < input.length; i++) input[i] = pattern[i % pattern.length];
            long t = System.nanoTime();
            Compression.ZRes br = Compression.brotliBench(input);
            double ms = (System.nanoTime() - t) / 1e6;
            report("brotli", ms, Integer.toUnsignedString(Crypto.fnv1a(br.out(), 1)) + ":" + br.acc(), br.size());
        }
        if (want(onlySet, "regex")) Text.regexBench();
        if (want(onlySet, "sort")) RuntimeBench.sortBench();
        if (want(onlySet, "alloc")) RuntimeBench.allocBench();
        if (want(onlySet, "json")) {
            long t = System.nanoTime();
            long r = Text.jsonBench();
            report("json", msSince(t), Long.toString(r));
        }
        if (want(onlySet, "msgpack")) {
            long t = System.nanoTime();
            long r = Text.msgpackBench();
            report("msgpack", msSince(t), Long.toString(r));
        }
        if (want(onlySet, "spawn")) RuntimeBench.spawnBench();
        if (want(onlySet, "dot")) MathBench.dotBench();
        if (want(onlySet, "lru")) MathBench.lruBench();
        if (want(onlySet, "ed25519")) Crypto.ed25519Bench();
        if (want(onlySet, "base64")) Text.base64Bench();
        if (want(onlySet, "html")) Text.htmlBench();
        if (want(onlySet, "hmac")) Crypto.hmacBench();
        if (want(onlySet, "matmul")) MathBench.matmulBench();
        if (want(onlySet, "aesgcm")) Crypto.aesGcmBench();
        if (want(onlySet, "url")) Text.urlBench();
        if (want(onlySet, "datetime")) {
            long t = System.nanoTime();
            long r = Text.datetimeBench();
            report("datetime", msSince(t), Long.toString(r));
        }
        if (want(onlySet, "bigint")) {
            long t = System.nanoTime();
            long r = MathBench.bigintBench();
            report("bigint", msSince(t), Long.toString(r));
        }
        if (want(onlySet, "jsonschema")) {
            long t = System.nanoTime();
            int r = Text.jsonschemaBench();
            report("jsonschema", msSince(t), Integer.toString(r));
        }
        if (want(onlySet, "ndjson")) Text.ndjsonBench(ndjsonPath);
    }

    static boolean want(Set<String> only, String name) {
        return only == null || only.contains(name);
    }

    static double msSince(long startNs) {
        return (System.nanoTime() - startNs) / 1_000_000.0;
    }

    static void report(String name, double ms, String checksum) {
        System.out.println(String.format(Locale.ROOT, "{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":\"%s\"}", name, ms, checksum));
    }

    static void report(String name, double ms, String checksum, int size) {
        System.out.println(String.format(Locale.ROOT, "{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":\"%s\",\"size\":%d}", name, ms, checksum, size));
    }
}
