package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.IOException
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.concurrent.atomic.AtomicReference

data class GeminiHealthInfo(
    val isOnline: Boolean,
    val apiConfigured: Boolean,
    val apiAuthenticated: Boolean = true,
    val modelId: String,
    val provider: String,
    val rateLimitPerMinute: Int,
    val errorMessage: String? = null
)

class GeminiServiceException(
    val statusCode: Int,
    override val message: String
) : Exception(message)

/**
 * Secure HTTP/SSE client that communicates exclusively with the CHATOFF AI Gemini backend proxy.
 * Never holds or transmits a Gemini API key from the Android device.
 */
class GeminiBackendClient {

    private val activeConnection = AtomicReference<HttpURLConnection?>(null)

    suspend fun checkHealth(baseUrl: String): Result<GeminiHealthInfo> = withContext(Dispatchers.IO) {
        val normalized = normalizeBaseUrl(baseUrl)
            ?: return@withContext Result.failure(
                GeminiServiceException(0, "Invalid backend URL configured.")
            )

        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$normalized/api/health").openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = false
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = HEALTH_TIMEOUT_MS
                setRequestProperty("Accept", "application/json")
            }

            val code = conn.responseCode
            if (code in 300..399) {
                return@withContext Result.failure(
                    GeminiServiceException(
                        code,
                        "This backend URL requires browser sign-in (HTTP $code). Please deploy the CHATOFF AI backend to a public HTTPS host and set its URL in Settings."
                    )
                )
            }
            val body = readStreamSafe(if (code in 200..299) conn.inputStream else conn.errorStream)
            if (code !in 200..299) {
                return@withContext Result.failure(
                    GeminiServiceException(code, mapHttpErrorMessage(code, body))
                )
            }

