package com.chatoff.ai.ai

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import com.chatoff.ai.BuildConfig
import com.chatoff.ai.domain.model.ChatMessage
import com.chatoff.ai.domain.model.MessageRole
import com.chatoff.ai.domain.model.MessageStatus
import com.chatoff.ai.domain.model.Subject
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.AudioTranscriptionConfig
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.InlineData
import com.google.firebase.ai.type.InlineDataPart
import com.google.firebase.ai.type.LiveServerContent
import com.google.firebase.ai.type.LiveServerGoAway
import com.google.firebase.ai.type.LiveSession
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.ResponseModality
import com.google.firebase.ai.type.SpeechConfig
import com.google.firebase.ai.type.Voice
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.liveGenerationConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.sqrt

enum class LiveVoicePhase {
    IDLE,
    CONNECTING,
    LISTENING,
    THINKING,
    SPEAKING,
    MUTED,
    ERROR
}

data class LiveVoiceUiState(
    val isSheetVisible: Boolean = false,
    val phase: LiveVoicePhase = LiveVoicePhase.IDLE,
    val isMuted: Boolean = false,
    val subject: Subject = Subject.START_NEW_CHAT,
    val conversationId: String? = null,
    val liveUserTranscript: String = "",
    val liveAssistantTranscript: String = "",
    val audioLevel: Float = 0f,
    val activeModelId: String = BuildConfig.GEMINI_LIVE_MODEL_NAME,
    val errorMessage: String? = null
) {
    val isActiveSession: Boolean
        get() = phase != LiveVoicePhase.IDLE && phase != LiveVoicePhase.ERROR
}

/**
 * Genuine bidirectional Real-Time Voice engine powered by Firebase AI Logic Gemini Live API
 * (`LiveGenerativeModel` / `LiveSession`).
 *
 * Streams live 16 kHz 16-bit mono PCM microphone audio directly to Gemini and plays back
 * streamed 24 kHz 16-bit mono PCM native AI voice audio in real time with:
 * - Hardware Acoustic Echo Cancellation (AEC) and Noise Suppression when supported by device.
 * - Full-duplex barge-in interruption (automatic server interruption + manual Interrupt control).
 * - Preserved subject teacher system prompt and project workspace instructions.
 * - Live input/output transcription persisted back to Room conversation history.
 * - Clean lifecycle and audio hardware release.
 */
