import kotlinx.coroutines.sync.Semaphore
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import java.nio.charset.StandardCharsets

internal val argon2Sem = Semaphore(8)

// Argon2PasswordEncoder holds a single BouncyCastle Argon2BytesGenerator
// field, which is not thread-safe: concurrent encode/matches on a shared
// instance corrupt each other's state (verify returns false). Create one
// encoder per operation; construction is cheap next to the KDF itself.
internal fun newArgon2Encoder() = Argon2PasswordEncoder(16, 32, 1, 16384, 2)

// ---------- KDF ----------
internal fun readPassword(body: ByteArray): String? {
    return try {
        val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8))
        (el as? JsonObject)?.get("password")?.jsonPrimitive?.contentOrNull
    } catch (e: Exception) { null }
}

internal fun argon2Hash(pw: String): String = newArgon2Encoder().encode(pw)

internal fun argon2Verify(pw: String, encoded: String): Boolean =
    try { newArgon2Encoder().matches(pw, encoded) } catch (e: Exception) { false }
