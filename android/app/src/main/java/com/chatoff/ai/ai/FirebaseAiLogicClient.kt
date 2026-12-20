package com.chatoff.ai.ai

import android.content.Context
import android.graphics.BitmapFactory
import android.util.Log
import com.chatoff.ai.BuildConfig
import com.chatoff.ai.documents.DocxParser
import com.chatoff.ai.documents.PdfIntelligenceEngine
import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.APINotConfiguredException
import com.google.firebase.ai.type.Content
import com.google.firebase.ai.type.ContentBlockedException
import com.google.firebase.ai.type.FirebaseAIException
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.InvalidAPIKeyException
import com.google.firebase.ai.type.PromptBlockedException
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ServiceDisabledException
import com.google.firebase.ai.type.UnsupportedUserLocationException
import com.google.firebase.ai.type.content
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

/**
 * Direct Android Multimodal Gemini client powered by Firebase AI Logic
 * (Gemini Developer API backend — Spark free plan) and protected by Firebase App Check
 * (Debug Provider in debug builds, Play Integrity in release builds).
 *
 * Capabilities:
 * - Native multimodal image understanding (JPG/JPEG/PNG/WEBP via Bitmap parts).
 * - Native PDF understanding (inline PDF bytes up to 12 MB + scanned/large page rendering fallback).
 * - Structured Word (.docx) extraction + embedded image analysis.
 * - Project workspace custom instructions and retrieved reference file excerpts.
 * - Transient error retry protection with zero hardcoded API keys.
 */