@OptIn(PublicPreviewAPI::class)
class LiveVoiceSessionManager(
    private val context: Context,
    private val primaryLiveModelId: String = BuildConfig.GEMINI_LIVE_MODEL_NAME
) {
    private val appContext = context.applicationContext ?: context
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _state = MutableStateFlow(LiveVoiceUiState(activeModelId = primaryLiveModelId))
    val state: StateFlow<LiveVoiceUiState> = _state.asStateFlow()

    private data class AudioPlaybackItem(
        val pcmBytes: ByteArray = ByteArray(0),
        val sampleRateHz: Int = OUTPUT_SAMPLE_RATE_HZ,
        val isTurnEndMarker: Boolean = false
    )

    private val isMutedFlag = AtomicBoolean(false)
    private val isStopping = AtomicBoolean(false)
    private val suppressCurrentTurnAudio = AtomicBoolean(false)
    private val sessionGeneration = AtomicLong(0L)

    private var sessionJob: Job? = null
    private var captureJob: Job? = null
    private var playbackJob: Job? = null

    @Volatile
    private var activeLiveSession: LiveSession? = null

    @Volatile
    private var audioRecord: AudioRecord? = null

    @Volatile
    private var echoCanceler: AcousticEchoCanceler? = null

    @Volatile
    private var noiseSuppressor: NoiseSuppressor? = null

    @Volatile
    private var audioTrack: AudioTrack? = null

    private val audioHardwareLock = Any()
    private val captureLoopActive = AtomicBoolean(false)
    private val playbackLoopActive = AtomicBoolean(false)

    private var audioFocusRequest: AudioFocusRequest? = null
    private var previousAudioMode: Int = AudioManager.MODE_NORMAL
    private var previousSpeakerphoneOn: Boolean = false
    private var audioRoutingConfigured: Boolean = false

    @Volatile
    private var playbackChannel: Channel<AudioPlaybackItem>? = null

    private val userTranscriptBuffer = StringBuilder()
    private val assistantTranscriptBuffer = StringBuilder()

    fun startSession(
        conversationId: String,
        subject: Subject,
        projectInstructions: String?,
        recentMessages: List<ChatMessage>,
        onTurnFinalized: (role: MessageRole, text: String) -> Unit
    ) {
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            _state.value = LiveVoiceUiState(
                isSheetVisible = true,
                phase = LiveVoicePhase.ERROR,
                subject = subject,
                conversationId = conversationId,
                activeModelId = primaryLiveModelId,
                errorMessage = "Microphone permission is required for Real-Time Voice conversations."
            )
            return
        }

        // Stop any previous session cleanly before launching a new one
        val myGeneration = sessionGeneration.incrementAndGet()
        isStopping.set(true)
        suppressCurrentTurnAudio.set(false)
        sessionJob?.cancel()
        sessionJob = null
        cleanupResourcesSynchronously()
        isStopping.set(false)
        isMutedFlag.set(false)
        userTranscriptBuffer.setLength(0)
        assistantTranscriptBuffer.setLength(0)

        _state.value = LiveVoiceUiState(
            isSheetVisible = true,
            phase = LiveVoicePhase.CONNECTING,
            isMuted = false,
            subject = subject,
            conversationId = conversationId,
            liveUserTranscript = "",
            liveAssistantTranscript = "",
            audioLevel = 0f,
            activeModelId = primaryLiveModelId,
            errorMessage = null
        )

        sessionJob = scope.launch {
            try {
                val app = FirebaseApp.getApps(appContext).firstOrNull()
                    ?: runCatching { FirebaseApp.initializeApp(appContext) }.getOrNull()
                if (app == null) {
                    runCatching { Log.w(TAG, FirebaseAiLogicClient.MISSING_FIREBASE_CONFIG_MESSAGE) }
                    if (sessionGeneration.get() == myGeneration) {
                        failSession(com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG)
                    }
                    return@launch
                }

                // Ensure build-type-specific App Check provider is installed and verified before connecting
                AppCheckProviderInstaller.install(appContext)
                val appCheckStatus = AppCheckProviderInstaller.verifyToken(appContext, forceRefresh = false)
                if (!appCheckStatus.isVerified) {
                    runCatching {
                        Log.w(TAG, appCheckStatus.diagnosticMessage ?: FirebaseAiLogicClient.defaultAppCheckErrorMessage())
                    }
                    if (sessionGeneration.get() == myGeneration) {
                        failSession(com.chatoff.ai.brand.ChatoffErrorMapper.AUTH_OR_CONFIG)
                    }
                    return@launch
                }

                val systemPrompt = buildVoiceSystemInstruction(
                    subject = subject,
                    projectInstructions = projectInstructions,
                    recentMessages = recentMessages
                )

                val (liveSession, connectedModel) = connectLiveSessionWithFallback(
                    app = app,
                    systemInstructionText = systemPrompt
                )
                if (!isActive || sessionGeneration.get() != myGeneration || isStopping.get()) {
                    runCatching { liveSession.close() }
                    return@launch
                }
                activeLiveSession = liveSession

                configureVoiceAudioRouting()
                val channel = Channel<AudioPlaybackItem>(capacity = Channel.UNLIMITED)
                playbackChannel = channel

                _state.update {
                    it.copy(
                        phase = if (isMutedFlag.get()) LiveVoicePhase.MUTED else LiveVoicePhase.LISTENING,
                        activeModelId = connectedModel,
                        errorMessage = null
                    )
                }

                playbackJob = launch(Dispatchers.IO) {
                    runPlaybackLoop(channel, myGeneration)
                }

                captureJob = launch(Dispatchers.IO) {
                    runMicrophoneCaptureLoop(liveSession)
                }

                liveSession.receive().collect { serverMessage ->
                    if (!isActive || isStopping.get() || sessionGeneration.get() != myGeneration) return@collect
                    handleServerMessage(serverMessage, onTurnFinalized)
                }

                // Stream ended cleanly on server side
                flushPendingTranscripts(onTurnFinalized)
                if (!isStopping.get() && sessionGeneration.get() == myGeneration) {
                    _state.update {
                        it.copy(
                            phase = LiveVoicePhase.IDLE,
                            isSheetVisible = false,
                            audioLevel = 0f
                        )
                    }
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (t: Throwable) {
                val mapped = FirebaseAiLogicClient.mapThrowableToServiceException(t, primaryLiveModelId)
                runCatching { Log.w(TAG, "Real-time voice session error: ${mapped.message}", t) }
                if (!isStopping.get() && sessionGeneration.get() == myGeneration) {
                    failSession(mapped.message)
                }
            } finally {
                if (sessionGeneration.get() == myGeneration) {
                    cleanupResourcesSynchronously()
                }
            }
        }
    }

    fun toggleMute() {
        val currentPhase = _state.value.phase
        if (currentPhase == LiveVoicePhase.IDLE || currentPhase == LiveVoicePhase.CONNECTING || currentPhase == LiveVoicePhase.ERROR) {
            return
        }
        val nextMuted = !isMutedFlag.get()
        isMutedFlag.set(nextMuted)
        _state.update { st ->
            st.copy(
                isMuted = nextMuted,
                audioLevel = if (nextMuted) 0f else st.audioLevel,
                phase = when {
                    nextMuted && st.phase == LiveVoicePhase.LISTENING -> LiveVoicePhase.MUTED
                    !nextMuted && st.phase == LiveVoicePhase.MUTED -> LiveVoicePhase.LISTENING
                    else -> st.phase
                }
            )
        }
    }

    /**
     * Immediately interrupts local AI voice playback and suppresses any remaining in-flight audio
     * chunks from the interrupted AI turn so the student can speak right away without sending
     * invalid manual activity signals while automatic VAD is active.
     */
    fun interruptAiSpeech() {
        suppressCurrentTurnAudio.set(true)
        clearPlaybackQueueAndFlushTrack()
        _state.update { st ->
            st.copy(
                phase = if (isMutedFlag.get()) LiveVoicePhase.MUTED else LiveVoicePhase.LISTENING,
                audioLevel = 0f
            )
        }
    }

    fun showOfflineError(conversationId: String, subject: Subject) {
        stopSession()
        _state.value = LiveVoiceUiState(
            isSheetVisible = true,
            phase = LiveVoicePhase.ERROR,
            subject = subject,
            conversationId = conversationId,
            activeModelId = primaryLiveModelId,
            errorMessage = com.chatoff.ai.brand.ChatoffErrorMapper.NETWORK_UNAVAILABLE
        )
    }

    fun stopSession() {
        sessionGeneration.incrementAndGet()
        isStopping.set(true)
        isMutedFlag.set(false)
        suppressCurrentTurnAudio.set(false)
        val jobToCancel = sessionJob
        sessionJob = null
        jobToCancel?.cancel()
        cleanupResourcesSynchronously()
        _state.update {
            it.copy(
                isSheetVisible = false,
                phase = LiveVoicePhase.IDLE,
                isMuted = false,
                audioLevel = 0f,
                errorMessage = null
            )
        }
    }

    fun dismissErrorSheet() {
        stopSession()
    }

    private suspend fun connectLiveSessionWithFallback(
        app: FirebaseApp,
        systemInstructionText: String
    ): Pair<LiveSession, String> {
        val candidates = buildList {
            add(primaryLiveModelId)
            if (primaryLiveModelId != FALLBACK_LIVE_MODEL_ID) {
                add(FALLBACK_LIVE_MODEL_ID)
            }
        }

        var lastError: Throwable? = null
        for ((idx, modelName) in candidates.withIndex()) {
            try {
                val aiService = Firebase.ai(app = app, backend = GenerativeBackend.googleAI())
                val config = liveGenerationConfig {
                    responseModality = ResponseModality.AUDIO
                    speechConfig = SpeechConfig(voice = Voice(DEFAULT_VOICE_NAME))
                    inputAudioTranscription = AudioTranscriptionConfig()
                    outputAudioTranscription = AudioTranscriptionConfig()
                }
                val liveModel = aiService.liveModel(
                    modelName = modelName,
                    generationConfig = config,
                    systemInstruction = content { text(systemInstructionText) }
                )
                val session = liveModel.connect()
                return session to modelName
            } catch (ce: CancellationException) {
                throw ce
            } catch (t: Throwable) {
                lastError = t
                val msg = t.message.orEmpty().lowercase()
                val isModelUnavailable = msg.contains("404") ||
                    msg.contains("not found") ||
                    msg.contains("not supported") ||
                    msg.contains("unsupported")
                if (!isModelUnavailable || idx == candidates.lastIndex) {
                    throw t
                }
                runCatching {
                    Log.i(TAG, "Primary live model '$modelName' unavailable; falling back to '$FALLBACK_LIVE_MODEL_ID'.")
                }
            }
        }
        throw lastError ?: IllegalStateException(com.chatoff.ai.brand.ChatoffErrorMapper.SERVICE_UNAVAILABLE)
    }

    private suspend fun handleServerMessage(
        message: Any,
        onTurnFinalized: (MessageRole, String) -> Unit
    ) {
        when (message) {
            is LiveServerContent -> {
                // 1. Live user input transcription (new user speech lifts any prior manual interrupt mute)
                val inputChunk = message.inputTranscription?.text
                if (!inputChunk.isNullOrEmpty()) {
                    suppressCurrentTurnAudio.set(false)
                    userTranscriptBuffer.append(inputChunk)
                    _state.update { st ->
                        st.copy(
                            liveUserTranscript = userTranscriptBuffer.toString().trim(),
                            phase = if (st.phase == LiveVoicePhase.SPEAKING) {
                                st.phase
                            } else {
                                LiveVoicePhase.THINKING
                            }
                        )
                    }
                }

                // 2. Barge-in interruption signaled by server
                if (message.interrupted) {
                    suppressCurrentTurnAudio.set(false)
                    clearPlaybackQueueAndFlushTrack()
                    flushPendingTranscripts(onTurnFinalized)
                    _state.update { st ->
                        st.copy(
                            phase = if (isMutedFlag.get()) LiveVoicePhase.MUTED else LiveVoicePhase.LISTENING,
                            audioLevel = 0f
                        )
                    }
                    return
                }

                // 3. Streamed AI voice audio chunks (discard remaining chunks of a manually interrupted turn)
                val parts = message.content?.parts.orEmpty()
                for (part in parts) {
                    if (part is InlineDataPart && part.mimeType.startsWith("audio/", ignoreCase = true)) {
                        val bytes = part.inlineData
                        if (bytes.isNotEmpty() && !suppressCurrentTurnAudio.get()) {
                            val parsedRate = parsePcmSampleRate(part.mimeType, OUTPUT_SAMPLE_RATE_HZ)
                            _state.update { st ->
                                st.copy(
                                    phase = LiveVoicePhase.SPEAKING,
                                    audioLevel = computeNormalizedPcmLevel(bytes)
                                )
                            }
                            playbackChannel?.trySend(
                                AudioPlaybackItem(pcmBytes = bytes, sampleRateHz = parsedRate)
                            )
                        }
                    }
                }

                // 4. Live AI output transcription
                val outputChunk = message.outputTranscription?.text
                if (!outputChunk.isNullOrEmpty()) {
                    assistantTranscriptBuffer.append(outputChunk)
                    _state.update { st ->
                        st.copy(liveAssistantTranscript = assistantTranscriptBuffer.toString().trim())
                    }
                }

                // 5. Turn complete -> persist transcripts and enqueue drain marker so UI switches to
                //    LISTENING right after the final buffered audio chunk finishes writing to AudioTrack.
                if (message.turnComplete) {
                    val wasSuppressed = suppressCurrentTurnAudio.getAndSet(false)
                    flushPendingTranscripts(onTurnFinalized)
                    if (wasSuppressed || _state.value.phase != LiveVoicePhase.SPEAKING) {
                        _state.update { st ->
                            st.copy(
                                phase = if (isMutedFlag.get()) LiveVoicePhase.MUTED else LiveVoicePhase.LISTENING,
                                audioLevel = 0f
                            )
                        }
                    } else {
                        playbackChannel?.trySend(AudioPlaybackItem(isTurnEndMarker = true))
                    }
                }
            }

            is LiveServerGoAway -> {
                flushPendingTranscripts(onTurnFinalized)
                failSession("Voice session ended by server. Tap Retry to reconnect.")
            }
        }
    }

    private fun flushPendingTranscripts(onTurnFinalized: (MessageRole, String) -> Unit) {
        val userText = userTranscriptBuffer.toString().trim()
        val assistantText = assistantTranscriptBuffer.toString().trim()
        userTranscriptBuffer.setLength(0)
        assistantTranscriptBuffer.setLength(0)

        if (userText.isNotEmpty()) {
            onTurnFinalized(MessageRole.USER, userText)
        }
        if (assistantText.isNotEmpty()) {
            onTurnFinalized(MessageRole.ASSISTANT, assistantText)
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun runMicrophoneCaptureLoop(liveSession: LiveSession) = withContext(Dispatchers.IO) {
        val minBuf = AudioRecord.getMinBufferSize(
            INPUT_SAMPLE_RATE_HZ,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(INPUT_CHUNK_BYTES * 2)

        val record = AudioRecord(
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            INPUT_SAMPLE_RATE_HZ,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf * 2
        )

        if (record.state != AudioRecord.STATE_INITIALIZED) {
            record.release()
            throw IllegalStateException("Unable to initialize Android microphone for Real-Time Voice.")
        }

        captureLoopActive.set(true)
        synchronized(audioHardwareLock) {
            audioRecord = record
            val sessionId = record.audioSessionId
            if (AcousticEchoCanceler.isAvailable()) {
                echoCanceler = runCatching {
                    AcousticEchoCanceler.create(sessionId)?.apply { enabled = true }
                }.getOrNull()
            }
            if (NoiseSuppressor.isAvailable()) {
                noiseSuppressor = runCatching {
                    NoiseSuppressor.create(sessionId)?.apply { enabled = true }
                }.getOrNull()
            }
        }

        val readBuffer = ByteArray(INPUT_CHUNK_BYTES)
        record.startRecording()

        try {
            while (isActive && !isStopping.get() && !liveSession.isClosed()) {
                val readCount = record.read(readBuffer, 0, readBuffer.size)
                if (readCount <= 0) continue

                if (isMutedFlag.get()) {
                    continue
                }

                val chunk = readBuffer.copyOf(readCount)
                val level = computeNormalizedPcmLevel(chunk)

                if (_state.value.phase == LiveVoicePhase.LISTENING) {
                    _state.update { it.copy(audioLevel = level) }
                }

                liveSession.sendAudioRealtime(
                    InlineData(data = chunk, mimeType = INPUT_AUDIO_MIME_TYPE)
                )
            }
        } finally {
            captureLoopActive.set(false)
            releaseAudioRecordSafely(record)
        }
    }

    private suspend fun runPlaybackLoop(
        channel: Channel<AudioPlaybackItem>,
        ownerGeneration: Long
    ) = withContext(Dispatchers.IO) {
        playbackLoopActive.set(true)
        var activeSampleRate = OUTPUT_SAMPLE_RATE_HZ
        ensureAudioTrack(activeSampleRate)
        try {
            for (item in channel) {
                if (!isActive || isStopping.get() || sessionGeneration.get() != ownerGeneration) break
                if (item.isTurnEndMarker) {
                    _state.update { st ->
                        if (st.phase == LiveVoicePhase.SPEAKING) {
                            st.copy(
                                phase = if (isMutedFlag.get()) LiveVoicePhase.MUTED else LiveVoicePhase.LISTENING,
                                audioLevel = 0f
                            )
                        } else {
                            st
                        }
                    }
                    continue
                }
                if (item.pcmBytes.isEmpty()) continue
                if (item.sampleRateHz != activeSampleRate) {
                    activeSampleRate = item.sampleRateHz
                    resetAudioTrackForRate(activeSampleRate)
                }
                val track = ensureAudioTrack(activeSampleRate) ?: continue
                if (track.playState != AudioTrack.PLAYSTATE_PLAYING) {
                    runCatching { track.play() }
                }
                track.write(item.pcmBytes, 0, item.pcmBytes.size, AudioTrack.WRITE_BLOCKING)
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            runCatching { Log.w(TAG, "AudioTrack playback interrupted: ${t.message}") }
        } finally {
            playbackLoopActive.set(false)
            releaseAudioTrackOnly()
        }
    }

    private fun ensureAudioTrack(sampleRateHz: Int): AudioTrack? = synchronized(audioHardwareLock) {
        val existing = audioTrack
        if (existing != null && existing.state == AudioTrack.STATE_INITIALIZED && existing.sampleRate == sampleRateHz) {
            return existing
        }
        return createAndStoreAudioTrackLocked(sampleRateHz)
    }

    private fun resetAudioTrackForRate(sampleRateHz: Int) = synchronized(audioHardwareLock) {
        releaseAudioTrackLocked()
        createAndStoreAudioTrackLocked(sampleRateHz)
    }

    private fun createAndStoreAudioTrackLocked(sampleRateHz: Int): AudioTrack? {
        val minBuf = AudioTrack.getMinBufferSize(
            sampleRateHz,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(4800)

        val attributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()

        val format = AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(sampleRateHz)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build()

        val track = AudioTrack.Builder()
            .setAudioAttributes(attributes)
            .setAudioFormat(format)
            .setBufferSizeInBytes(minBuf * 2)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()

        if (track.state != AudioTrack.STATE_INITIALIZED) {
            track.release()
            return null
        }
        track.play()
        audioTrack = track
        return track
    }

    private fun clearPlaybackQueueAndFlushTrack() {
        val channel = playbackChannel
        if (channel != null) {
            while (channel.tryReceive().isSuccess) {
                // drain queued audio chunks immediately for low-latency barge-in
            }
        }
        synchronized(audioHardwareLock) {
            audioTrack?.let { track ->
                runCatching {
                    if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
                        track.pause()
                    }
                    track.flush()
                    track.play()
                }
            }
        }
    }

    private fun configureVoiceAudioRouting() {
        val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        runCatching {
            previousAudioMode = audioManager.mode
            @Suppress("DEPRECATION")
            previousSpeakerphoneOn = audioManager.isSpeakerphoneOn

            val focusAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()

            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(focusAttrs)
                .setWillPauseWhenDucked(false)
                .build()
            audioFocusRequest = request
            audioManager.requestAudioFocus(request)

            audioManager.mode = AudioManager.MODE_IN_COMMUNICATION

            // Route to loudspeaker by default unless a wired or Bluetooth headset is connected
            val hasExternalHeadset = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { dev ->
                dev.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                    dev.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                    dev.type == AudioDeviceInfo.TYPE_USB_HEADSET ||
                    dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                    dev.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && dev.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
            }
            if (!hasExternalHeadset) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val speaker = audioManager.availableCommunicationDevices
                        .firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                    if (speaker != null) {
                        audioManager.setCommunicationDevice(speaker)
                    }
                } else {
                    @Suppress("DEPRECATION")
                    audioManager.isSpeakerphoneOn = true
                }
            }
            audioRoutingConfigured = true
        }
    }

    private fun restoreVoiceAudioRouting() {
        if (!audioRoutingConfigured) return
        audioRoutingConfigured = false
        val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                audioManager.clearCommunicationDevice()
            } else {
                @Suppress("DEPRECATION")
                audioManager.isSpeakerphoneOn = previousSpeakerphoneOn
            }
            audioManager.mode = previousAudioMode
            audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            audioFocusRequest = null
        }
    }

    private fun failSession(message: String) {
        _state.update {
            it.copy(
                isSheetVisible = true,
                phase = LiveVoicePhase.ERROR,
                audioLevel = 0f,
                errorMessage = message
            )
        }
    }

    private fun releaseAudioTrackOnly() = synchronized(audioHardwareLock) {
        releaseAudioTrackLocked()
    }

    private fun releaseAudioTrackLocked() {
        audioTrack?.let { track ->
            runCatching {
                if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
                    track.pause()
                    track.flush()
                }
                track.stop()
            }
            runCatching { track.release() }
        }
        audioTrack = null
    }

    private fun releaseAudioRecordSafely(targetRecord: AudioRecord? = null) = synchronized(audioHardwareLock) {
        val current = audioRecord
        val recToRelease = targetRecord ?: current
        if (targetRecord == null || current === targetRecord) {
            echoCanceler?.let { runCatching { it.release() } }
            echoCanceler = null
            noiseSuppressor?.let { runCatching { it.release() } }
            noiseSuppressor = null
            audioRecord = null
        }
        recToRelease?.let { rec ->
            runCatching {
                if (rec.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                    rec.stop()
                }
            }
            runCatching { rec.release() }
        }
    }

    private fun cleanupResourcesSynchronously() {
        // 1. Signal blocking native read()/write() calls to unblock safely before cancelling jobs
        synchronized(audioHardwareLock) {
            audioRecord?.let { rec ->
                runCatching {
                    if (rec.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                        rec.stop()
                    }
                }
            }
            audioTrack?.let { track ->
                runCatching {
                    if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
                        track.pause()
                        track.flush()
                    }
                    track.stop()
                }
            }
        }

        captureJob?.cancel()
        captureJob = null

        playbackJob?.cancel()
        playbackJob = null

        playbackChannel?.close()
        playbackChannel = null

        val session = activeLiveSession
        activeLiveSession = null
        if (session != null) {
            runCatching { session.stopReceiving() }
            scope.launch {
                runCatching { session.close() }
            }
        }

        // 2. If I/O loops were not active, release hardware directly; otherwise their finally blocks release safely.
        if (!captureLoopActive.get()) {
            releaseAudioRecordSafely()
        }
        if (!playbackLoopActive.get()) {
            releaseAudioTrackOnly()
        }
        restoreVoiceAudioRouting()
    }

    companion object {
        private const val TAG = "ChatoffLiveVoice"
        const val INPUT_SAMPLE_RATE_HZ = 16_000
        const val OUTPUT_SAMPLE_RATE_HZ = 24_000
        const val INPUT_AUDIO_MIME_TYPE = "audio/pcm;rate=16000"
        private const val INPUT_CHUNK_BYTES = 3_200 // 100 ms of 16 kHz 16-bit mono PCM
        const val DEFAULT_VOICE_NAME = "Zephyr"
        const val FALLBACK_LIVE_MODEL_ID = "gemini-3.1-flash-live-preview"

        internal fun buildVoiceSystemInstruction(
            subject: Subject,
            projectInstructions: String? = null,
            recentMessages: List<ChatMessage> = emptyList()
        ): String {
            val baseInstruction = PromptCompositionEngine.buildSystemInstruction(
                subject = subject,
                projectInstructions = projectInstructions,
                attachments = emptyList(),
                educationalTool = null,
                includeVisualGuidance = false
            )

            val sb = StringBuilder(baseInstruction)
            sb.appendLine()
            sb.appendLine()
            sb.appendLine("REAL-TIME VOICE CONVERSATION PROTOCOL:")
            sb.appendLine("- You are speaking directly with the student in a live, bidirectional voice conversation.")
            sb.appendLine("- Respond naturally in spoken language with clear, concise explanations suitable for listening.")
            sb.appendLine("- Avoid reading out raw markdown symbols like asterisks, hashtags, or pipe tables.")
            sb.appendLine("- Keep your teaching personality and subject expertise strictly faithful to your role above.")
            sb.appendLine("- If the student interrupts you mid-sentence, immediately stop your previous point and address their new question.")

            val recentContext = recentMessages
                .filter { it.status == MessageStatus.COMPLETE && it.content.isNotBlank() }
                .takeLast(6)
            if (recentContext.isNotEmpty()) {
                sb.appendLine()
                sb.appendLine("RECENT CHAT CONTEXT IN THIS CONVERSATION:")
                recentContext.forEach { msg ->
                    val speaker = if (msg.role == MessageRole.USER) "Student" else "Teacher"
                    sb.appendLine("$speaker: ${msg.content.trim().take(320)}")
                }
            }

            return sb.toString().trim()
        }

        internal fun parsePcmSampleRate(mimeType: String, fallbackHz: Int = OUTPUT_SAMPLE_RATE_HZ): Int {
            val match = Regex("rate=(\\d+)", RegexOption.IGNORE_CASE).find(mimeType)
            val parsed = match?.groupValues?.getOrNull(1)?.toIntOrNull()
            return if (parsed != null && parsed in 8_000..48_000) parsed else fallbackHz
        }

        internal fun computeNormalizedPcmLevel(pcm16LeBytes: ByteArray): Float {
            if (pcm16LeBytes.size < 2) return 0f
            var sumSquares = 0.0
            val sampleCount = pcm16LeBytes.size / 2
            var i = 0
            while (i + 1 < pcm16LeBytes.size) {
                val lo = pcm16LeBytes[i].toInt() and 0xFF
                val hi = pcm16LeBytes[i + 1].toInt()
                val sample = (hi shl 8) or lo
                val normalized = sample / 32768.0
                sumSquares += normalized * normalized
                i += 2
            }
            val rms = sqrt(sumSquares / sampleCount.coerceAtLeast(1))
            return (rms * 3.2).toFloat().coerceIn(0f, 1f)
        }
    }
}
