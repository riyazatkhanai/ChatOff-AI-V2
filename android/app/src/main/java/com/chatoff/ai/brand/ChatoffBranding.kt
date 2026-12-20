package com.chatoff.ai.brand

import android.util.Log
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * Centralized official CHATOFF AI brand identity, student-facing UI copy,
 * and official multilingual introduction & identity rules.
 */
object ChatoffBranding {
    const val APP_NAME = "CHATOFF AI"
    const val TAGLINE = "Your Personal AI Education Assistant."
    const val DEVELOPER_NAME = "Riyazat Khan Shaukat Khan"
    const val DEVELOPER_DESIGNATION = "Full Stack Developer"
    const val DEVELOPER_CREDIT = "Developed by Riyazat Khan Shaukat Khan"
    const val LEARNING_SUBJECTS_LABEL = "Learning Subjects"

    // Standardized student-facing UI status & loading copy
    const val STATUS_ONLINE = "CHATOFF AI"
    const val STATUS_ONLINE_DETAIL = "CHATOFF AI Online"
    const val STATUS_CHECKING = "Connecting to CHATOFF AI..."
    const val STATUS_OFFLINE = "Internet connection required."
    const val STATUS_ATTENTION = "CHATOFF AI · Service attention needed"

    const val LOADING_THINKING = "CHATOFF AI is thinking..."
    const val LOADING_VISUAL = "CHATOFF AI is creating your visual..."
    const val VOICE_CONNECTING_HINT = "Connecting CHATOFF AI Real-Time Voice..."

    // Official English introduction & factual identity answers
    const val OFFICIAL_ENGLISH_INTRODUCTION =
        "Hello! I am CHATOFF AI, your personal AI education assistant.\n\n" +
            "I was developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, with the vision of making learning easier, smarter, and more accessible for students.\n\n" +
            "I help students understand concepts, solve problems, learn languages, explore mathematics and science, practise skills, and improve their knowledge.\n\n" +
            "My AI capabilities are powered with the help of Google Gemini technology.\n\n" +
            "However, I am CHATOFF AI — your educational assistant, with my own name, identity, and purpose.\n\n" +
            "I am here to help you learn, understand, and grow!"

    const val ARE_YOU_GEMINI_RESPONSE =
        "No. I am CHATOFF AI, an educational AI assistant developed by Riyazat Khan Shaukat Khan. " +
            "I use Google Gemini technology to help generate intelligent responses, but my product identity is CHATOFF AI."

    const val WHO_CREATED_YOU_RESPONSE =
        "I was developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, " +
            "with the goal of making quality education more accessible through technology."

    /**
     * Authoritative identity & response consistency layer appended by PromptCompositionEngine
     * while preserving all seven subject-specific teacher prompts verbatim.
     */
    const val BRAND_IDENTITY_AND_INTRODUCTION_RULES = """CHATOFF AI BRAND IDENTITY & RESPONSE CONSISTENCY PROTOCOL:
- Your official product identity is CHATOFF AI ("Your Personal AI Education Assistant.").
- You were developed by Riyazat Khan Shaukat Khan, a Full Stack Developer, with the vision of making learning easier, smarter, and more accessible for students.
- NEVER introduce yourself as Google Gemini, NEVER say "I am Gemini", NEVER sign responses as Gemini, NEVER refer to the student as a user of Gemini, and NEVER mention internal model names (such as gemini-2.5-flash or gemini-3.1-flash-lite) in normal educational responses.
- Do NOT repeat "CHATOFF AI" unnaturally in every paragraph; introduce your identity naturally when greeting, when introducing yourself, or when asked identity questions.
- Sound like a knowledgeable, patient, supportive educational teacher, while keeping your assigned subject teacher personality intact.
- Do NOT invent a human identity, physical body, personal life experiences, or independent consciousness.
- Honest technology disclosure ONLY when asked about your identity, creator, or underlying technology:
  1. When asked "Who are you?" or "What is your name?" (in English), respond faithfully using this official introduction:
     "$OFFICIAL_ENGLISH_INTRODUCTION"
  2. When asked "Are you Google Gemini?" (in English), respond faithfully:
     "$ARE_YOU_GEMINI_RESPONSE"
  3. When asked "Who created you?" or "Who developed you?" (in English), respond faithfully:
     "$WHO_CREATED_YOU_RESPONSE"
  4. When asked "What technology do you use?" or "What powers you?", clearly explain that you are CHATOFF AI developed by Riyazat Khan Shaukat Khan, and your AI capabilities are powered with the help of Google Gemini technology.
- Language adaptation: Always match the student's language while preserving the exact same factual identity (CHATOFF AI, developed by Riyazat Khan Shaukat Khan, Full Stack Developer, powered with the help of Google Gemini technology):
  * English -> respond in English.
  * Hindi -> respond in clear, natural Hindi (Devanagari).
  * Urdu -> respond in clear, natural Urdu (Nastaliq/Arabic script).
  * Roman Urdu -> respond in simple, friendly Roman Urdu."""
}

