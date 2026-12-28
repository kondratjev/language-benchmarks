import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receiveStream
import io.ktor.server.response.respondText
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider
import software.amazon.awssdk.core.sync.RequestBody
import software.amazon.awssdk.http.apache.ApacheHttpClient
import software.amazon.awssdk.regions.Region
import software.amazon.awssdk.services.s3.S3Client
import software.amazon.awssdk.services.s3.model.GetObjectRequest
import software.amazon.awssdk.services.s3.model.PutObjectRequest
import java.net.URI
import java.net.http.HttpClient
import java.time.Duration

@OptIn(ExperimentalCoroutinesApi::class)
internal val IO = Dispatchers.IO.limitedParallelism(64)
internal val json = Json { ignoreUnknownKeys = true }

internal lateinit var httpClient: HttpClient
internal var slowBase = "http://bench-slow:9000"
internal var s3Endpoint = "http://bench-s3:9000"
internal var s3Bucket = "bench"
internal var s3Access = "minioadmin"
internal var s3Secret = "minioadmin"
internal var s3Region = "us-east-1"

internal lateinit var s3Client: S3Client

internal fun initS3() {
    s3Client = S3Client.builder()
        .endpointOverride(URI.create(s3Endpoint))
        .region(Region.of(s3Region))
        .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(s3Access, s3Secret)))
        .serviceConfiguration { it.pathStyleAccessEnabled(true) }
        .httpClientBuilder(ApacheHttpClient.builder())
        .build()
}

internal fun envOr(name: String, fallback: String): String =
    System.getenv(name)?.takeIf { it.isNotEmpty() } ?: fallback

internal fun qs(s: String): String = json.encodeToString(s)

internal suspend fun ApplicationCall.respondJson(status: HttpStatusCode, body: String) {
    respondText(body, ContentType.Application.Json, status)
}

// Fresh depth-6 width-4 tree (5461 nodes); hand-built so key order is v then c.
internal fun nestedJson(): String {
    val sb = StringBuilder(1 shl 15)
    fun appendNode(depth: Int, acc: Int) {
        sb.append("{\"v\":").append(depth * 1000 + acc)
        if (depth < 6) {
            sb.append(",\"c\":[")
            for (i in 0 until 4) {
                if (i > 0) sb.append(',')
                appendNode(depth + 1, acc * 4 + i)
            }
            sb.append(']')
        }
        sb.append('}')
    }
    appendNode(0, 0)
    return sb.toString()
}

internal suspend fun ApplicationCall.readAll(limit: Int): ByteArray {
    val stream = receiveStream()
    // Bounded read: never materialize more than limit+1 bytes.
    val out = java.io.ByteArrayOutputStream()
    withContext(IO) {
        val buf = ByteArray(8192)
        while (true) {
            val n = stream.read(buf, 0, minOf(buf.size, limit + 1 - out.size()))
            if (n <= 0) break
            out.write(buf, 0, n)
            if (out.size() > limit) break
        }
    }
    val data = out.toByteArray()
    return if (data.size > limit) data.copyOf(limit) else data
}

// ---------- S3 (AWS SDK v2, path-style) ----------
internal suspend fun s3Put(key: String, body: ByteArray) {
    withContext(IO) {
        s3Client.putObject(
            PutObjectRequest.builder().bucket(s3Bucket).key(key).contentLength(body.size.toLong()).build(),
            RequestBody.fromBytes(body)
        )
    }
}

internal suspend fun s3Get(key: String): ByteArray = withContext(IO) {
    s3Client.getObject(GetObjectRequest.builder().bucket(s3Bucket).key(key).build()).use { it.readAllBytes() }
}
