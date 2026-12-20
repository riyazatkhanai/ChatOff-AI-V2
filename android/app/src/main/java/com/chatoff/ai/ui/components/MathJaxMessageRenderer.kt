package com.chatoff.ai.ui.components

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BitmapFactory
import android.util.Base64
import android.util.LruCache
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import com.chatoff.ai.ui.theme.LocalEducationalTypography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlin.coroutines.resume
import kotlin.math.roundToInt

/**
 * Immutable rasterized mathematical formula produced by the offline MathJax 3.2.2 SVG engine.
 */
internal data class RenderedMathFormula(
    val bitmap: ImageBitmap,
    val widthDp: Float,
    val heightDp: Float,
    val verticalAlignDp: Float,
    val byteCount: Int
)

/**
 * Deterministic key identifying a unique rendered equation + visual styling snapshot.
 */
internal data class MathRenderKey(
    val latex: String,
    val isDisplay: Boolean,
    val colorHex: String,
    val fontSizeDpRounded: Int,
    val densityBucket: Int
) {
    val cacheId: String
        get() = "$isDisplay|$colorHex|$fontSizeDpRounded|$densityBucket|$latex"
}

/**
 * Offline, hardened, single-WebView MathJax rendering engine for CHATOFF AI native Android.
 *
 * Design highlights:
 * - Reuses a single offscreen WebView lazily initialized on demand (never creates a WebView per message).
 * - Serves ONLY the two allowlisted local asset files (`renderer.html` and `tex-svg-full.js`)
 *   via `shouldInterceptRequest` on a virtual origin; blocks all network requests, file:// access,
 *   navigation, storage, and exposes ZERO `@JavascriptInterface` bridges.
 * - Caches high-DPI equation bitmaps in a memory-bounded [LruCache] (12 MB) and deduplicates
 *   concurrent identical render requests.
 * - Gracefully handles WebView initialization failures, render-process crashes (`onRenderProcessGone`),
 *   timeouts, or malformed/streaming LaTeX by returning `null` so Compose seamlessly displays
 *   the native `formatLatexMath()` fallback without ever breaking ordinary chat responses.
 */
object MathJaxRenderEngine {

    internal const val VIRTUAL_HOST = "appassets.chatoff.local"
    internal const val ASSET_HTML_PATH = "mathjax/renderer.html"
    internal const val ASSET_JS_PATH = "mathjax/tex-svg-full.js"
    internal const val ENTRY_URL = "https://$VIRTUAL_HOST/$ASSET_HTML_PATH"

    private const val MAX_CACHE_BYTES = 12 * 1024 * 1024 // 12 MB bounded bitmap LRU cache
    private const val INIT_TIMEOUT_MS = 6_000L
    private const val RENDER_TIMEOUT_MS = 3_000L
    private const val POLL_INTERVAL_MS = 14L
    private const val MAX_CRASH_RECOVERIES = 2

    private val renderMutex = Mutex()
    private val jobCounter = AtomicInteger(0)
    private val inFlight = ConcurrentHashMap<String, CompletableDeferred<RenderedMathFormula?>>()

    private val cache = object : LruCache<String, RenderedMathFormula>(MAX_CACHE_BYTES) {
        override fun sizeOf(key: String, value: RenderedMathFormula): Int {
            return value.byteCount.coerceAtLeast(1024)
        }
    }

    @Volatile
    private var webView: WebView? = null

    @Volatile
    private var isEngineReady: Boolean = false

    @Volatile
    private var isEngineUnavailable: Boolean = false

    @Volatile
    private var crashRecoveryCount: Int = 0

    internal fun buildKey(
        sanitizedLatex: String,
        isDisplay: Boolean,
        textColor: Color,
        fontSizeDp: Float,
        density: Float
    ): MathRenderKey {
        val argb = textColor.toArgb()
        val hex = String.format(Locale.US, "#%06X", argb and 0xFFFFFF)
        val roundedFont = fontSizeDp.roundToInt().coerceIn(10, 40)
        val densityBucket = (density * 10f).roundToInt().coerceIn(10, 40)
        return MathRenderKey(
            latex = sanitizedLatex,
            isDisplay = isDisplay,
            colorHex = hex,
            fontSizeDpRounded = roundedFont,
            densityBucket = densityBucket
        )
    }

    internal fun getCached(key: MathRenderKey): RenderedMathFormula? = cache.get(key.cacheId)

