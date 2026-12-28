import io.ktor.websocket.DefaultWebSocketSession
import io.ktor.websocket.Frame
import io.ktor.websocket.readText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.channels.Channel
import java.util.Collections

internal suspend fun DefaultWebSocketSession.handleWs() {
    val sender = launch {
        var tick = 0L
        while (isActive) {
            send(Frame.Text("{\"tick\":$tick}"))
            flush()
            tick++
            delay(250)
        }
    }
    try {
        for (frame in incoming) {
            if (frame is Frame.Close) break
        }
    } catch (e: Throwable) {
        // client gone
    } finally {
        sender.cancel()
    }
}

private class BcastSession(val session: DefaultWebSocketSession) {
    val queue = Channel<String>(Channel.UNLIMITED)
}

private val bcastSessions: MutableSet<BcastSession> =
    Collections.synchronizedSet(mutableSetOf())

internal suspend fun DefaultWebSocketSession.handleWsBroadcast() {
    val me = BcastSession(this)
    bcastSessions.add(me)
    val sender = launch {
        try {
            for (payload in me.queue) {
                send(Frame.Text(payload))
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            // client gone
        }
    }
    try {
        for (frame in incoming) {
            if (frame is Frame.Close) break
            if (frame is Frame.Text) {
                val payload = frame.readText()
                val snapshot = synchronized(bcastSessions) { bcastSessions.toList() }
                for (s in snapshot) s.queue.trySend(payload)
            }
        }
    } catch (e: Throwable) {
        // client gone
    } finally {
        bcastSessions.remove(me)
        me.queue.close()
        sender.cancel()
    }
}
