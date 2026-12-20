package com.chatoff.ai.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.ai.LiveVoicePhase
import com.chatoff.ai.ai.LiveVoiceUiState
import com.chatoff.ai.ui.screens.subjectIconRes

/**
 * Dedicated Real-Time Voice conversation modal powered by Firebase AI Logic Gemini Live API.
 * Displays live connection/listening/thinking/speaking/muted states, real-time transcripts,
 * and low-latency controls (Mute/Unmute, Interrupt, End Conversation).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveVoiceSheet(
    state: LiveVoiceUiState,
    onToggleMute: () -> Unit,
    onInterrupt: () -> Unit,
    onRetry: () -> Unit,
    onEndSession: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onEndSession,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        containerColor = MaterialTheme.colorScheme.surface,
        contentWindowInsets = { WindowInsets(0, 0, 0, 0) },
        dragHandle = {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp, bottom = 4.dp),
                contentAlignment = Alignment.Center
            ) {
                Box(
                    modifier = Modifier
                        .size(width = 40.dp, height = 4.dp)
                        .background(
                            color = MaterialTheme.colorScheme.outline,
                            shape = CircleShape
                        )
                )
            }
        }
    ) {
        val infiniteTransition = rememberInfiniteTransition(label = "voice_pulse")
        val idlePulse by infiniteTransition.animateFloat(
            initialValue = 0.96f,
            targetValue = 1.08f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1000, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse
            ),
            label = "orb_pulse"
        )
        val liveScale by animateFloatAsState(
            targetValue = when (state.phase) {
                LiveVoicePhase.LISTENING, LiveVoicePhase.SPEAKING -> 1f + (state.audioLevel * 0.28f)
                LiveVoicePhase.THINKING -> idlePulse
                else -> 1f
            },
            animationSpec = tween(durationMillis = 110),
            label = "audio_level_scale"
        )

        val haloColor = when (state.phase) {
            LiveVoicePhase.SPEAKING -> MaterialTheme.colorScheme.primary.copy(alpha = 0.22f)
            LiveVoicePhase.LISTENING, LiveVoicePhase.CONNECTING, LiveVoicePhase.IDLE ->
                MaterialTheme.colorScheme.primary.copy(alpha = 0.18f)
            LiveVoicePhase.THINKING -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.18f)
            LiveVoicePhase.MUTED -> MaterialTheme.colorScheme.outline.copy(alpha = 0.14f)
            LiveVoicePhase.ERROR -> MaterialTheme.colorScheme.error.copy(alpha = 0.15f)
        }
        val orbContainerColor = when (state.phase) {
            LiveVoicePhase.SPEAKING -> MaterialTheme.colorScheme.primary
            LiveVoicePhase.LISTENING, LiveVoicePhase.CONNECTING, LiveVoicePhase.IDLE ->
                MaterialTheme.colorScheme.primaryContainer
            LiveVoicePhase.THINKING -> MaterialTheme.colorScheme.tertiary.copy(alpha = 0.15f)
            LiveVoicePhase.MUTED -> MaterialTheme.colorScheme.surfaceVariant
            LiveVoicePhase.ERROR -> MaterialTheme.colorScheme.error.copy(alpha = 0.15f)
        }
        val orbBorder = when (state.phase) {
            LiveVoicePhase.SPEAKING -> null
            LiveVoicePhase.LISTENING, LiveVoicePhase.CONNECTING, LiveVoicePhase.IDLE ->
                BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.30f))
            LiveVoicePhase.THINKING ->
                BorderStroke(1.dp, MaterialTheme.colorScheme.tertiary.copy(alpha = 0.40f))
            LiveVoicePhase.MUTED ->
                BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            LiveVoicePhase.ERROR ->
                BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.35f))
        }
        val orbContentColor = when (state.phase) {
            LiveVoicePhase.SPEAKING -> MaterialTheme.colorScheme.onPrimary
            LiveVoicePhase.LISTENING, LiveVoicePhase.CONNECTING, LiveVoicePhase.IDLE ->
                MaterialTheme.colorScheme.primary
            LiveVoicePhase.THINKING -> MaterialTheme.colorScheme.tertiary
            LiveVoicePhase.MUTED -> MaterialTheme.colorScheme.onSurfaceVariant
            LiveVoicePhase.ERROR -> MaterialTheme.colorScheme.error
        }

        val statusTitle = when (state.phase) {
            LiveVoicePhase.CONNECTING -> "Connecting live voice..."
            LiveVoicePhase.LISTENING -> "Listening..."
            LiveVoicePhase.THINKING -> com.chatoff.ai.brand.ChatoffBranding.LOADING_THINKING
            LiveVoicePhase.SPEAKING -> "${state.subject.displayName} is speaking"
            LiveVoicePhase.MUTED -> "Microphone muted"
            LiveVoicePhase.ERROR -> "Voice connection unavailable"
            LiveVoicePhase.IDLE -> "Ready"
        }

        val statusHint = when (state.phase) {
            LiveVoicePhase.CONNECTING -> com.chatoff.ai.brand.ChatoffBranding.VOICE_CONNECTING_HINT
            LiveVoicePhase.LISTENING -> "Speak naturally — ask any question or follow up anytime."
            LiveVoicePhase.THINKING -> "Preparing a spoken answer..."
            LiveVoicePhase.SPEAKING -> "Speak anytime or tap Interrupt to cut in."
            LiveVoicePhase.MUTED -> "Tap Unmute when you are ready to talk."
            LiveVoicePhase.ERROR -> state.errorMessage ?: "CHATOFF AI could not start Real-Time Voice right now. Please try again."
            LiveVoicePhase.IDLE -> ""
        }

        val hasTranscript = state.liveUserTranscript.isNotBlank() || state.liveAssistantTranscript.isNotBlank()
        val isSpeaking = state.phase == LiveVoicePhase.SPEAKING

        Column(modifier = Modifier.fillMaxWidth()) {
            // Sheet Header matching Web Preview proportions
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 20.dp, end = 12.dp, top = 8.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .background(
                                color = MaterialTheme.colorScheme.primaryContainer,
                                shape = RoundedCornerShape(12.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            painter = painterResource(subjectIconRes(state.subject)),
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Real-Time Voice",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = state.subject.displayName,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                IconButton(
                    onClick = onEndSession,
                    modifier = Modifier.size(44.dp)
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Close,
                        contentDescription = "Close voice conversation",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }

            HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)

            // Center Presence Orb, Status & Live Transcript Card
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f, fill = false)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(
                    modifier = Modifier.size(160.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Box(
                        modifier = Modifier
                            .size(144.dp)
                            .scale(liveScale)
                            .background(
                                color = haloColor,
                                shape = CircleShape
                            )
                    )
                    Box(
                        modifier = Modifier
                            .size(120.dp)
                            .scale(if (isSpeaking) idlePulse else 1f)
                            .background(
                                color = haloColor,
                                shape = CircleShape
                            )
                    )
                    Surface(
                        modifier = Modifier.size(104.dp),
                        shape = CircleShape,
                        color = orbContainerColor,
                        border = orbBorder,
                        shadowElevation = if (isSpeaking) 6.dp else 0.dp
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            if (state.phase == LiveVoicePhase.CONNECTING) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(36.dp),
                                    color = orbContentColor,
                                    strokeWidth = 3.dp
                                )
                            } else {
                                Icon(
                                    painter = painterResource(
                                        if (state.phase == LiveVoicePhase.MUTED) R.drawable.ic_mic else R.drawable.ic_live_voice
                                    ),
                                    contentDescription = statusTitle,
                                    tint = orbContentColor,
                                    modifier = Modifier.size(38.dp)
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = statusTitle,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold
                    ),
                    color = if (state.phase == LiveVoicePhase.ERROR) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurface
                    },
                    textAlign = TextAlign.Center
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = statusHint,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (state.phase == LiveVoicePhase.ERROR) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = 8.dp)
                )

                Spacer(modifier = Modifier.height(18.dp))

                // Live Transcript Card (consistent proportions matching Web Preview)
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.background,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp, max = 180.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (!hasTranscript) {
                            Text(
                                text = if (state.phase == LiveVoicePhase.ERROR) {
                                    "Fix the connection or microphone issue above and tap Retry."
                                } else {
                                    "Live voice transcripts will appear here and save automatically to this chat."
                                },
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 4.dp)
                            )
                        } else {
                            if (state.liveUserTranscript.isNotBlank()) {
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = "YOU",
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            letterSpacing = 0.6.sp
                                        ),
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                    Text(
                                        text = state.liveUserTranscript,
                                        style = MaterialTheme.typography.bodyMedium.copy(
                                            fontSize = 14.sp,
                                            lineHeight = 20.sp,
                                            textDirection = TextDirection.Content
                                        ),
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                            if (state.liveAssistantTranscript.isNotBlank()) {
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = state.subject.displayName.uppercase(),
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            letterSpacing = 0.6.sp
                                        ),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Text(
                                        text = state.liveAssistantTranscript,
                                        style = MaterialTheme.typography.bodyMedium.copy(
                                            fontSize = 14.sp,
                                            lineHeight = 20.sp,
                                            textDirection = TextDirection.Content
                                        ),
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Bottom Action Controls Bar with safe navigation-bar & IME clearance
            HorizontalDivider(thickness = 1.dp, color = MaterialTheme.colorScheme.outline)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surface)
                    .navigationBarsPadding()
                    .imePadding()
                    .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 20.dp)
            ) {
                val buttonLabelStyle = MaterialTheme.typography.labelLarge.copy(
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold
                )
                val buttonShape = RoundedCornerShape(16.dp)

                if (state.phase == LiveVoicePhase.ERROR) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(
                            onClick = onEndSession,
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            shape = buttonShape,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = MaterialTheme.colorScheme.background,
                                contentColor = MaterialTheme.colorScheme.onSurface
                            )
                        ) {
                            Icon(
                                Icons.Outlined.Close,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Close",
                                style = buttonLabelStyle,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        Button(
                            onClick = onRetry,
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp),
                            shape = buttonShape,
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp)
                        ) {
                            Icon(
                                Icons.Outlined.Refresh,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Retry",
                                style = buttonLabelStyle,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                } else {
                    val horizontalPad = if (isSpeaking) 8.dp else 12.dp
                    val buttonPadding = PaddingValues(horizontal = horizontalPad, vertical = 0.dp)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(if (isSpeaking) 8.dp else 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedButton(
                            onClick = onToggleMute,
                            enabled = state.phase != LiveVoicePhase.CONNECTING,
                            modifier = Modifier
                                .weight(if (isSpeaking) 1.0f else 1f)
                                .height(48.dp),
                            shape = buttonShape,
                            contentPadding = buttonPadding,
                            border = BorderStroke(
                                1.dp,
                                if (state.isMuted) {
                                    MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)
                                } else {
                                    MaterialTheme.colorScheme.outline
                                }
                            ),
                            colors = ButtonDefaults.outlinedButtonColors(
                                containerColor = if (state.isMuted) {
                                    MaterialTheme.colorScheme.surfaceVariant
                                } else {
                                    MaterialTheme.colorScheme.background
                                },
                                contentColor = MaterialTheme.colorScheme.onSurface
                            )
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_mic),
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(5.dp))
                            Text(
                                text = if (state.isMuted) "Unmute" else "Mute",
                                style = buttonLabelStyle,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        }

                        if (isSpeaking) {
                            FilledTonalButton(
                                onClick = onInterrupt,
                                modifier = Modifier
                                    .weight(1.25f)
                                    .height(48.dp),
                                shape = buttonShape,
                                contentPadding = buttonPadding,
                                border = BorderStroke(
                                    1.dp,
                                    MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
                                ),
                                colors = ButtonDefaults.filledTonalButtonColors(
                                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                                    contentColor = MaterialTheme.colorScheme.primary
                                )
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_stop),
                                    contentDescription = null,
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(modifier = Modifier.width(5.dp))
                                Text(
                                    text = "Interrupt",
                                    style = buttonLabelStyle,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        Button(
                            onClick = onEndSession,
                            modifier = Modifier
                                .weight(if (isSpeaking) 0.85f else 1f)
                                .height(48.dp),
                            shape = buttonShape,
                            contentPadding = buttonPadding,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.error,
                                contentColor = MaterialTheme.colorScheme.onError
                            )
                        ) {
                            Icon(
                                Icons.Outlined.Close,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(5.dp))
                            Text(
                                text = "End",
                                style = buttonLabelStyle,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
            }
        }
    }
}
