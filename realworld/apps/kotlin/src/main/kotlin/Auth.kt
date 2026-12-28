import com.nimbusds.jose.JWSAlgorithm
import com.nimbusds.jose.JWSHeader
import com.nimbusds.jose.crypto.MACSigner
import com.nimbusds.jose.crypto.MACVerifier
import com.nimbusds.jwt.JWTClaimsSet
import com.nimbusds.jwt.SignedJWT
import java.nio.charset.StandardCharsets
import java.util.Date

internal val JWT_SECRET: String = System.getenv("JWT_SECRET")?.takeIf { it.isNotEmpty() } ?: "realworld-secret-2026-32-bytes-key"
internal val jwtSecretBytes: ByteArray = JWT_SECRET.toByteArray(StandardCharsets.UTF_8)

internal fun makeToken(): String {
    val now = System.currentTimeMillis() / 1000
    val claims = JWTClaimsSet.Builder()
        .subject("bench")
        .expirationTime(Date(4102444800L * 1000))
        .issueTime(Date(now * 1000))
        .build()
    val signed = SignedJWT(JWSHeader(JWSAlgorithm.HS256), claims)
    signed.sign(MACSigner(jwtSecretBytes))
    return signed.serialize()
}

internal fun verifyToken(token: String): String? {
    val signed = try { SignedJWT.parse(token) } catch (e: Exception) { return null }
    if (signed.header.algorithm != JWSAlgorithm.HS256) return null
    val ok = try { signed.verify(MACVerifier(jwtSecretBytes)) } catch (e: Exception) { return null }
    if (!ok) return null
    val claims = signed.jwtClaimsSet
    val sub = claims.subject?.takeIf { it.isNotEmpty() } ?: return null
    val exp = claims.expirationTime?.time?.div(1000) ?: return null
    if (exp <= System.currentTimeMillis() / 1000) return null
    return sub
}
