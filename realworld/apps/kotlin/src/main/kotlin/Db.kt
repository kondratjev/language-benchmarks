import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.withContext
import org.apache.commons.csv.CSVFormat
import java.io.StringReader
import java.net.URI
import java.nio.charset.StandardCharsets
import java.math.BigDecimal
import java.sql.Connection
import java.sql.Timestamp
import java.time.OffsetDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID
import java.util.concurrent.atomic.AtomicLong

internal lateinit var ds: HikariDataSource

internal val linkCounter = AtomicLong()

internal fun parseDbUrl(raw0: String?): String {
    var raw = raw0
    if (raw.isNullOrEmpty()) raw = "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable"
    if (raw.startsWith("postgres://") || raw.startsWith("postgresql://")) {
        val u = URI.create(raw)
        val db = (u.path ?: "bench").removePrefix("/")
        val port = if (u.port > 0) u.port else 5432
        return "jdbc:postgresql://${u.host}:$port/$db"
    }
    return raw
}

// ---------- DB helpers ----------
internal suspend fun <T> dbQuery(block: (Connection) -> T): T = withContext(IO) {
    ds.connection.use { block(it) }
}

// ---------- CSV import/export ----------
internal data class CsvRow(val id: Long, val name: String, val quote: String, val note: String)

internal fun parseCsv(data: ByteArray): Pair<List<CsvRow>, Long> {
    val rows = mutableListOf<CsvRow>()
    var checksum = 0L
    StringReader(String(data, StandardCharsets.UTF_8)).use { reader ->
        CSVFormat.RFC4180.builder().build().parse(reader).use { parser ->
            var first = true
            for (rec in parser) {
                if (rec.size() != 4) throw IllegalArgumentException("bad record")
                if (first) {
                    first = false
                    if (rec.get(0) != "id" || rec.get(1) != "name" || rec.get(2) != "quote" || rec.get(3) != "note") {
                        throw IllegalArgumentException("bad header")
                    }
                    continue
                }
                val id = rec.get(0).toLong()
                rows.add(CsvRow(id, rec.get(1), rec.get(2), rec.get(3)))
                checksum += id
            }
            if (first) throw IllegalArgumentException("empty")
        }
    }
    return rows to checksum
}

internal suspend fun insertCsvRows(rows: List<CsvRow>) {
    dbQuery { c: Connection ->
        c.autoCommit = false
        var committed = false
        try {
            c.prepareStatement("INSERT INTO csv_items(id, name, quote, note) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING").use { ps ->
                for (r in rows) {
                    ps.setLong(1, r.id); ps.setString(2, r.name); ps.setString(3, r.quote); ps.setString(4, r.note)
                    ps.addBatch()
                }
                ps.executeBatch()
            }
            c.commit(); committed = true
        } catch (e: Exception) {
            try { c.rollback() } catch (ignored: Exception) {}
            throw e
        } finally {
            if (!committed) { try { c.rollback() } catch (ignored: Exception) {} }
            try { c.autoCommit = true } catch (ignored: Exception) {}
        }
    }
}

private fun appendCsvField(sb: StringBuilder, v: String) {
    if (v.none { it == ',' || it == '"' || it == '\r' || it == '\n' }) { sb.append(v); return }
    sb.append('"')
    for (ch in v) {
        if (ch == '"') sb.append("\"\"") else sb.append(ch)
    }
    sb.append('"')
}

internal fun csvExportBytes(): ByteArray = buildString(365789) {
    append("id,name,quote,note\r\n")
    for (i in 1..10000) {
        val quote = if (i % 997 == 0) "he said \"hi, there\""
            else if (i % 991 == 0) "line1\nline2" else "quote-$i"
        val note = if (i % 991 == 0) "multi,part" else "note-$i"
        appendCsvField(this, i.toString()); append(',')
        appendCsvField(this, "user-$i"); append(',')
        appendCsvField(this, quote); append(',')
        appendCsvField(this, note)
        append("\r\n")
    }
}.toByteArray(StandardCharsets.UTF_8)

private val TS_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS")

private fun compactJson(s: String): String {
    val out = StringBuilder(s.length)
    var inStr = false; var esc = false
    for (ch in s) {
        if (inStr) {
            out.append(ch)
            if (esc) esc = false
            else if (ch == '\\') esc = true
            else if (ch == '"') inStr = false
        } else if (ch == '"') { inStr = true; out.append(ch) }
        else if (ch != ' ' && ch != '\t' && ch != '\n' && ch != '\r') out.append(ch)
    }
    return out.toString()
}

