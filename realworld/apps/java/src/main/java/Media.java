import com.sun.net.httpserver.HttpExchange;
import org.apache.james.mime4j.dom.Entity;
import org.apache.james.mime4j.dom.Message;
import org.apache.james.mime4j.dom.Multipart;
import org.apache.james.mime4j.message.DefaultMessageBuilder;
import org.apache.james.mime4j.message.DefaultMessageWriter;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicLong;

final class Media {
    static final int UPLOAD_SLOTS = 64;
    static final int STREAM_CHUNK = 64 * 1024;
    static final int STREAM_PARTS = 16;

    static S3Client s3;
    static String s3Bucket;
    static final AtomicLong mediaCounter = new AtomicLong();
    static FileChannel[][] uploadChannels;
    static final AtomicLong uploadCounter = new AtomicLong();
    static final byte[] STREAM_BYTES = makeStreamChunk();

    static byte[] makeStreamChunk() {
        byte[] b = new byte[STREAM_CHUNK];
        for (int i = 0; i < b.length; i++) b[i] = (byte) ((i * 31 + 7) & 0xff);
        return b;
    }

    static void writeFully(FileChannel ch, ByteBuffer buf) throws IOException {
        long pos = 0;
        while (buf.hasRemaining()) {
            long n = ch.write(buf, pos);
            if (n <= 0) break;
            pos += n;
        }
    }

    static void upload(HttpExchange ex) throws IOException {
        try {
            String ct = ex.getRequestHeaders().getFirst("Content-Type");
            if (ct == null || !ct.toLowerCase().startsWith("multipart/form-data")) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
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
            int slot = (int) (uploadCounter.getAndIncrement() % UPLOAD_SLOTS);
            DefaultMessageWriter writer = new DefaultMessageWriter();
            int files = 0;
            long bytes = 0;
            for (Entity part : multipart.getBodyParts()) {
                if (part.getFilename() == null) continue;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                writer.writeBody(part.getBody(), out);
                byte[] data = out.toByteArray();
                if (files < 2) writeFully(uploadChannels[slot][files], ByteBuffer.wrap(data));
                bytes += data.length;
                files++;
            }
            if (files == 0) {
                Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
                return;
            }
            Http.sendJson(ex, 200, "{\"ok\":true,\"files\":" + files + ",\"bytes\":" + bytes + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
        }
    }

    static void media(HttpExchange ex) throws IOException {
        byte[] body = Http.readAll(ex, 4 << 20);
        String key = "media-" + ProcessHandle.current().pid() + "-" + mediaCounter.incrementAndGet() + ".bin";
        try {
            s3.putObject(
                    PutObjectRequest.builder().bucket(s3Bucket).key(key).build(),
                    RequestBody.fromBytes(body));
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"s3 error\"}");
            return;
        }
        try (Connection c = Db.ds.getConnection();
             PreparedStatement ps = c.prepareStatement("INSERT INTO media(object_key, bytes) VALUES (?, ?)")) {
            ps.setString(1, key);
            ps.setInt(2, body.length);
            ps.executeUpdate();
        } catch (SQLException e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
            return;
        }
        Http.sendJson(ex, 200, "{\"ok\":true,\"bytes\":" + body.length + "}");
    }

    static void mediaRead(HttpExchange ex) throws IOException {
        try (var obj = s3.getObject(GetObjectRequest.builder().bucket(s3Bucket).key("media-fixture.bin").build())) {
            byte[] data = obj.readAllBytes();
            ex.getResponseHeaders().set("Content-Type", "application/octet-stream");
            ex.sendResponseHeaders(200, data.length);
            try (OutputStream os = ex.getResponseBody()) {
                os.write(data);
            }
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"s3 error\"}");
        }
    }

    static void stream(HttpExchange ex) throws IOException {
        ex.getResponseHeaders().set("Content-Type", "application/octet-stream");
        ex.sendResponseHeaders(200, STREAM_CHUNK * STREAM_PARTS);
        try (OutputStream os = ex.getResponseBody()) {
            for (int i = 0; i < STREAM_PARTS; i++) os.write(STREAM_BYTES);
        }
    }

}