    /**
     * Renders a LaTeX expression to a crisp high-DPI [RenderedMathFormula], or returns `null`
     * if input is invalid/incomplete or the local MathJax WebView is unavailable.
     */
    internal suspend fun renderFormula(
        context: Context,
        rawLatex: String,
        isDisplay: Boolean,
        textColor: Color,
        fontSizeDp: Float,
        density: Float
    ): RenderedMathFormula? {
        if (isEngineUnavailable) return null
        val sanitized = MathLatexParser.sanitizeForMathJax(rawLatex) ?: return null
        val key = buildKey(sanitized, isDisplay, textColor, fontSizeDp, density)

        cache.get(key.cacheId)?.let { return it }

        val existingFlight = inFlight[key.cacheId]
        if (existingFlight != null) {
            return existingFlight.await()
        }

        val deferred = CompletableDeferred<RenderedMathFormula?>()
        val raced = inFlight.putIfAbsent(key.cacheId, deferred)
        if (raced != null) {
            return raced.await()
        }

        var result: RenderedMathFormula? = null
        try {
            result = renderMutex.withLock {
                cache.get(key.cacheId)?.let { return@withLock it }
                if (isEngineUnavailable) return@withLock null

                val appContext = context.applicationContext
                if (!ensureInitializedOnMain(appContext)) {
                    return@withLock null
                }

                executeRenderJobOnMain(
                    latex = sanitized,
                    isDisplay = isDisplay,
                    colorHex = key.colorHex,
                    fontSizeDp = key.fontSizeDpRounded.toFloat(),
                    dpr = (key.densityBucket / 10f).coerceIn(1f, 3.5f)
                )?.also { rendered ->
                    cache.put(key.cacheId, rendered)
                }
            }
            deferred.complete(result)
            return result
        } catch (ce: CancellationException) {
            deferred.complete(null)
            throw ce
        } catch (_: Throwable) {
            deferred.complete(null)
            return null
        } finally {
            inFlight.remove(key.cacheId, deferred)
        }
    }

    /**
     * Releases cached bitmaps under OS memory pressure without disrupting active chat state.
     */
    fun trimMemory() {
        cache.evictAll()
    }

    /**
     * Cleanly destroys the shared offscreen WebView and clears cached bitmaps.
     */
    suspend fun release() {
        cache.evictAll()
        withContext(Dispatchers.Main.immediate) {
            destroyWebViewOnMain()
        }
    }

    internal fun resetForTesting() {
        cache.evictAll()
        inFlight.clear()
        isEngineReady = false
        isEngineUnavailable = false
        crashRecoveryCount = 0
        webView = null
    }

    internal fun hasRequiredAssets(context: Context): Boolean {
        return runCatching {
            context.assets.open(ASSET_HTML_PATH).use { it.read() != -1 } &&
                context.assets.open(ASSET_JS_PATH).use { it.read() != -1 }
        }.getOrDefault(false)
    }

