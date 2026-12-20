package com.chatoff.ai.ai

/**
 * Sanitized runtime status for Firebase App Check initialization and attestation.
 * Never holds or exposes any raw App Check token or debug secret.
 */
data class AppCheckVerificationResult(
    val isInstalled: Boolean,
    val isVerified: Boolean,
    val providerLabel: String,
    val diagnosticMessage: String? = null
)