internal suspend fun pgTypesBytes(): ByteArray = dbQuery { c: Connection ->
    val sb = StringBuilder(17472)
    sb.append('[')
    c.prepareStatement("""SELECT i::smallint, i::integer, (1234567890123)::bigint + i, (12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true, 'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8), 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid, date '2024-02-29', timestamp '2024-02-29 12:34:56.789', timestamptz '2024-02-29 12:34:56.789+00', '{"k":1,"arr":[1,2],"s":"é"}'::jsonb, ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[], '\xdeadbeef'::bytea FROM generate_series(1, ?) AS i""").use { ps ->
        ps.setInt(1, 50)
        ps.executeQuery().use { rs ->
            var first = true
            while (rs.next()) {
                if (!first) sb.append(',')
                first = false
                val i2 = rs.getShort(1)
                val i4 = rs.getInt(2)
                val i8 = rs.getLong(3)
                val num = rs.getBigDecimal(4)
                val f4 = rs.getFloat(5)
                val f8 = rs.getDouble(6)
                val b = rs.getBoolean(7)
                val txt = rs.getObject(8) as String
                val vc = rs.getObject(9) as String
                var bp = rs.getObject(10) as String
                if (bp.length < 8) bp += " ".repeat(8 - bp.length)
                val uu = rs.getObject(11) as UUID
                val d = rs.getObject(12) as java.sql.Date
                val ts = rs.getObject(13) as Timestamp
                val tstz = rs.getObject(14, OffsetDateTime::class.java)
                val js = rs.getString(15)
                val ia = (rs.getObject(16) as java.sql.Array).array as Array<*>
                val ta = (rs.getObject(17) as java.sql.Array).array as Array<*>
                val by = rs.getObject(18) as ByteArray

                sb.append("{\"i2\":").append(i2)
                    .append(",\"i4\":").append(i4)
                    .append(",\"i8\":").append(i8)
                    .append(",\"num\":").append(num.toString())
                    .append(",\"f4\":").append(f4.toString())
                    .append(",\"f8\":").append(f8.toString())
                    .append(",\"b\":").append(b)
                    .append(",\"txt\":").append(qs(txt))
                    .append(",\"vc\":").append(qs(vc))
                    .append(",\"bp\":").append(qs(bp))
                    .append(",\"uu\":").append(qs(uu.toString()))
                    .append(",\"d\":").append(qs(d.toLocalDate().toString()))
                    .append(",\"ts\":").append(qs(ts.toLocalDateTime().format(TS_FMT)))
                    .append(",\"tstz\":").append(qs(tstz.atZoneSameInstant(ZoneOffset.UTC).format(TS_FMT) + "Z"))
                    .append(",\"js\":").append(compactJson(js))
                    .append(",\"ia\":[")
                for (k in ia.indices) { if (k > 0) sb.append(','); sb.append(ia[k]) }
                sb.append("],\"ta\":[")
                for (k in ta.indices) { if (k > 0) sb.append(','); sb.append(qs(ta[k] as String)) }
                sb.append("],\"by\":").append(qs("\\x" + by.joinToString("") { "%02x".format(it) }))
                sb.append('}')
            }
        }
    }
    sb.append("]\n")
    sb.toString().toByteArray(StandardCharsets.UTF_8)
}

internal suspend fun rangeScanBytes(start0: Int, len0: Int): ByteArray {
    var start = start0
    var length = len0
    if (start < 1) start = 1
    if (length < 1) length = 1
    if (length > 100) length = 100
    return dbQuery { c: Connection ->
        val sb = StringBuilder(160 * length + 3)
        sb.append('[')
        c.prepareStatement("SELECT id, code, url FROM links WHERE id >= ? ORDER BY id LIMIT ?").use { ps ->
            ps.setInt(1, start); ps.setInt(2, length)
            ps.executeQuery().use { rs ->
                var first = true
                while (rs.next()) {
                    if (!first) sb.append(',')
                    first = false
                    sb.append("""{"id":${rs.getLong(1)},"code":${qs(rs.getString(2))},"url":${qs(rs.getString(3))}}""")
                }
            }
        }
        sb.append("]\n")
        sb.toString().toByteArray(StandardCharsets.UTF_8)
    }
}

internal fun queryUrlLength(i: Int): Int {
    ds.connection.use { c ->
        c.prepareStatement("SELECT url FROM links WHERE code = ?").use { ps ->
            ps.setString(1, "code-%04d".format(i))
            ps.executeQuery().use { rs ->
                if (!rs.next()) throw IllegalStateException("link not found: $i")
                return rs.getString(1).length
            }
        }
    }
}
