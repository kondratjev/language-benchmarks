import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.networknt.schema.JsonSchema;
import com.networknt.schema.JsonSchemaFactory;
import com.networknt.schema.SpecVersion;
import org.msgpack.jackson.dataformat.MessagePackFactory;

import java.io.BufferedReader;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Text {
    static final int JSON_ITERS = 100_000;
    static final int REGEX_ITERS = 100_000;
    static final int MSGPACK_ITERS = 200_000;
    static final int BASE64_BYTES = 65536;
    static final int BASE64_ITERS = 200;
    static final int HTML_BYTES = 65536;
    static final int HTML_ITERS = 1000;
    static final int URL_ITERS = 2000;
    static final String[] URL_TARGETS = new String[]{"https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active", "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=", "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1", "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory", "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b", "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1", "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast", "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore"};
    static final String[] FORM_BODIES = new String[]{"page=2&limit=50&sort=clicks&filter=active", "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=", "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar", "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory"};
    static final byte[] HTML_PATTERN = {97, 98, 60, 38, 62, 34, 39, 32, 10, (byte) 208, (byte) 159, (byte) 209, (byte) 128, (byte) 208, (byte) 184, (byte) 208, (byte) 178, (byte) 208, (byte) 181, (byte) 209, (byte) 130, (byte) 240, (byte) 159, (byte) 154, (byte) 128, 32, 32, 32, 32, 32, 32, 32};
    static final String PAYLOAD = "{\"id\":12345,\"name\":\"benchmark-user\",\"active\":true,\"score\":98.5,\"tags\":[\"alpha\",\"beta\",\"gamma\"],\"meta\":{\"region\":\"eu-west-1\",\"level\":7,\"notes\":[\"one\",\"two\",\"three\"]},\"values\":[1,2,3,4,5,6,7,8,9,10]}";
    static final String REGEX_STRING = "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$";
    static final String JSON_SCHEMA_DOC = "{\"type\":\"object\",\"required\":[\"id\",\"name\",\"score\",\"tags\",\"child\"],\"properties\":{\"id\":{\"type\":\"integer\",\"minimum\":0},\"name\":{\"type\":\"string\",\"pattern\":\"^[a-z][a-z0-9_-]*$\"},\"score\":{\"type\":\"number\",\"minimum\":0,\"maximum\":100},\"tags\":{\"type\":\"array\",\"items\":{\"type\":\"string\"},\"minItems\":1},\"child\":{\"type\":\"object\",\"required\":[\"flag\"],\"properties\":{\"flag\":{\"type\":\"boolean\"}}},\"note\":{\"type\":\"string\"}},\"additionalProperties\":false}";
    static final String[] REGEX_INPUTS = {
        "alice@example.com",
        "bob.smith+tag@sub.example.co.uk",
        "not-an-email",
        "user@localhost",
        "USER@EXAMPLE.COM",
        "a@b.cd",
        "a@b.c",
        "first.last@domain.io",
        "first..last@domain.io",
        "user@domain..com",
        "user@-domain.com",
        "test_123@example.org",
        "test@sub-domain.example.com",
        " space@example.com",
        "user@example.com ",
        "plainaddress",
    };

    static final ObjectMapper MAPPER = new ObjectMapper();
    static final ObjectMapper MSGPACK = new ObjectMapper(new MessagePackFactory());

    static void regexBench() {
        Pattern pattern = Pattern.compile(REGEX_STRING);
        long t = System.nanoTime();
        int matches = 0;
        for (int i = 0; i < REGEX_ITERS; i++) {
            for (String s : REGEX_INPUTS) {
                Matcher m = pattern.matcher(s);
                if (m.matches()) matches++;
            }
        }
        Bench.report("regex", Bench.msSince(t), Integer.toString(matches));
    }

    static long jsonBench() throws IOException {
        long acc = 0;
        for (int i = 0; i < JSON_ITERS; i++) {
            JsonNode v = MAPPER.readTree(PAYLOAD);
            String b = MAPPER.writeValueAsString(v);
            acc += b.length() + v.get("meta").get("level").asInt();
        }
        return acc;
    }

    static long msgpackBench() throws IOException {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", 12345);
        payload.put("name", "benchmark-user");
        payload.put("active", true);
        payload.put("score", 98.5);
        payload.put("tags", List.of("alpha", "beta", "gamma"));
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("region", "eu-west-1");
        meta.put("level", 7);
        meta.put("notes", List.of("one", "two", "three"));
        payload.put("meta", meta);
        payload.put("values", List.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
        byte[] seed = MSGPACK.writeValueAsBytes(payload);
        long acc = 0;
        for (int i = 0; i < MSGPACK_ITERS; i++) {
            @SuppressWarnings("unchecked")
            Map<String, Object> v = MSGPACK.readValue(seed, Map.class);
            byte[] b = MSGPACK.writeValueAsBytes(v);
            Map<?, ?> m = (Map<?, ?>) v.get("meta");
            List<?> values = (List<?>) v.get("values");
            long sum = 0;
            for (Object x : values) sum += ((Number) x).longValue();
            acc += b.length + ((Number) v.get("id")).longValue() + ((Number) m.get("level")).longValue() + sum;
        }
        return acc;
    }

    static void base64Bench() {
        byte[] buf = new byte[BASE64_BYTES];
        for (int i = 0; i < buf.length; i++) buf[i] = (byte) ((i * 31 + 7) & 0xff);
        long acc = 0;
        long t = System.nanoTime();
        for (int it = 0; it < BASE64_ITERS; it++) {
            String enc = Base64.getEncoder().encodeToString(buf);
            byte[] dec = Base64.getDecoder().decode(enc);
            if (dec.length != buf.length || dec[0] != buf[0] || dec[dec.length - 1] != buf[buf.length - 1])
                throw new IllegalStateException("base64 failed");
            acc += (long) enc.length() + (enc.charAt(0) & 0xff) + (enc.charAt(enc.length() - 1) & 0xff)
                    + (dec[0] & 0xff) + (dec[dec.length - 1] & 0xff);
        }
        Bench.report("base64", Bench.msSince(t), Long.toString(acc));
    }

    static void htmlBench() throws Exception {
        byte[] input = new byte[HTML_BYTES];
        for (int i = 0; i < input.length; i++) input[i] = HTML_PATTERN[i % 32];
        byte[] out = new byte[HTML_BYTES * 2];
        CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        int len = 0;
        long t = System.nanoTime();
        for (int it = 0; it < HTML_ITERS; it++) {
            decoder.reset();
            decoder.decode(ByteBuffer.wrap(input));
            len = 0;
            for (byte bv : input) {
                int b = bv & 0xff;
                if (b == 38) {
                    out[len++] = 38; out[len++] = 97; out[len++] = 109; out[len++] = 112; out[len++] = 59;
                } else if (b == 60) {
                    out[len++] = 38; out[len++] = 108; out[len++] = 116; out[len++] = 59;
                } else if (b == 62) {
                    out[len++] = 38; out[len++] = 103; out[len++] = 116; out[len++] = 59;
                } else if (b == 34) {
                    out[len++] = 38; out[len++] = 113; out[len++] = 117; out[len++] = 111; out[len++] = 116; out[len++] = 59;
                } else if (b == 39) {
                    out[len++] = 38; out[len++] = 35; out[len++] = 51; out[len++] = 57; out[len++] = 59;
                } else {
                    out[len++] = bv;
                }
            }
        }
        int h = Crypto.fnv1a(Arrays.copyOf(out, len), 1);
        Bench.report("html", Bench.msSince(t), Integer.toUnsignedString(h));
    }

    static int formScore(String s) throws Exception {
        int score = 0;
        for (String pair : s.split("&", -1)) {
            int eq = pair.indexOf('=');
            String k = eq >= 0 ? pair.substring(0, eq) : pair;
            String v = eq >= 0 ? pair.substring(eq + 1) : "";
            k = URLDecoder.decode(k, StandardCharsets.UTF_8);
            v = URLDecoder.decode(v, StandardCharsets.UTF_8);
            score += k.getBytes(StandardCharsets.UTF_8).length + v.getBytes(StandardCharsets.UTF_8).length;
        }
        return score;
    }

    static void urlBench() throws Exception {
        long acc = 0;
        long t = System.nanoTime();
        for (int it = 0; it < URL_ITERS; it++) {
            for (String target : URL_TARGETS) {
                URI u = URI.create(target);
                acc += u.getScheme().length() + u.getHost().length() + u.getPort() + u.getRawPath().length();
                if (u.getRawQuery() != null) acc += formScore(u.getRawQuery());
            }
            for (String form : FORM_BODIES) acc += formScore(form);
        }
        Bench.report("url", Bench.msSince(t), Long.toString(acc));
    }

    static void ndjsonBench(String path) throws IOException {
        long matched = 0, idSum = 0, latSum = 0;
        long t = System.nanoTime();
        try (BufferedReader in = new BufferedReader(
                new InputStreamReader(new FileInputStream(path), StandardCharsets.UTF_8), 64 * 1024)) {
            String line;
            while ((line = in.readLine()) != null) {
                if (line.isEmpty()) continue;
                JsonNode ev = MAPPER.readTree(line);
                if (ev.get("ok").asBoolean() && ev.get("status").asLong() < 500) {
                    matched++;
                    idSum += ev.get("id").asLong();
                    latSum += Math.round(ev.get("latency_ms").asDouble() * 100.0);
                }
            }
        }
        Bench.report("ndjson", Bench.msSince(t), matched + ":" + idSum + ":" + latSum);
    }

    static long datetimeBench() {
        long acc = 0;
        for (int i = 0; i < 10000; i++) {
            long epoch = 1700000000L + (long) i * 10007L;
            String s = DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochSecond(epoch));
            acc += Instant.parse(s).getEpochSecond();
        }
        return acc;
    }

    static int jsonschemaBench() throws IOException {
        JsonSchemaFactory factory = JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012);
        JsonSchema schema = factory.getSchema(MAPPER.readTree(JSON_SCHEMA_DOC));
        int valid = 0;
        for (int i = 0; i < 2000; i++) {
            String name = "user-" + i;
            int score = i % 101;
            String tags = "[\"t" + (i % 7) + "\"]";
            String child = "{\"flag\":" + (i % 2 == 0) + "}";
            switch (i % 5) {
                case 1 -> score = 150;
                case 2 -> name = "BAD NAME";
                case 3 -> tags = "null";
                case 4 -> child = "{\"flag\":\"yes\"}";
            }
            String doc;
            if (i % 5 == 3) {
                doc = "{\"id\":" + i + ",\"name\":\"" + name + "\",\"score\":" + score + ",\"child\":" + child + "}";
            } else {
                doc = "{\"id\":" + i + ",\"name\":\"" + name + "\",\"score\":" + score + ",\"tags\":" + tags + ",\"child\":" + child + "}";
            }
            if (schema.validate(MAPPER.readTree(doc)).isEmpty()) valid++;
        }
        return valid;
    }
}