            val json = JSONObject(body)
            val apiConfigured = json.optBoolean("apiConfigured", false)
            val apiAuthenticated = if (json.has("apiAuthenticated")) {
                json.optBoolean("apiAuthenticated", false)
            } else {
                apiConfigured
            }
            val authErrObj = json.optJSONObject("authError")
            val authErrMsg = authErrObj?.optString("message")?.takeIf { it.isNotBlank() }
                ?: json.optString("verificationError").takeIf { it.isNotBlank() }
            Result.success(
                GeminiHealthInfo(
                    isOnline = apiConfigured && apiAuthenticated && json.optString("status") == "online",
                    apiConfigured = apiConfigured,
                    apiAuthenticated = apiAuthenticated,
                    modelId = json.optString("model", DEFAULT_MODEL_LABEL),
                    provider = json.optString("provider", "Google Gemini Developer API"),
                    rateLimitPerMinute = json.optInt("rateLimitPerMinute", 12),
                    errorMessage = if (!apiConfigured || !apiAuthenticated) {
                        com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                    } else {
                        null
                    }
                )
            )
        } catch (e: SocketTimeoutException) {
            Result.failure(GeminiServiceException(504, com.chatoff.ai.brand.ChatoffErrorMapper.TIMEOUT))
        } catch (e: UnknownHostException) {
            Result.failure(GeminiServiceException(0, com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE))
        } catch (e: Exception) {
            val mapped = com.chatoff.ai.brand.ChatoffErrorMapper.mapThrowable(e, statusCode = 0)
            Result.failure(GeminiServiceException(0, mapped.userMessage))
        } finally {
            conn?.disconnect()
        }
    }

    fun streamChatResponse(
        baseUrl: String,
        subject: Subject,
        priorMessages: List<ChatMessage>,
        userPrompt: String
    ): Flow<String> = flow {
        val normalized = normalizeBaseUrl(baseUrl)
            ?: throw GeminiServiceException(0, com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG)

        val payload = JSONObject().apply {
            put("chatType", subject.id)
            put("message", userPrompt)
            val historyArray = JSONArray()
            priorMessages
                .filter { it.status == MessageStatus.COMPLETE && it.content.isNotBlank() }
                .takeLast(MAX_CONTEXT_MESSAGES)
                .forEach { msg ->
                    historyArray.put(
                        JSONObject().apply {
                            put("role", if (msg.role == MessageRole.USER) "user" else "assistant")
                            put("content", msg.content)
                        }
                    )
                }
            put("history", historyArray)
        }

        var conn: HttpURLConnection? = null
        try {
            conn = (URL("$normalized/api/chat/stream").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                instanceFollowRedirects = false
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = STREAM_READ_TIMEOUT_MS
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                setRequestProperty("Accept", "text/event-stream")
                setRequestProperty("Cache-Control", "no-cache")
            }
            activeConnection.set(conn)

            conn.outputStream.use { out ->
                out.write(payload.toString().toByteArray(Charsets.UTF_8))
                out.flush()
            }

            val code = conn.responseCode
            if (code in 300..399) {
                throw GeminiServiceException(
                    code,
                    com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
            }
            if (code !in 200..299) {
                val errBody = readStreamSafe(conn.errorStream)
                throw GeminiServiceException(code, mapHttpErrorMessage(code, errBody))
            }

            val contentType = conn.contentType.orEmpty().lowercase()
            if (contentType.contains("text/html")) {
                throw GeminiServiceException(
                    502,
                    com.chatoff.ai.brand.ChatoffErrorMapper.SERVICE_UNAVAILABLE
                )
            }

            BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { reader ->
                while (currentCoroutineContext().isActive) {
                    val line = reader.readLine() ?: break
                    if (!line.startsWith("data:")) continue
                    val data = line.removePrefix("data:").trim()
                    if (data.isEmpty() || data == "[DONE]") continue

                    val event = runCatching { JSONObject(data) }.getOrNull() ?: continue
                    if (event.has("error")) {
                        val errObj = event.optJSONObject("error")
                        val errStatus = errObj?.optInt("status", 500) ?: 500
                        val rawErrMsg = errObj?.optString("message").orEmpty()
                        val mapped = com.chatoff.ai.brand.ChatoffErrorMapper.mapStatusAndMessage(
                            statusCode = errStatus,
                            rawMessage = rawErrMsg
                        )
                        throw GeminiServiceException(errStatus, mapped.userMessage)
                    }

                    if (event.has("delta")) {
                        val delta = event.optString("delta", "")
                        if (delta.isNotEmpty()) {
                            emit(delta)
                        }
                    }

                    if (event.optBoolean("done", false)) {
                        break
                    }
                }
            }
        } catch (e: GeminiServiceException) {
            throw e
        } catch (e: SocketTimeoutException) {
            throw GeminiServiceException(
                504,
                com.chatoff.ai.brand.ChatoffErrorMapper.TIMEOUT
            )
        } catch (e: UnknownHostException) {
            throw GeminiServiceException(0, com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE)
        } catch (e: IOException) {
            if (!currentCoroutineContext().isActive) {
                throw e
            }
            throw GeminiServiceException(
                0,
                com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE
            )
        } finally {
            activeConnection.compareAndSet(conn, null)
            runCatching { conn?.disconnect() }
        }
    }.flowOn(Dispatchers.IO)

    fun cancelActiveRequest() {
        val conn = activeConnection.getAndSet(null)
        runCatching { conn?.disconnect() }
    }

    private fun normalizeBaseUrl(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
            return null
        }
        return trimmed
    }

    private fun readStreamSafe(stream: java.io.InputStream?): String {
        if (stream == null) return ""
        return runCatching {
            BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
        }.getOrDefault("")
    }

    internal fun mapHttpErrorMessage(statusCode: Int, rawBody: String): String {
        val parsedMessage = runCatching {
            JSONObject(rawBody).optString("message").takeIf { it.isNotBlank() }
        }.getOrNull()

        return com.chatoff.ai.brand.ChatoffErrorMapper.mapStatusAndMessage(
            statusCode = statusCode,
            rawMessage = parsedMessage ?: rawBody
        ).userMessage
    }

    companion object {
        private const val CONNECT_TIMEOUT_MS = 30_000
        private const val HEALTH_TIMEOUT_MS = 35_000
        private const val STREAM_READ_TIMEOUT_MS = 60_000
        private const val MAX_CONTEXT_MESSAGES = 24
        const val DEFAULT_MODEL_LABEL = "gemini-3.1-flash-lite"
    }
}
