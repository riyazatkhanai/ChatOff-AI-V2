package com.chatoff.ai.ai

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

/**
 * Release App Check installer using Google Play Integrity attestation.
 * Linked exclusively via `releaseImplementation(libs.firebase.appcheck.playintegrity)` so Play Integrity
 * is enforced in release builds and debug providers are never packaged in release APKs.
 */
object AppCheckProviderInstaller {
    private const val TAG = "ChatoffAppCheck"
    private val installed = AtomicBoolean(false)

    const val MODE_LABEL: String = "Play Integrity (Release Build)"

    @Synchronized
    fun install(context: Context): Boolean {
        if (installed.get()) return true

        val appContext = context.applicationContext ?: context
        val app = FirebaseApp.getApps(appContext).firstOrNull()
            ?: runCatching { FirebaseApp.initializeApp(appContext) }.getOrNull()
            ?: return false

        return runCatching {
            val appCheck = FirebaseAppCheck.getInstance(app)
            appCheck.installAppCheckProviderFactory(
                PlayIntegrityAppCheckProviderFactory.getInstance(),
                /* isTokenAutoRefreshEnabled = */ true
            )
            installed.set(true)
            true
        }.onFailure { err ->
            Log.w(TAG, "Unable to install Firebase App Check Play Integrity provider: ${err.message}")
        }.getOrDefault(false)
    }

    suspend fun verifyToken(
        context: Context,
        forceRefresh: Boolean = false
    ): AppCheckVerificationResult {
        val appContext = context.applicationContext ?: context
        if (!install(appContext)) {
            return AppCheckVerificationResult(
                isInstalled = false,
                isVerified = false,
                providerLabel = MODE_LABEL,
                diagnosticMessage = "Firebase is not initialized in this release build."
            )
        }

        val app = FirebaseApp.getApps(appContext).firstOrNull()
            ?: return AppCheckVerificationResult(
                isInstalled = false,
                isVerified = false,
                providerLabel = MODE_LABEL,
                diagnosticMessage = "FirebaseApp is unavailable."
            )

        return suspendCancellableCoroutine { cont ->
            FirebaseAppCheck.getInstance(app)
                .getAppCheckToken(forceRefresh)
                .addOnSuccessListener {
                    if (cont.isActive) {
                        cont.resume(
                            AppCheckVerificationResult(
                                isInstalled = true,
                                isVerified = true,
                                providerLabel = MODE_LABEL,
                                diagnosticMessage = null
                            )
                        )
                    }
                }
                .addOnFailureListener { err ->
                    val raw = err.message.orEmpty()
                    Log.w(TAG, "App Check Play Integrity verification failed: $raw")
                    val guidance = if (raw.lowercase().contains("network") || raw.lowercase().contains("unknownhost")) {
                        "Please connect to the internet to complete Firebase App Check verification."
                    } else {
                        "Firebase App Check (Play Integrity) verification failed. Verify your release SHA-256 certificate " +
                            "and Play Integrity registration in Firebase Console → App Check."
                    }
                    if (cont.isActive) {
                        cont.resume(
                            AppCheckVerificationResult(
                                isInstalled = true,
                                isVerified = false,
                                providerLabel = MODE_LABEL,
                                diagnosticMessage = guidance
                            )
                        )
                    }
                }
        }
    }
}
