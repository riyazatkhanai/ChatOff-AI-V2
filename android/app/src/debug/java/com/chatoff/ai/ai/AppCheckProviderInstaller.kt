package com.chatoff.ai.ai

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume

/**
 * Debug-only Firebase App Check installer.
 *
 * Linked exclusively via `debugImplementation(libs.firebase.appcheck.debug)` so debug provider
 * classes are never shipped in release APKs.
 *
 * Security guarantees:
 * - Never disables App Check.
 * - Never hardcodes, reads, stores, or fabricates a debug token.
 * - Installs [DebugAppCheckProviderFactory] with token auto-refresh enabled and triggers an
 *   initial non-blocking token check so Firebase's official DebugAppCheckProvider generates and
 *   logs the device's debug secret to Logcat immediately on app launch.
 */
object AppCheckProviderInstaller {
    private const val TAG = "ChatoffAppCheck"
    private val installed = AtomicBoolean(false)

    const val MODE_LABEL: String = "Debug Provider (Debug Build)"

    @Synchronized
    fun install(context: Context): Boolean {
        if (installed.get()) return true

        val appContext = context.applicationContext ?: context
        val app = FirebaseApp.getApps(appContext).firstOrNull()
            ?: runCatching { FirebaseApp.initializeApp(appContext) }.getOrNull()
        if (app == null) {
            Log.w(
                TAG,
                "FirebaseApp is not initialized. Ensure android/app/google-services.json matches package ${appContext.packageName}."
            )
            return false
        }

        return runCatching {
            val appCheck = FirebaseAppCheck.getInstance(app)
            appCheck.installAppCheckProviderFactory(
                DebugAppCheckProviderFactory.getInstance(),
                /* isTokenAutoRefreshEnabled = */ true
            )
            installed.set(true)
            Log.i(
                TAG,
                "Firebase App Check installed with DebugAppCheckProviderFactory (auto-refresh enabled). " +
                    "Filter Logcat by 'DebugAppCheckProvider' to copy the device debug secret and register it in " +
                    "Firebase Console -> App Check -> Apps -> ${appContext.packageName} -> Manage debug tokens."
            )

            // Trigger an asynchronous initial token fetch so Firebase's DebugAppCheckProvider
            // emits its device debug secret to Logcat immediately on startup (without waiting for a chat request).
            appCheck.getAppCheckToken(false)
                .addOnSuccessListener {
                    Log.i(TAG, "Firebase App Check debug token verified with Firebase backend.")
                }
                .addOnFailureListener { err ->
                    Log.w(
                        TAG,
                        "Firebase App Check debug token exchange failed (${err.message}). " +
                            "Register the debug secret printed by DebugAppCheckProvider in Firebase Console -> " +
                            "App Check -> Apps -> ${appContext.packageName} -> Manage debug tokens."
                    )
                }
            true
        }.onFailure { err ->
            Log.w(TAG, "Unable to install Firebase App Check debug provider: ${err.message}")
        }.getOrDefault(false)
    }

    /**
     * Verifies whether Firebase App Check can currently exchange a valid token using the installed
     * DebugAppCheckProviderFactory. Never returns or logs any raw secret/token value.
     */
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
                diagnosticMessage = "Firebase is not initialized. Verify android/app/google-services.json for ${appContext.packageName}."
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
                    Log.w(TAG, "App Check debug verification failed: $raw")
                    val guidance = buildDebugGuidanceMessage(appContext.packageName, raw)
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

    private fun buildDebugGuidanceMessage(packageName: String, rawError: String): String {
        val lower = rawError.lowercase()
        return when {
            lower.contains("unknownhost") || lower.contains("unable to resolve host") || lower.contains("network") ->
                "Please connect to the internet to complete Firebase App Check verification."
            else ->
                "Firebase App Check debug token is not registered yet for this device. " +
                    "Connect your phone via USB, run 'adb logcat -s DebugAppCheckProvider', copy the generated debug secret, " +
                    "and add it in Firebase Console → App Check → Apps → $packageName → Manage debug tokens."
        }
    }
}