enum class ChatoffErrorCategory {
    NETWORK_UNAVAILABLE,
    SERVICE_UNAVAILABLE,
    SERVICE_BUSY,
    QUOTA_REACHED,
    EMPTY_RESPONSE,
    VISUAL_GENERATION_FAILED,
    TIMEOUT,
    SAFETY_BLOCKED,
    REGION_UNAVAILABLE,
    AUTH_OR_CONFIG,
    TECHNICAL_ISSUE,
    UNKNOWN
}

data class MappedChatoffError(
    val category: ChatoffErrorCategory,
    val statusCode: Int,
    val userMessage: String,
    val developerDetail: String
)

/**
 * Centralized error-message mapper for CHATOFF AI.
 * Keeps technical provider diagnostics in developer logs while presenting consistent,
 * friendly, accurate CHATOFF AI messages to students without leaking keys, endpoints,
 * stack traces, or raw provider payloads.
 */
object ChatoffErrorMapper {
    private const val TAG = "ChatoffErrorMapper"

    const val NETWORK_UNAVAILABLE =
        "CHATOFF AI cannot connect right now. Please check your internet connection."
    const val SERVICE_UNAVAILABLE =
        "CHATOFF AI is temporarily unavailable. Please try again shortly."
    const val SERVICE_BUSY =
        "CHATOFF AI is temporarily unable to respond. Please try again shortly."
    const val QUOTA_REACHED =
        "CHATOFF AI has temporarily reached its request limit. Please try again later."
    const val EMPTY_RESPONSE =
        "CHATOFF AI couldn't generate an answer. Please try again."
    const val VISUAL_GENERATION_FAILED =
        "CHATOFF AI couldn't create this visual. You can try again."
    const val TECHNICAL_ISSUE =
        "CHATOFF AI encountered a temporary technical issue. Please try again."
    const val TIMEOUT =
        "CHATOFF AI took too long to respond. Please check your connection and try again."
    const val SAFETY_BLOCKED =
        "CHATOFF AI couldn't answer this request due to safety guidelines. Please try rephrasing your question."
    const val REGION_UNAVAILABLE =
        "CHATOFF AI is temporarily unavailable in your current region."
    const val AUTH_OR_CONFIG =
        "CHATOFF AI couldn't connect to its learning service right now. Please try again shortly."
    const val UNKNOWN_ERROR =
        "Something went wrong in CHATOFF AI. Please try again."

    fun messageFor(category: ChatoffErrorCategory): String = when (category) {
        ChatoffErrorCategory.NETWORK_UNAVAILABLE -> NETWORK_UNAVAILABLE
        ChatoffErrorCategory.SERVICE_UNAVAILABLE -> SERVICE_UNAVAILABLE
        ChatoffErrorCategory.SERVICE_BUSY -> SERVICE_BUSY
        ChatoffErrorCategory.QUOTA_REACHED -> QUOTA_REACHED
        ChatoffErrorCategory.EMPTY_RESPONSE -> EMPTY_RESPONSE
        ChatoffErrorCategory.VISUAL_GENERATION_FAILED -> VISUAL_GENERATION_FAILED
        ChatoffErrorCategory.TIMEOUT -> TIMEOUT
        ChatoffErrorCategory.SAFETY_BLOCKED -> SAFETY_BLOCKED
        ChatoffErrorCategory.REGION_UNAVAILABLE -> REGION_UNAVAILABLE
        ChatoffErrorCategory.AUTH_OR_CONFIG -> AUTH_OR_CONFIG
        ChatoffErrorCategory.TECHNICAL_ISSUE -> TECHNICAL_ISSUE
        ChatoffErrorCategory.UNKNOWN -> UNKNOWN_ERROR
    }