    /**
     * Strictly allowlists ONLY the two local MathJax asset files on our virtual origin.
     * Any external URL, file:// path, or unknown asset receives a 403 Forbidden response.
     */
    internal fun interceptAssetRequest(
        appContext: Context,
        scheme: String?,
        host: String?,
        path: String?
    ): WebResourceResponse {
        if (scheme == "https" && host == VIRTUAL_HOST) {
            when (path) {
                "/$ASSET_HTML_PATH" -> {
                    val stream = runCatching { appContext.assets.open(ASSET_HTML_PATH) }.getOrNull()
                    if (stream != null) {
                        return WebResourceResponse("text/html", "utf-8", stream)
                    }
                }
                "/$ASSET_JS_PATH" -> {
                    val stream = runCatching { appContext.assets.open(ASSET_JS_PATH) }.getOrNull()
                    if (stream != null) {
                        return WebResourceResponse("application/javascript", "utf-8", stream)
                    }
                }
            }
        }
        return WebResourceResponse(
            "text/plain",
            "utf-8",
            403,
            "Forbidden",
            emptyMap(),
            ByteArrayInputStream(ByteArray(0))
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    internal fun configureSecureWebViewSettings(settings: WebSettings) {
        settings.javaScriptEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        @Suppress("DEPRECATION")
        settings.allowFileAccessFromFileURLs = false
        @Suppress("DEPRECATION")
        settings.allowUniversalAccessFromFileURLs = false
        settings.domStorageEnabled = false
        settings.databaseEnabled = false
        @Suppress("DEPRECATION")
        settings.setGeolocationEnabled(false)
        settings.setSupportMultipleWindows(false)
        settings.javaScriptCanOpenWindowsAutomatically = false
        // Network isolation is strictly enforced by shouldInterceptRequest (403 for all non-allowlisted URLs),
        // shouldOverrideUrlLoading (returns true), blockNetworkImage, and CSP connect-src 'none'.
        // Keep blockNetworkLoads = false so our virtual https://appassets.chatoff.local/ asset origin loads cleanly.
        settings.blockNetworkLoads = false
        settings.blockNetworkImage = true
        settings.cacheMode = WebSettings.LOAD_NO_CACHE
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.loadsImagesAutomatically = true
    }

    private suspend fun ensureInitializedOnMain(appContext: Context): Boolean {
        if (isEngineReady && webView != null) return true
        if (isEngineUnavailable) return false

        if (!hasRequiredAssets(appContext)) {
            isEngineUnavailable = true
            return false
        }

        val view = withContext(Dispatchers.Main.immediate) {
            if (webView == null) {
                val created = runCatching { createHardenedWebView(appContext) }.getOrNull()
                if (created == null) {
                    isEngineUnavailable = true
                    return@withContext null
                }
                webView = created
                created.loadUrl(ENTRY_URL)
            }
            webView
        } ?: return false

        val deadline = System.currentTimeMillis() + INIT_TIMEOUT_MS
        while (System.currentTimeMillis() < deadline) {
            val status = evaluateJsString(view, "typeof window.chatoffIsReady === 'function' ? window.chatoffIsReady() : 'BOOTING'")
            when {
                status == "READY" -> {
                    isEngineReady = true
                    return true
                }
                status != null && status.startsWith("ERROR:") -> {
                    isEngineUnavailable = true
                    withContext(Dispatchers.Main.immediate) { destroyWebViewOnMain() }
                    return false
                }
            }
            delay(40L)
        }
        return false
    }

    private fun createHardenedWebView(appContext: Context): WebView {
        val wv = WebView(appContext)
        configureSecureWebViewSettings(wv.settings)
        // Give the offscreen WebView a valid layout viewport so getBoundingClientRect() measures accurately
        wv.layout(0, 0, 1080, 1080)
        // Deliberately expose ZERO @JavascriptInterface bridges.
        wv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean = true

            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse {
                val uri = request?.url
                return interceptAssetRequest(
                    appContext = appContext,
                    scheme = uri?.scheme,
                    host = uri?.host,
                    path = uri?.path
                )
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                // Recover safely without crashing the Android host process
                destroyWebViewOnMain()
                crashRecoveryCount++
                if (crashRecoveryCount > MAX_CRASH_RECOVERIES) {
                    isEngineUnavailable = true
                }
                return true
            }
        }
        return wv
    }

    private fun destroyWebViewOnMain() {
        isEngineReady = false
        val current = webView
        webView = null
        if (current != null) {
            runCatching {
                current.stopLoading()
                current.loadUrl("about:blank")
                current.clearHistory()
                current.removeAllViews()
                current.destroy()
            }
        }
    }

    private suspend fun executeRenderJobOnMain(
        latex: String,
        isDisplay: Boolean,
        colorHex: String,
        fontSizeDp: Float,
        dpr: Float
    ): RenderedMathFormula? {
        val wv = webView ?: return null
        val jobId = "j${jobCounter.incrementAndGet()}"
        var finished = false

        try {
            val startScript = buildString {
                append("window.chatoffStartRender(")
                append(JSONObject.quote(jobId)).append(',')
                append(JSONObject.quote(latex)).append(',')
                append(if (isDisplay) "true" else "false").append(',')
                append(JSONObject.quote(colorHex)).append(',')
                append(String.format(Locale.US, "%.2f", fontSizeDp)).append(',')
                append(String.format(Locale.US, "%.2f", dpr))
                append(')')
            }

            val startStatus = evaluateJsString(wv, startScript)
            if (startStatus != "STARTED") return null

            val takeScript = "window.chatoffTakeResult(${JSONObject.quote(jobId)})"
            val deadline = System.currentTimeMillis() + RENDER_TIMEOUT_MS

            while (System.currentTimeMillis() < deadline) {
                val raw = evaluateJsString(wv, takeScript) ?: return null
                if (raw != "PENDING") {
                    finished = true
                    return withContext(Dispatchers.Default) {
                        decodeRenderResponse(raw)
                    }
                }
                delay(POLL_INTERVAL_MS)
            }
            return null
        } finally {
            if (!finished) {
                val activeWv = webView
                if (activeWv != null) {
                    withContext(NonCancellable + Dispatchers.Main.immediate) {
                        runCatching {
                            activeWv.evaluateJavascript(
                                "if(typeof window.chatoffCancelJob==='function'){window.chatoffCancelJob(${JSONObject.quote(jobId)});}",
                                null
                            )
                        }
                    }
                }
            }
        }
    }

    private suspend fun evaluateJsString(wv: WebView, script: String): String? {
        return withContext(Dispatchers.Main.immediate) {
            if (webView !== wv) return@withContext null
            suspendCancellableCoroutine { cont ->
                try {
                    wv.evaluateJavascript(script) { rawJson ->
                        if (cont.isActive) {
                            cont.resume(decodeJsStringLiteral(rawJson))
                        }
                    }
                } catch (_: Throwable) {
                    if (cont.isActive) cont.resume(null)
                }
            }
        }
    }

    internal fun decodeJsStringLiteral(raw: String?): String? {
        if (raw == null || raw == "null" || raw == "undefined") return null
        return runCatching {
            JSONObject("{\"v\":$raw}").optString("v", "")
        }.getOrNull()
    }

    internal fun decodeRenderResponse(jsonText: String): RenderedMathFormula? {
        return runCatching {
            val obj = JSONObject(jsonText)
            if (!obj.optBoolean("ok", false)) return null
            val b64 = obj.optString("pngBase64", "")
            if (b64.isEmpty()) return null
            val widthDp = obj.optDouble("widthPx", 0.0).toFloat()
            val heightDp = obj.optDouble("heightPx", 0.0).toFloat()
            val verticalAlignDp = obj.optDouble("verticalAlignPx", 0.0).toFloat()
            if (widthDp <= 0f || heightDp <= 0f) return null

            val bytes = Base64.decode(b64, Base64.DEFAULT)
            val androidBitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
            RenderedMathFormula(
                bitmap = androidBitmap.asImageBitmap(),
                widthDp = widthDp,
                heightDp = heightDp,
                verticalAlignDp = verticalAlignDp,
                byteCount = androidBitmap.byteCount
            )
        }.getOrNull()
    }
}

/**
 * Renders a display mathematical equation (`\[ ... \]` or `$$ ... $$`) using the offline MathJax
 * engine with horizontal scrolling for wide equations, strict LTR layout, Light/Dark theme color
 * fidelity, and instant fallback to `formatLatexMath()` while loading or if WebView is unavailable.
 */
@Composable
internal fun MathJaxDisplayBlock(
    expression: String,
    textColor: Color,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val baseStyle = LocalEducationalTypography.current.paragraph
    val resolvedFontSize = if (baseStyle.fontSize != TextUnit.Unspecified) baseStyle.fontSize else 16.sp
    val fontSizeDp = with(density) { (resolvedFontSize.toPx() / density.density) * 1.08f }
    val sanitized = remember(expression) { MathLatexParser.sanitizeForMathJax(expression) }

    val cached = remember(sanitized, textColor, fontSizeDp, density.density) {
        sanitized?.let {
            val key = MathJaxRenderEngine.buildKey(it, true, textColor, fontSizeDp, density.density)
            MathJaxRenderEngine.getCached(key)
        }
    }

    val rendered by produceState<RenderedMathFormula?>(
        initialValue = cached,
        key1 = sanitized,
        key2 = textColor,
        key3 = fontSizeDp
    ) {
        if (sanitized == null) {
            value = null
            return@produceState
        }
        val key = MathJaxRenderEngine.buildKey(sanitized, true, textColor, fontSizeDp, density.density)
        MathJaxRenderEngine.getCached(key)?.let {
            value = it
            return@produceState
        }
        value = MathJaxRenderEngine.renderFormula(
            context = context,
            rawLatex = sanitized,
            isDisplay = true,
            textColor = textColor,
            fontSizeDp = fontSizeDp,
            density = density.density
        )
    }

    val fallbackText = remember(expression) { formatLatexMath(expression) }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.42f),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.8f)),
            modifier = modifier.fillMaxWidth()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                contentAlignment = Alignment.CenterStart
            ) {
                val formula = rendered
                if (formula != null) {
                    Image(
                        bitmap = formula.bitmap,
                        contentDescription = fallbackText,
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .width(formula.widthDp.dp)
                            .height(formula.heightDp.dp)
                    )
                } else {
                    Text(
                        text = fallbackText,
                        style = baseStyle.copy(
                            fontFamily = FontFamily.Serif,
                            fontWeight = FontWeight.Medium,
                            textDirection = TextDirection.Ltr
                        ),
                        textAlign = TextAlign.Start,
                        color = textColor
                    )
                }
            }
        }
    }
}

