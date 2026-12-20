package com.chatoff.ai

import android.app.Application
import com.chatoff.ai.ai.GeminiBackendClient
import com.chatoff.ai.ai.GeminiServiceException
import com.chatoff.ai.brand.ChatoffErrorMapper
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.atomic.AtomicBoolean

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class GeminiBackendClientTest {

    private lateinit var serverSocket: ServerSocket
    private lateinit var serverThread: Thread
    private val running = AtomicBoolean(false)
    private lateinit var baseUrl: String
    private val client = GeminiBackendClient()

    @Before
    fun setUp() {
        serverSocket = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        running.set(true)
        baseUrl = "http://127.0.0.1:${serverSocket.localPort}"

        serverThread = Thread {
            while (running.get()) {
                val socket = runCatching { serverSocket.accept() }.getOrNull() ?: break
                handleClient(socket)
            }
        }.apply {
            isDaemon = true
            start()
        }
    }

    @After
    fun tearDown() {
        running.set(false)
        runCatching { serverSocket.close() }
        runCatching { serverThread.join(1000) }
    }

    private fun handleClient(socket: Socket) {
        socket.use { s ->
            val reader = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8))
            val requestLine = reader.readLine() ?: return
            val path = requestLine.split(" ").getOrNull(1).orEmpty()

            var contentLength = 0
            while (true) {
                val header = reader.readLine() ?: break
                if (header.isEmpty()) break
                if (header.startsWith("Content-Length:", ignoreCase = true)) {
                    contentLength = header.substringAfter(":").trim().toIntOrNull() ?: 0
                }
            }

            val bodyChars = CharArray(contentLength)
            var totalRead = 0
            while (totalRead < contentLength) {
                val count = reader.read(bodyChars, totalRead, contentLength - totalRead)
                if (count <= 0) break
                totalRead += count
            }
            val reqBody = String(bodyChars, 0, totalRead)

            val out = s.getOutputStream()
            when {
                path == "/api/health" -> {
                    val body = """{"status":"online","provider":"Google Gemini Developer API","tier":"free","model":"gemini-3.1-flash-lite","apiConfigured":true,"apiAuthenticated":true,"rateLimitPerMinute":12}"""
                        .toByteArray(Charsets.UTF_8)
                    writeResponse(out, "200 OK", "application/json; charset=utf-8", body)
                }
                path == "/api/health-unauth" -> {
                    val body = """{"status":"online","provider":"Google Gemini Developer API","tier":"free","model":"gemini-3.1-flash-lite","apiConfigured":true,"apiAuthenticated":false,"rateLimitPerMinute":12,"authError":{"code":"API_KEY_INVALID","message":"The configured Gemini API key is invalid or expired."}}"""
                        .toByteArray(Charsets.UTF_8)
                    writeResponse(out, "200 OK", "application/json; charset=utf-8", body)
                }
                path == "/api/chat/stream" && reqBody.contains("TRIGGER_429") -> {
                    val err = """{"code":"QUOTA_EXCEEDED","message":"Gemini usage limit reached. Please try again later."}"""
                        .toByteArray(Charsets.UTF_8)
                    writeResponse(out, "429 Too Many Requests", "application/json; charset=utf-8", err)
                }
                path == "/api/chat/stream" && reqBody.contains("TRIGGER_403") -> {
                    val err = """{"code":"AUTH_ERROR","message":"Gemini API authentication failed on the backend."}"""
                        .toByteArray(Charsets.UTF_8)
                    writeResponse(out, "403 Forbidden", "application/json; charset=utf-8", err)
                }
                path == "/api/chat/stream" && reqBody.contains("TRIGGER_302") -> {
                    val headers = buildString {
                        append("HTTP/1.1 302 Found\r\n")
                        append("Location: /__cookie_check.html\r\n")
                        append("Content-Length: 0\r\n")
                        append("Connection: close\r\n\r\n")
                    }
                    out.write(headers.toByteArray(Charsets.UTF_8))
                    out.flush()
                }
                path == "/api/chat/stream" -> {
                    val sse = buildString {
                        append(": stream-open\n\n")
                        append("data: {\"delta\":\"Step 1: \"}\n\n")
                        append("data: {\"delta\":\"x = 5\"}\n\n")
                        append("data: {\"done\":true,\"model\":\"gemini-3.1-flash-lite\"}\n\n")
                    }.toByteArray(Charsets.UTF_8)
                    writeResponse(out, "200 OK", "text/event-stream; charset=utf-8", sse)
                }
                else -> {
                    writeResponse(out, "404 Not Found", "text/plain", "Not Found".toByteArray(Charsets.UTF_8))
                }
            }
        }
    }

    private fun writeResponse(
        out: java.io.OutputStream,
        status: String,
        contentType: String,
        body: ByteArray
    ) {
        val headers = buildString {
            append("HTTP/1.1 $status\r\n")
            append("Content-Type: $contentType\r\n")
            append("Content-Length: ${body.size}\r\n")
            append("Connection: close\r\n\r\n")
        }
        out.write(headers.toByteArray(Charsets.UTF_8))
        out.write(body)
        out.flush()
    }

    @Test
    fun healthCheckParsesOnlineStatusAndModel() = runBlocking {
        val result = client.checkHealth(baseUrl)
        assertTrue(result.isSuccess)
        val info = result.getOrThrow()
        assertTrue(info.isOnline)
        assertTrue(info.apiAuthenticated)
        assertEquals("gemini-3.1-flash-lite", info.modelId)
        assertEquals(12, info.rateLimitPerMinute)
    }

    @Test
    fun streamingReceivesOrderedSseDeltasAcrossAllSevenChatModes() = runBlocking {
        assertEquals(7, Subject.entries.size)
        for (subject in Subject.entries) {
            val chunks = client.streamChatResponse(
                baseUrl = baseUrl,
                subject = subject,
                priorMessages = emptyList(),
                userPrompt = "Test prompt for ${subject.displayName}"
            ).toList()
            assertEquals(listOf("Step 1: ", "x = 5"), chunks)
        }
    }

    @Test
    fun quota429MapsToRequiredUserMessage() = runBlocking {
        var caught: GeminiServiceException? = null
        try {
            client.streamChatResponse(
                baseUrl = baseUrl,
                subject = Subject.START_NEW_CHAT,
                priorMessages = emptyList(),
                userPrompt = "TRIGGER_429"
            ).toList()
        } catch (e: GeminiServiceException) {
            caught = e
        }
        assertEquals(429, caught?.statusCode)
        assertEquals(ChatoffErrorMapper.QUOTA_REACHED, caught?.message)
    }

    @Test
    fun auth403MapsToClearAuthError() = runBlocking {
        var caught: GeminiServiceException? = null
        try {
            client.streamChatResponse(
                baseUrl = baseUrl,
                subject = Subject.SCIENCE,
                priorMessages = emptyList(),
                userPrompt = "TRIGGER_403"
            ).toList()
        } catch (e: GeminiServiceException) {
            caught = e
        }
        assertEquals(403, caught?.statusCode)
        assertTrue(caught?.message?.contains("authentication", ignoreCase = true) == true)
    }

    @Test
    fun loginRedirect302FailsFastWithActionableError() = runBlocking {
        var caught: GeminiServiceException? = null
        try {
            client.streamChatResponse(
                baseUrl = baseUrl,
                subject = Subject.START_NEW_CHAT,
                priorMessages = emptyList(),
                userPrompt = "TRIGGER_302"
            ).toList()
        } catch (e: GeminiServiceException) {
            caught = e
        }
        assertEquals(302, caught?.statusCode)
        assertTrue(caught?.message?.contains("public HTTPS", ignoreCase = true) == true)
    }
}