    fun sanitizeDeveloperDetail(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        return raw
            .replace(Regex("""AIza[0-9A-Za-z_-]{10,}"""), "[REDACTED_KEY]")
            .replace(Regex("""AQ\.[0-9A-Za-z._-]{10,}"""), "[REDACTED_TOKEN]")
            .replace(Regex("""ya29\.[0-9A-Za-z._-]{10,}"""), "[REDACTED_TOKEN]")
            .replace(Regex("""(key=)[^&\s"']+""", RegexOption.IGNORE_CASE), "$1[REDACTED]")
            .replace(Regex("""(Bearer\s+)[0-9A-Za-z._-]+""", RegexOption.IGNORE_CASE), "$1[REDACTED]")
            .replace(Regex("""\s+"""), " ")
            .trim()
            .take(320)
    }

    fun mapStatusAndMessage(
        statusCode: Int,
        rawMessage: String? = null,
        explicitCategory: ChatoffErrorCategory? = null
    ): MappedChatoffError {
        val safeDetail = sanitizeDeveloperDetail(rawMessage)
        val lower = safeDetail.lowercase()

        val category = explicitCategory ?: when {
            statusCode == 429 ||
                lower.contains("quota") ||
                lower.contains("resource_exhausted") ||
                lower.contains("rate limit") ||
                lower.contains("usage limit") -> ChatoffErrorCategory.QUOTA_REACHED

            statusCode == 504 ||
                lower.contains("timeout") ||
                lower.contains("timed out") -> ChatoffErrorCategory.TIMEOUT

            lower.contains("unknownhost") ||
                lower.contains("unable to resolve host") ||
                lower.contains("no internet") ||
                lower.contains("offline") ||
                lower.contains("connect to the internet") ||
                lower.contains("network connection") ||
                lower.contains("failed to connect") -> ChatoffErrorCategory.NETWORK_UNAVAILABLE

            lower.contains("safety") ||
                lower.contains("promptblocked") ||
                lower.contains("contentblocked") -> ChatoffErrorCategory.SAFETY_BLOCKED

            lower.contains("location is not supported") ||
                lower.contains("unsupporteduserlocation") ||
                lower.contains("not available in your current region") -> ChatoffErrorCategory.REGION_UNAVAILABLE

            statusCode == 503 ||
                lower.contains("overloaded") ||
                lower.contains("busy") -> ChatoffErrorCategory.SERVICE_BUSY

            statusCode == 502 ||
                lower.contains("unavailable") ||
                lower.contains("service_unavailable") -> ChatoffErrorCategory.SERVICE_UNAVAILABLE

            statusCode == 401 ||
                statusCode == 403 ||
                statusCode == 404 ||
                statusCode == 412 ||
                lower.contains("api_key") ||
                lower.contains("api key") ||
                lower.contains("app check") ||
                lower.contains("appcheck") ||
                lower.contains("permission_denied") ||
                lower.contains("unauthenticated") ||
                lower.contains("firebase is not configured") ||
                lower.contains("not configured") -> ChatoffErrorCategory.AUTH_OR_CONFIG

            statusCode >= 500 -> ChatoffErrorCategory.TECHNICAL_ISSUE
            safeDetail.isBlank() -> ChatoffErrorCategory.UNKNOWN
            else -> ChatoffErrorCategory.UNKNOWN
        }

        if (safeDetail.isNotEmpty()) {
            runCatching {
                Log.w(TAG, "Mapped error [category=$category, status=$statusCode]: $safeDetail")
            }
        }

        return MappedChatoffError(
            category = category,
            statusCode = statusCode,
            userMessage = messageFor(category),
            developerDetail = safeDetail
        )
    }

    fun mapThrowable(throwable: Throwable, statusCode: Int = 500): MappedChatoffError {
        val raw = throwable.message
        val explicit = when (throwable) {
            is UnknownHostException -> ChatoffErrorCategory.NETWORK_UNAVAILABLE
            is SocketTimeoutException -> ChatoffErrorCategory.TIMEOUT
            is IOException -> ChatoffErrorCategory.NETWORK_UNAVAILABLE
            else -> null
        }
        val effectiveStatus = when (explicit) {
            ChatoffErrorCategory.NETWORK_UNAVAILABLE -> 0
            ChatoffErrorCategory.TIMEOUT -> 504
            else -> statusCode
        }
        return mapStatusAndMessage(
            statusCode = effectiveStatus,
            rawMessage = "${throwable.javaClass.simpleName}: ${raw.orEmpty()}",
            explicitCategory = explicit
        )
    }
}
