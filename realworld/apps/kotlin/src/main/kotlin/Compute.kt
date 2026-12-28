import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.util.concurrent.atomic.AtomicBoolean

internal val aggregateGcDone = AtomicBoolean()

internal fun slowValue(body: String): Int {
    return try {
        val el = json.parseToJsonElement(body)
        (el as? JsonObject)?.get("value")?.jsonPrimitive?.intOrNull ?: 0
    } catch (e: Exception) { 0 }
}