/**
 * Renders inline rich Markdown text seamlessly mixed with inline MathJax equations (`\( ... \)`,
 * `$ ... $`) and Urdu/Arabic RTL or English/Hindi LTR text direction.
 *
 * Fast path: Paragraphs without math delimiters bypass MathJax completely with zero overhead.
 * Math path: Each completed inline equation renders into a baseline-balanced `InlineTextContent`
 * box (always LTR inside any RTL sentence), falling back smoothly to `formatLatexMath()` while
 * rendering or if MathJax is unavailable.
 */
@Composable
internal fun MathAwareInlineMarkdownText(
    text: String,
    style: TextStyle,
    textColor: Color,
    codeBackground: Color,
    textAlign: TextAlign = TextAlign.Start,
    modifier: Modifier = Modifier
) {
    val linkColor = MaterialTheme.colorScheme.primary
    val segments = remember(text) { MathLatexParser.parseInlineSegments(text) }
    val mathSegments = remember(segments) {
        segments.filterIsInstance<InlineMathSegment.Math>()
    }

    // Fast path: zero MathJax involvement for ordinary non-math text
    if (mathSegments.isEmpty()) {
        Text(
            text = buildInlineStyledText(
                text = text,
                inlineCodeBg = codeBackground,
                applyMathFallback = false,
                linkColor = linkColor
            ),
            style = style,
            textAlign = textAlign,
            color = textColor,
            modifier = modifier
        )
        return
    }

    val context = LocalContext.current
    val density = LocalDensity.current
    val resolvedFontSize = if (style.fontSize != TextUnit.Unspecified) style.fontSize else 16.sp
    val fontSizeDp = with(density) { resolvedFontSize.toPx() / density.density }

    val uniqueRequests = remember(mathSegments) {
        mathSegments.map { it.latex to it.isDisplay }.distinct()
    }

    val initialCached = remember(uniqueRequests, textColor, fontSizeDp, density.density) {
        buildMap<Pair<String, Boolean>, RenderedMathFormula> {
            uniqueRequests.forEach { (rawLatex, isDisplay) ->
                val sanitized = MathLatexParser.sanitizeForMathJax(rawLatex) ?: return@forEach
                val key = MathJaxRenderEngine.buildKey(sanitized, isDisplay, textColor, fontSizeDp, density.density)
                MathJaxRenderEngine.getCached(key)?.let { put(rawLatex to isDisplay, it) }
            }
        }
    }

    val renderedMap by produceState<Map<Pair<String, Boolean>, RenderedMathFormula>>(
        initialValue = initialCached,
        key1 = uniqueRequests,
        key2 = textColor,
        key3 = fontSizeDp
    ) {
        val current = initialCached.toMutableMap()
        if (current.size == uniqueRequests.size) {
            value = current
            return@produceState
        }
        value = current.toMap()
        for ((rawLatex, isDisplay) in uniqueRequests) {
            if (current.containsKey(rawLatex to isDisplay)) continue
            val rendered = MathJaxRenderEngine.renderFormula(
                context = context,
                rawLatex = rawLatex,
                isDisplay = isDisplay,
                textColor = textColor,
                fontSizeDp = fontSizeDp,
                density = density.density
            )
            if (rendered != null) {
                current[rawLatex to isDisplay] = rendered
                value = current.toMap()
            }
        }
    }

    val inlineContentMap = mutableMapOf<String, InlineTextContent>()
    val annotated = buildAnnotatedString {
        segments.forEachIndexed { idx, segment ->
            when (segment) {
                is InlineMathSegment.Text -> {
                    append(
                        buildInlineStyledText(
                            text = segment.value,
                            inlineCodeBg = codeBackground,
                            applyMathFallback = false,
                            linkColor = linkColor
                        )
                    )
                }
                is InlineMathSegment.Math -> {
                    val formula = renderedMap[segment.latex to segment.isDisplay]
                    val altText = formatLatexMath(segment.latex)
                    if (formula != null) {
                        val slotId = "math_$idx"
                        appendInlineContent(id = slotId, alternateText = altText)
                        val widthSp = with(density) { formula.widthDp.dp.toSp() }
                        val heightSp = with(density) { formula.heightDp.dp.toSp() }
                        inlineContentMap[slotId] = InlineTextContent(
                            placeholder = Placeholder(
                                width = widthSp,
                                height = heightSp,
                                placeholderVerticalAlign = PlaceholderVerticalAlign.TextCenter
                            )
                        ) {
                            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                Box(contentAlignment = Alignment.Center) {
                                    Image(
                                        bitmap = formula.bitmap,
                                        contentDescription = altText,
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier
                                            .width(formula.widthDp.dp)
                                            .height(formula.heightDp.dp)
                                    )
                                }
                            }
                        }
                    } else {
                        append(altText)
                    }
                }
            }
        }
    }

    Text(
        text = annotated,
        inlineContent = inlineContentMap,
        style = style,
        textAlign = textAlign,
        color = textColor,
        modifier = modifier
    )
}
