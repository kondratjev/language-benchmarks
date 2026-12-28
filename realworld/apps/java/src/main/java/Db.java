import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpExchange;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.james.mime4j.dom.Entity;
import org.apache.james.mime4j.dom.Message;
import org.apache.james.mime4j.dom.Multipart;
import org.apache.james.mime4j.dom.field.ContentDispositionField;
import org.apache.james.mime4j.message.DefaultMessageBuilder;
import org.apache.james.mime4j.message.DefaultMessageWriter;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class Db {
    static com.zaxxer.hikari.HikariDataSource ds;
    static final AtomicLong linkCounter = new AtomicLong();

    static class TopLink {
        public long id;
        public String code;
        public String url;
        public int clicks;
        public long updated_at;
    }

    static class BatchReq {
        public int count;
    }

    static class Fortune {
        int id;
        String message;
        Fortune(int id, String message) { this.id = id; this.message = message; }
    }

    static String parseDbUrl(String raw) {
        if (raw == null || raw.isEmpty()) raw = "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable";
        if (raw.startsWith("postgres://") || raw.startsWith("postgresql://")) {
            URI u = URI.create(raw);
            String userInfo = u.getUserInfo() == null ? "bench:bench" : u.getUserInfo();
            String[] cred = userInfo.split(":", 2);
            String db = u.getPath() == null ? "bench" : u.getPath().replaceFirst("^/", "");
            return "jdbc:postgresql://" + u.getHost() + ":" + (u.getPort() > 0 ? u.getPort() : 5432) + "/" + db;
        }
        return raw;
    }

    static void getLink(HttpExchange ex, String code) throws IOException {
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT code, url FROM links WHERE code = ?")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    Http.sendJson(ex, 404, "{\"error\":\"not found\"}");
                    return;
                }
                String got = rs.getString(1);
                String url = rs.getString(2);
                Http.sendJson(ex, 200, "{\"code\":\"" + got + "\",\"url\":\"" + url + "\"}");
            }
        } catch (SQLException e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void createLink(HttpExchange ex) throws IOException {
        try {
            JsonNode root = Main.MAPPER.readTree(Http.readAll(ex, 1 << 20));
            if (root == null || !root.has("url") || !root.get("url").isTextual() || root.get("url").asText().isEmpty()) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
            String url = root.get("url").asText();
            String code = "gen-" + linkCounter.incrementAndGet();
            try (Connection c = ds.getConnection();
                 PreparedStatement ps = c.prepareStatement("INSERT INTO links(code, url) VALUES (?, ?)")) {
                ps.setString(1, code);
                ps.setString(2, url);
                ps.executeUpdate();
            }
            Http.sendJson(ex, 200, "{\"ok\":true}");
        } catch (IOException | SQLException e) {
            if (e instanceof SQLException) Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
            else Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
        }
    }

    // One query per virtual thread through the standard HikariCP pool.
    // (pgjdbc has no public pipeline API for SELECT batches; parallel
    // virtual threads are the idiomatic Java 25 way to run them.)
    private static final java.util.concurrent.ExecutorService VT_EXECUTOR =
            java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();

    private static int queryUrlLength(int i) {
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT url FROM links WHERE code = ?")) {
            ps.setString(1, String.format("code-%04d", i));
            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new IllegalStateException("link not found: " + i);
                }
                return rs.getString(1).length();
            }
        } catch (SQLException e) {
            throw new RuntimeException(e);
        }
    }

    static void queries(HttpExchange ex, String rawQuery) throws IOException {
        int count = Http.queryParam(rawQuery, "count", 20);
        if (count < 1) count = 1;
        if (count > 100) count = 100;
        try {
            java.util.concurrent.CompletableFuture<Integer>[] futures = new java.util.concurrent.CompletableFuture[count];
            for (int i = 1; i <= count; i++) {
                final int idx = i;
                futures[idx - 1] = java.util.concurrent.CompletableFuture.supplyAsync(
                        () -> queryUrlLength(idx), VT_EXECUTOR);
            }
            java.util.concurrent.CompletableFuture.allOf(futures).join();
            long sum = 0;
            for (var f : futures) {
                sum += f.get();
            }
            Http.sendJson(ex, 200, "{\"count\":" + count + ",\"sum\":" + sum + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void transfer(HttpExchange ex) throws IOException {
        int from, to;
        long amount;
        try {
            JsonNode root = Main.MAPPER.readTree(Http.readAll(ex, 1 << 20));
            if (root == null || !root.has("from") || !root.has("to") || !root.has("amount")
                    || !root.get("from").isIntegralNumber() || !root.get("to").isIntegralNumber()
                    || !root.get("amount").isIntegralNumber()) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
            from = root.get("from").asInt();
            to = root.get("to").asInt();
            amount = root.get("amount").asLong();
        } catch (Exception e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        if (from < 1 || from > 10 || to < 1 || to > 10 || from == to || amount <= 0) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        try (Connection c = ds.getConnection()) {
            c.setAutoCommit(false);
            boolean committed = false;
            try {
                int a = Math.min(from, to), b = Math.max(from, to);
                long balA, balB;
                try (PreparedStatement ps = c.prepareStatement("SELECT balance FROM accounts WHERE id = ? FOR UPDATE")) {
                    ps.setInt(1, a);
                    try (ResultSet rs = ps.executeQuery()) { rs.next(); balA = rs.getLong(1); }
                    ps.setInt(1, b);
                    try (ResultSet rs = ps.executeQuery()) { rs.next(); balB = rs.getLong(1); }
                }
                long balFrom = from == a ? balA : balB;
                if (balFrom < amount) {
                    c.rollback();
                    Http.sendJson(ex, 400, "{\"error\":\"insufficient\"}");
                    return;
                }
                try (PreparedStatement ps = c.prepareStatement("UPDATE accounts SET balance = balance - ? WHERE id = ?")) {
                    ps.setLong(1, amount);
                    ps.setInt(2, from);
                    ps.executeUpdate();
                }
                try (PreparedStatement ps = c.prepareStatement("UPDATE accounts SET balance = balance + ? WHERE id = ?")) {
                    ps.setLong(1, amount);
                    ps.setInt(2, to);
                    ps.executeUpdate();
                }
                c.commit();
                committed = true;
                Http.sendJson(ex, 200, "{\"ok\":true}");
            } catch (SQLException e) {
                try { c.rollback(); } catch (SQLException ignored) {}
                Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
            } finally {
                if (!committed) {
                    try { c.rollback(); } catch (SQLException ignored) {}
                }
                try { c.setAutoCommit(true); } catch (SQLException ignored) {}
            }
        } catch (SQLException e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void topLinks(HttpExchange ex) throws IOException {
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement(
                 "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100");
             ResultSet rs = ps.executeQuery()) {
            List<TopLink> items = new ArrayList<>(100);
            while (rs.next()) {
                TopLink it = new TopLink();
                it.id = rs.getLong(1);
                it.code = rs.getString(2);
                it.url = rs.getString(3);
                it.clicks = rs.getInt(4);
                it.updated_at = rs.getLong(5);
                items.add(it);
            }
            byte[] body = Main.MAPPER.writeValueAsBytes(items);
            ex.getResponseHeaders().set("Content-Type", "application/json");
            ex.sendResponseHeaders(200, body.length);
            try (OutputStream os = ex.getResponseBody()) {
                os.write(body);
            }
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void fortunes(HttpExchange ex) throws IOException {
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT id, message FROM fortunes");
             ResultSet rs = ps.executeQuery()) {
            List<Fortune> rows = new ArrayList<>();
            while (rs.next()) rows.add(new Fortune(rs.getInt(1), rs.getString(2)));
            rows.add(new Fortune(0, "Additional fortune added at request time."));
            rows.sort((a, b) -> a.message.compareTo(b.message));
            StringBuilder sb = new StringBuilder(1024);
            sb.append("<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>");
            for (Fortune f : rows) {
                sb.append("<tr><td>").append(f.id).append("</td><td>");
                appendEscaped(sb, f.message);
                sb.append("</td></tr>");
            }
            sb.append("</table></body></html>");
            Http.sendText(ex, 200, sb.toString(), "text/html; charset=utf-8");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    private static void appendEscaped(StringBuilder sb, String s) {
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '&' -> sb.append("&amp;");
                case '<' -> sb.append("&lt;");
                case '>' -> sb.append("&gt;");
                case '"' -> sb.append("&quot;");
                default -> sb.append(ch);
            }
        }
    }

    static void batchWrite(HttpExchange ex) throws IOException {
        BatchReq req;
        try {
            req = Main.MAPPER.readValue(Http.readAll(ex, 1 << 20), BatchReq.class);
        } catch (Exception e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        if (req == null || req.count < 1 || req.count > 100) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        StringBuilder sql = new StringBuilder("INSERT INTO batch_items(n, payload) VALUES ");
        for (int i = 0; i < req.count; i++) {
            if (i > 0) sql.append(',');
            sql.append("(?,?)");
        }
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement(sql.toString())) {
            for (int i = 0; i < req.count; i++) {
                ps.setInt(2 * i + 1, i);
                ps.setString(2 * i + 2, "batch-" + i + "-" + "x".repeat(32));
            }
            ps.executeUpdate();
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
            return;
        }
        Http.sendJson(ex, 200, "{\"ok\":true,\"rows\":" + req.count + "}");
    }

    private static final Pattern NAME_PARAM = Pattern.compile("name=\"?([^\";]+)\"?");

    private static String partName(Entity part) {
        try {
            ContentDispositionField cd = part.getHeader().getField("Content-Disposition", ContentDispositionField.class);
            if (cd != null && cd.getParameter("name") != null) return cd.getParameter("name");
        } catch (Exception ignored) {
        }
        var f = part.getHeader() == null ? null : part.getHeader().getField("Content-Disposition");
        if (f == null) return null;
        Matcher m = NAME_PARAM.matcher(f.getBody());
        return m.find() ? m.group(1) : null;
    }

    private record CsvRow(long id, String name, String quote, String note) {
    }

    static void csvImport(HttpExchange ex) throws IOException {
        String ct = ex.getRequestHeaders().getFirst("Content-Type");
        if (ct == null || !ct.toLowerCase().startsWith("multipart/form-data")) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        byte[] data;
        try {
            byte[] body = Http.readAll(ex, 16 * 1024 * 1024);
            byte[] prefix = ("Content-Type: " + ct + "\r\nMIME-Version: 1.0\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1);
            byte[] full = new byte[prefix.length + body.length];
            System.arraycopy(prefix, 0, full, 0, prefix.length);
            System.arraycopy(body, 0, full, prefix.length, body.length);
            Message message = new DefaultMessageBuilder().parseMessage(new ByteArrayInputStream(full));
            if (!(message.getBody() instanceof Multipart multipart)) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
            data = null;
            DefaultMessageWriter writer = new DefaultMessageWriter();
            for (Entity part : multipart.getBodyParts()) {
                if (!"file".equals(partName(part))) continue;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                writer.writeBody(part.getBody(), out);
                data = out.toByteArray();
                break;
            }
        } catch (Exception e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        if (data == null) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        List<CsvRow> rows = new ArrayList<>(10000);
        long checksum = 0;
        try (CSVParser parser = CSVFormat.RFC4180.builder().build()
                .parse(new StringReader(new String(data, StandardCharsets.UTF_8)))) {
            boolean first = true;
            for (CSVRecord rec : parser) {
                if (rec.size() != 4) {
                    Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                    return;
                }
                if (first) {
                    first = false;
                    if (!"id".equals(rec.get(0)) || !"name".equals(rec.get(1))
                            || !"quote".equals(rec.get(2)) || !"note".equals(rec.get(3))) {
                        Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                        return;
                    }
                    continue;
                }
                long id = Long.parseLong(rec.get(0));
                rows.add(new CsvRow(id, rec.get(1), rec.get(2), rec.get(3)));
                checksum += id;
            }
            if (first) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
        } catch (NumberFormatException | IOException e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        try (Connection c = ds.getConnection()) {
            c.setAutoCommit(false);
            boolean committed = false;
            try {
                try (PreparedStatement ps = c.prepareStatement(
                        "INSERT INTO csv_items(id, name, quote, note) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING")) {
                    for (CsvRow r : rows) {
                        ps.setLong(1, r.id());
                        ps.setString(2, r.name());
                        ps.setString(3, r.quote());
                        ps.setString(4, r.note());
                        ps.addBatch();
                    }
                    ps.executeBatch();
                }
                c.commit();
                committed = true;
            } catch (SQLException e) {
                try { c.rollback(); } catch (SQLException ignored) {}
                Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
                return;
            } finally {
                if (!committed) {
                    try { c.rollback(); } catch (SQLException ignored) {}
                }
                try { c.setAutoCommit(true); } catch (SQLException ignored) {}
            }
        } catch (SQLException e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
            return;
        }
        Http.sendJson(ex, 200, "{\"rows\":" + rows.size() + ",\"checksum\":" + checksum + "}");
    }

    private static void appendCsvField(StringBuilder sb, String v) {
        boolean quote = v.indexOf(',') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\r') >= 0 || v.indexOf('\n') >= 0;
        if (!quote) {
            sb.append(v);
            return;
        }
        sb.append('"');
        for (int i = 0; i < v.length(); i++) {
            char ch = v.charAt(i);
            if (ch == '"') sb.append("\"\"");
            else sb.append(ch);
        }
        sb.append('"');
    }

    private static byte[] buildCsvExport() {
        StringBuilder sb = new StringBuilder(365789);
        sb.append("id,name,quote,note\r\n");
        for (int i = 1; i <= 10000; i++) {
            String quote = i % 997 == 0 ? "he said \"hi, there\""
                    : i % 991 == 0 ? "line1\nline2" : "quote-" + i;
            String note = i % 991 == 0 ? "multi,part" : "note-" + i;
            appendCsvField(sb, Integer.toString(i));
            sb.append(',');
            appendCsvField(sb, "user-" + i);
            sb.append(',');
            appendCsvField(sb, quote);
            sb.append(',');
            appendCsvField(sb, note);
            sb.append("\r\n");
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS");

    private static void appendJsonString(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            switch (ch) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                default -> {
                    if (ch < 0x20) sb.append(String.format("\\u%04x", (int) ch));
                    else sb.append(ch);
                }
            }
        }
        sb.append('"');
    }

    private static String compactJson(String s) {
        StringBuilder out = new StringBuilder(s.length());
        boolean inStr = false, esc = false;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (inStr) {
                out.append(ch);
                if (esc) esc = false;
                else if (ch == '\\') esc = true;
                else if (ch == '"') inStr = false;
            } else if (ch == '"') {
                inStr = true;
                out.append(ch);
            } else if (ch != ' ' && ch != '\t' && ch != '\n' && ch != '\r') {
                out.append(ch);
            }
        }
        return out.toString();
    }

    static void pgTypes(HttpExchange ex) throws IOException {
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement("""
                     SELECT i::smallint, i::integer, (1234567890123)::bigint + i, (12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true, 'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8), 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid, date '2024-02-29', timestamp '2024-02-29 12:34:56.789', timestamptz '2024-02-29 12:34:56.789+00', '{"k":1,"arr":[1,2],"s":"é"}'::jsonb, ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[], '\\xdeadbeef'::bytea FROM generate_series(1, ?) AS i""")) {
            ps.setInt(1, 50);
            try (ResultSet rs = ps.executeQuery()) {
                StringBuilder sb = new StringBuilder(17472);
                sb.append('[');
                boolean first = true;
                while (rs.next()) {
                    if (!first) sb.append(',');
                    first = false;
                    short i2 = rs.getShort(1);
                    int i4 = rs.getInt(2);
                    long i8 = rs.getLong(3);
                    BigDecimal num = rs.getBigDecimal(4);
                    float f4 = rs.getFloat(5);
                    double f8 = rs.getDouble(6);
                    boolean b = rs.getBoolean(7);
                    String txt = (String) rs.getObject(8);
                    String vc = (String) rs.getObject(9);
                    String bp = (String) rs.getObject(10);
                    if (bp.length() < 8) bp = bp + " ".repeat(8 - bp.length());
                    UUID uu = (UUID) rs.getObject(11);
                    java.sql.Date d = (java.sql.Date) rs.getObject(12);
                    Timestamp ts = (Timestamp) rs.getObject(13);
                    OffsetDateTime tstz = rs.getObject(14, OffsetDateTime.class);
                    String js = rs.getString(15);
                    Object[] ia = (Object[]) ((java.sql.Array) rs.getObject(16)).getArray();
                    Object[] ta = (Object[]) ((java.sql.Array) rs.getObject(17)).getArray();
                    byte[] by = (byte[]) rs.getObject(18);

                    sb.append("{\"i2\":").append(i2)
                            .append(",\"i4\":").append(i4)
                            .append(",\"i8\":").append(i8)
                            .append(",\"num\":").append(num.toString())
                            .append(",\"f4\":").append(Float.toString(f4))
                            .append(",\"f8\":").append(Double.toString(f8))
                            .append(",\"b\":").append(b)
                            .append(",\"txt\":"); appendJsonString(sb, txt);
                    sb.append(",\"vc\":"); appendJsonString(sb, vc);
                    sb.append(",\"bp\":"); appendJsonString(sb, bp);
                    sb.append(",\"uu\":"); appendJsonString(sb, uu.toString());
                    sb.append(",\"d\":"); appendJsonString(sb, d.toLocalDate().toString());
                    sb.append(",\"ts\":"); appendJsonString(sb, ts.toLocalDateTime().format(TS_FMT));
                    sb.append(",\"tstz\":"); appendJsonString(sb, tstz.atZoneSameInstant(ZoneOffset.UTC).format(TS_FMT) + "Z");
                    sb.append(",\"js\":").append(compactJson(js));
                    sb.append(",\"ia\":[");
                    for (int k = 0; k < ia.length; k++) { if (k > 0) sb.append(','); sb.append(ia[k]); }
                    sb.append("],\"ta\":[");
                    for (int k = 0; k < ta.length; k++) { if (k > 0) sb.append(','); appendJsonString(sb, (String) ta[k]); }
                    sb.append("],\"by\":"); appendJsonString(sb, "\\x" + HexFormat.of().formatHex(by));
                    sb.append('}');
                }
                sb.append("]\n");
                Http.sendJson(ex, 200, sb.toString());
            }
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void rangeScan(HttpExchange ex, String rawQuery) throws IOException {
        int start = Http.queryParam(rawQuery, "start", 1);
        int length = Http.queryParam(rawQuery, "len", 20);
        if (start < 1) start = 1;
        if (length < 1) length = 1;
        if (length > 100) length = 100;
        try (Connection c = ds.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT id, code, url FROM links WHERE id >= ? ORDER BY id LIMIT ?")) {
            ps.setInt(1, start);
            ps.setInt(2, length);
            try (ResultSet rs = ps.executeQuery()) {
                StringBuilder sb = new StringBuilder(160 * length + 3);
                sb.append('[');
                boolean first = true;
                while (rs.next()) {
                    if (!first) sb.append(',');
                    first = false;
                    sb.append("{\"id\":").append(rs.getLong(1)).append(",\"code\":");
                    appendJsonString(sb, rs.getString(2));
                    sb.append(",\"url\":");
                    appendJsonString(sb, rs.getString(3));
                    sb.append('}');
                }
                sb.append("]\n");
                Http.sendJson(ex, 200, sb.toString());
            }
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }

    static void csvExport(HttpExchange ex) throws IOException {
        byte[] body = buildCsvExport();
        ex.getResponseHeaders().set("Content-Type", "text/csv; charset=utf-8");
        ex.sendResponseHeaders(200, body.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(body);
        }
    }
}