class FirebaseAiLogicClient(
    private val context: Context,
    override val modelId: String = BuildConfig.GEMINI_MODEL_NAME
) : AiChatClient {

    override val providerLabel: String = "Firebase AI Logic · Gemini Developer API (Spark)"
    override val appCheckModeLabel: String = AppCheckProviderInstaller.MODE_LABEL

    private fun resolveFirebaseApp(): FirebaseApp? {
        val app = FirebaseApp.getApps(context).firstOrNull()
            ?: runCatching { FirebaseApp.initializeApp(context) }.getOrNull()
        if (app != null) {
            AppCheckProviderInstaller.install(context)
        }
        return app
    }

    private fun createModel(systemInstructionText: String? = null): GenerativeModel {
        val app = resolveFirebaseApp()
            ?: run {
                runCatching { Log.w(TAG, MISSING_FIREBASE_CONFIG_MESSAGE) }
                throw GeminiServiceException(
                    statusCode = 412,
                    message = com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
            }

        val aiService = Firebase.ai(
            app = app,
            backend = GenerativeBackend.googleAI()
        )

        val systemInstruction = systemInstructionText
            ?.takeIf { it.isNotBlank() }
            ?.let { content { text(it) } }

        return aiService.generativeModel(
            modelName = modelId,
            systemInstruction = systemInstruction
        )
    }

    override suspend fun checkHealth(): Result<GeminiHealthInfo> = withContext(Dispatchers.IO) {
        val app = resolveFirebaseApp()
        if (app == null) {
            runCatching { Log.w(TAG, MISSING_FIREBASE_CONFIG_MESSAGE) }
            return@withContext Result.success(
                GeminiHealthInfo(
                    isOnline = false,
                    apiConfigured = false,
                    apiAuthenticated = false,
                    modelId = modelId,
                    provider = providerLabel,
                    rateLimitPerMinute = DEFAULT_SPARK_RPM,
                    errorMessage = com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
            )
        }

        val appCheckStatus = AppCheckProviderInstaller.verifyToken(context, forceRefresh = false)
        if (!appCheckStatus.isVerified) {
            runCatching { Log.w(TAG, appCheckStatus.diagnosticMessage ?: defaultAppCheckErrorMessage()) }
            return@withContext Result.failure(
                GeminiServiceException(
                    statusCode = 403,
                    message = com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
            )
        }

        try {
            val model = createModel(systemInstructionText = null)
            model.countTokens(listOf(content("user") { text("ping") }))

            Result.success(
                GeminiHealthInfo(
                    isOnline = true,
                    apiConfigured = true,
                    apiAuthenticated = true,
                    modelId = modelId,
                    provider = providerLabel,
                    rateLimitPerMinute = DEFAULT_SPARK_RPM,
                    errorMessage = null
                )
            )
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            val mapped = mapThrowableToServiceException(t, modelId)
            Result.failure(mapped)
        }
    }

    override fun streamChatResponse(request: AiChatRequest): Flow<String> = flow {
        val trimmedPrompt = request.userPrompt.trim()
        if (trimmedPrompt.isEmpty() && request.attachments.isEmpty()) return@flow

        val effectivePrompt = trimmedPrompt.ifEmpty {
            "Please analyze the attached file(s) clearly and helpfully."
        }

        val composedSystemInstruction = PromptCompositionEngine.buildSystemInstruction(
            subject = request.subject,
            projectInstructions = request.projectInstructions,
            attachments = request.attachments,
            educationalTool = request.educationalTool
        )

        val userTurnContent = buildMultimodalUserContent(
            userPrompt = effectivePrompt,
            attachments = request.attachments,
            projectRetrievedContext = request.projectRetrievedContext
        )

        var attempt = 0
        var emittedAny = false

        while (attempt <= MAX_TRANSIENT_RETRIES) {
            try {
                val model = createModel(systemInstructionText = composedSystemInstruction)
                val history = buildHistoryContents(request.priorMessages)
                val chat = model.startChat(history = history)

                chat.sendMessageStream(userTurnContent).collect { chunk ->
                    if (!currentCoroutineContext().isActive) return@collect
                    val delta = chunk.text
                    if (!delta.isNullOrEmpty()) {
                        emittedAny = true
                        emit(delta)
                    }
                }
                return@flow
            } catch (ce: CancellationException) {
                throw ce
            } catch (t: Throwable) {
                val mapped = mapThrowableToServiceException(t, modelId)
                val retryable = !emittedAny && attempt < MAX_TRANSIENT_RETRIES &&
                    (mapped.statusCode == 503 || mapped.statusCode == 504)
                if (retryable) {
                    attempt++
                    delay(1200L * attempt)
                    continue
                }
                throw mapped
            }
        }
    }.flowOn(Dispatchers.IO)

    private fun buildMultimodalUserContent(
        userPrompt: String,
        attachments: List<ChatAttachment>,
        projectRetrievedContext: String?
    ): Content = content(role = "user") {
        // 1. Attach multimodal media & structured document parts
        for (attachment in attachments) {
            val file = File(attachment.localPath)
            when (attachment.type) {
                AttachmentType.IMAGE -> {
                    val bitmap = decodeScaledBitmap(file, maxDimension = 1600)
                    if (bitmap != null) {
                        image(bitmap)
                    } else {
                        text("[Note: Image '${attachment.fileName}' could not be decoded on device.]")
                    }
                }

                AttachmentType.PDF -> {
                    if (file.exists() && file.length() <= MAX_NATIVE_INLINE_PDF_BYTES) {
                        // Gemini natively inspects PDF text, scanned pages, tables, math & geometry diagrams
                        inlineData(file.readBytes(), "application/pdf")
                        if (attachment.extractedText.isNotBlank()) {
                            text(
                                "[Uploaded PDF: ${attachment.fileName} (${attachment.pageCount} page(s)). " +
                                    "Auxiliary extracted text reference follows if helpful:]\n" +
                                    attachment.extractedText.take(12_000)
                            )
                        } else {
                            text(
                                "[Uploaded PDF: ${attachment.fileName} (${attachment.pageCount} page(s), scanned/visual document). " +
                                    "Examine all pages visually in order.]"
                            )
                        }
                    } else if (file.exists()) {
                        // Oversized PDF fallback: send structured page text + first rendered visual pages
                        val renderedPages = PdfIntelligenceEngine.renderPagesToBitmaps(
                            pdfFile = file,
                            pageIndices = 0..minOf(5, (attachment.pageCount - 1).coerceAtLeast(0)),
                            maxDimensionPx = 1280
                        )
                        renderedPages.forEach { (_, pageBitmap) -> image(pageBitmap) }
                        val textSnippet = attachment.extractedText.take(28_000)
                        text(
                            buildString {
                                appendLine("[Uploaded Large PDF: ${attachment.fileName} (${attachment.pageCount} pages)]")
                                if (renderedPages.isNotEmpty()) {
                                    appendLine("Attached visual renders for pages 1..${renderedPages.size}.")
                                }
                                if (textSnippet.isNotBlank()) {
                                    appendLine("Extracted document text:")
                                    appendLine(textSnippet)
                                } else {
                                    appendLine("Note: PDF exceeds 12 MB inline limit; analyze the attached rendered pages and inform the student if later pages need a smaller split PDF.")
                                }
                            }
                        )
                    }
                }

                AttachmentType.DOCX -> {
                    val extracted = attachment.extractedText.ifBlank {
                        if (file.exists()) {
                            runCatching { DocxParser.parse(file.readBytes()).extractedMarkdown }.getOrDefault("")
                        } else {
                            ""
                        }
                    }
                    text(
                        "[Uploaded Microsoft Word Document: ${attachment.fileName} (~${attachment.pageCount} page(s))]\n" +
                            extracted.take(32_000).ifBlank { "[Document contained no readable text.]" }
                    )
                    // Also attach embedded diagrams/images found in the DOCX for visual inspection
                    if (file.exists() && attachment.isScannedOrVisual) {
                        runCatching {
                            val parsed = DocxParser.parse(file.readBytes())
                            parsed.embeddedImages.take(3).forEach { emb ->
                                val bmp = BitmapFactory.decodeByteArray(emb.bytes, 0, emb.bytes.size)
                                if (bmp != null) image(bmp)
                            }
                        }
                    }
                }
            }
        }

        // 2. Include relevant retrieved project reference sections (never blindly dumping full huge files)
        val trimmedContext = projectRetrievedContext?.trim().orEmpty()
        if (trimmedContext.isNotEmpty()) {
            text(trimmedContext)
        }

        // 3. Final student prompt
        text(userPrompt)
    }

    private fun decodeScaledBitmap(file: File, maxDimension: Int): android.graphics.Bitmap? {
        if (!file.exists()) return null
        return runCatching {
            val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, boundsOpts)
            if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) return null

            var sampleSize = 1
            while (boundsOpts.outWidth / sampleSize > maxDimension || boundsOpts.outHeight / sampleSize > maxDimension) {
                sampleSize *= 2
            }
            val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            BitmapFactory.decodeFile(file.absolutePath, opts)
        }.onFailure { err ->
            runCatching { Log.w(TAG, "Failed to decode attached image '${file.name}': ${err.message}") }
        }.getOrNull()
    }

    override fun cancelActiveRequest() {
        // Streaming Flow collection is cooperatively cancelled via Coroutine Job cancellation in ViewModel.
    }

    companion object {
        private const val TAG = "ChatoffFirebaseAI"
        const val MAX_CONTEXT_MESSAGES = 24
        const val DEFAULT_SPARK_RPM = 15
        private const val MAX_NATIVE_INLINE_PDF_BYTES = 12L * 1024L * 1024L
        private const val MAX_TRANSIENT_RETRIES = 1
        const val MISSING_FIREBASE_CONFIG_MESSAGE =
            "Firebase is not configured in this APK yet. Add google-services.json from your CHATOFF AI Firebase project and enable Firebase AI Logic (Gemini Developer API)."

        internal fun defaultAppCheckErrorMessage(isDebugBuild: Boolean = BuildConfig.DEBUG): String {
            return if (isDebugBuild) {
                "Firebase App Check rejected this debug build request. " +
                    "Copy the debug secret from Logcat (filter: DebugAppCheckProvider) and register it in " +
                    "Firebase Console → App Check → Apps → ${BuildConfig.APPLICATION_ID} → Manage debug tokens."
            } else {
                "Firebase App Check rejected this request. Verify Play Integrity registration and SHA-256 certificate fingerprints in Firebase Console."
            }
        }

        internal fun buildHistoryContents(
            priorMessages: List<ChatMessage>,
            maxMessages: Int = MAX_CONTEXT_MESSAGES
        ): List<Content> {
            return priorMessages
                .filter { it.status == MessageStatus.COMPLETE && it.content.isNotBlank() }
                .takeLast(maxMessages)
                .map { msg ->
                    val role = if (msg.role == MessageRole.USER) "user" else "model"
                    val attachmentNote = if (msg.attachments.isNotEmpty()) {
                        val names = msg.attachments.joinToString(", ") { "${it.fileName} (${it.type.displayLabel})" }
                        "\n[Previously attached files: $names]"
                    } else {
                        ""
                    }
                    content(role = role) {
                        text(msg.content + attachmentNote)
                    }
                }
        }

        internal fun mapThrowableToServiceException(
            throwable: Throwable,
            modelId: String = BuildConfig.GEMINI_MODEL_NAME
        ): GeminiServiceException {
            if (throwable is GeminiServiceException) return throwable

            val rawMessage = throwable.message.orEmpty()
            val lower = rawMessage.lowercase()
            val safeDiag = com.chatoff.ai.brand.ChatoffErrorMapper.sanitizeDeveloperDetail(rawMessage)
            runCatching {
                Log.w(TAG, "Firebase AI Logic error (${throwable.javaClass.simpleName}, model=$modelId): $safeDiag")
            }

            return when (throwable) {
                is QuotaExceededException -> GeminiServiceException(
                    429,
                    com.chatoff.ai.brand.ChatoffErrorMapper.QUOTA_REACHED
                )
                is ServiceDisabledException, is APINotConfiguredException -> GeminiServiceException(
                    403,
                    com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
                is InvalidAPIKeyException -> GeminiServiceException(
                    403,
                    com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                )
                is RequestTimeoutException, is SocketTimeoutException -> GeminiServiceException(
                    504,
                    com.chatoff.ai.brand.ChatoffErrorMapper.TIMEOUT
                )
                is PromptBlockedException, is ContentBlockedException -> GeminiServiceException(
                    400,
                    com.chatoff.ai.brand.ChatoffErrorMapper.SAFETY_BLOCKED
                )
                is UnsupportedUserLocationException -> GeminiServiceException(
                    403,
                    com.chatoff.ai.brand.ChatoffErrorMapper.REGION_UNAVAILABLE
                )
                is UnknownHostException -> GeminiServiceException(
                    0,
                    com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE
                )
                is IOException -> GeminiServiceException(
                    0,
                    com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE
                )
                is ServerException, is FirebaseAIException -> {
                    mapFirebaseAiMessage(rawMessage, lower, modelId)
                }
                else -> {
                    val mapped = com.chatoff.ai.brand.ChatoffErrorMapper.mapStatusAndMessage(
                        statusCode = 500,
                        rawMessage = rawMessage
                    )
                    GeminiServiceException(mapped.statusCode, mapped.userMessage)
                }
            }
        }

        internal fun mapFirebaseAiMessage(
            rawMessage: String,
            lower: String = rawMessage.lowercase(),
            modelId: String = BuildConfig.GEMINI_MODEL_NAME
        ): GeminiServiceException {
            val safeDiag = com.chatoff.ai.brand.ChatoffErrorMapper.sanitizeDeveloperDetail(rawMessage)
            runCatching {
                Log.w(TAG, "Firebase AI message mapping (model=$modelId): $safeDiag")
            }
            return when {
                lower.contains("app check") || lower.contains("appcheck") || lower.contains("attestation") ->
                    GeminiServiceException(
                        403,
                        com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                    )
                lower.contains("not found") || lower.contains("is not supported") || lower.contains("404") ->
                    GeminiServiceException(
                        404,
                        com.chatoff.ai.brand.ChatoffErrorMapper.SERVICE_UNAVAILABLE
                    )
                lower.contains("quota") || lower.contains("resource_exhausted") || lower.contains("429") ->
                    GeminiServiceException(
                        429,
                        com.chatoff.ai.brand.ChatoffErrorMapper.QUOTA_REACHED
                    )
                lower.contains("permission_denied") || lower.contains("403") ->
                    GeminiServiceException(
                        403,
                        com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG
                    )
                lower.contains("overloaded") || lower.contains("busy") ->
                    GeminiServiceException(
                        503,
                        com.chatoff.ai.brand.ChatoffErrorMapper.SERVICE_BUSY
                    )
                else ->
                    GeminiServiceException(
                        503,
                        com.chatoff.ai.brand.ChatoffErrorMapper.SERVICE_UNAVAILABLE
                    )
            }
        }
    }
}
