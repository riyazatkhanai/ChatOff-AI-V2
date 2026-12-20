package com.chatoff.ai.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chatoff.ai.R
import com.chatoff.ai.ui.theme.LocalChatoffDarkTheme
import com.chatoff.ai.ui.theme.LocalEducationalTypography
import com.chatoff.ai.visuals.AiResponseVisualSanitizer
import com.chatoff.ai.visuals.EducationalVisualCard
import com.chatoff.ai.visuals.EducationalVisualParser
import com.chatoff.ai.visuals.EducationalVisualSpec
import com.chatoff.ai.visuals.InvalidVisualFallbackCard
import com.chatoff.ai.visuals.StreamingVisualPlaceholderCard
import com.chatoff.ai.visuals.VisualParseResult
import kotlinx.coroutines.delay

internal enum class CalloutVariant {
    IMPORTANT,
    TIP,
    WARNING,
    SUMMARY
}

internal enum class TableColumnAlign {
    AUTO,
    LEFT,
    CENTER,
    RIGHT
}

internal data class ListItemNode(
    val text: String,
    val marker: String? = null,
    val subItems: List<String> = emptyList(),
    val direction: DetectedTextDirection
)

internal data class ExampleSectionNode(
    val label: String,
    val kind: ExampleSectionKind,
    val blocks: List<MarkdownBlock>
)

internal enum class ExampleSectionKind {
    PROBLEM,
    SOLUTION,
    ANSWER
}

internal data class StepItemNode(
    val number: Int,
    val label: String,
    val title: String,
    val bodyBlocks: List<MarkdownBlock>,
    val direction: DetectedTextDirection
)

internal sealed interface MarkdownBlock {
    data class Heading(
        val level: Int,
        val text: String,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class Paragraph(
        val text: String,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class ListBlock(
        val ordered: Boolean,
        val items: List<ListItemNode>,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class DefinitionBlock(
        val kicker: String,
        val term: String,
        val body: String,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class ExampleBlock(
        val title: String,
        val sections: List<ExampleSectionNode>,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class StepsBlock(
        val items: List<StepItemNode>,
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class CalloutBlock(
        val variant: CalloutVariant,
        val label: String,
        val body: String,
        val listItems: List<ListItemNode> = emptyList(),
        val direction: DetectedTextDirection
    ) : MarkdownBlock

    data class BlockQuote(
        val text: String,
        val direction: DetectedTextDirection,
        val calloutVariant: CalloutVariant? = null,
        val calloutLabel: String? = null
    ) : MarkdownBlock

    data class TableBlock(
        val headers: List<String>,
        val rows: List<List<String>>,
        val isMinimalDataTable: Boolean,
        val alignments: List<TableColumnAlign> = emptyList()
    ) : MarkdownBlock

    data class CodeBlock(val language: String, val code: String) : MarkdownBlock
    data class MathBlock(val expression: String) : MarkdownBlock
    data class StreamingMathPreview(val rawExpression: String) : MarkdownBlock
    data class VisualBlock(val spec: EducationalVisualSpec) : MarkdownBlock
    data class StreamingVisualPlaceholder(val titleHint: String) : MarkdownBlock
    data class InvalidVisualFallback(val titleHint: String, val reason: String) : MarkdownBlock
    data object HorizontalRule : MarkdownBlock
}

/**
 * Native Jetpack Compose Phase 10 Educational Response Renderer for CHATOFF AI:
 * - Textbook-grade typographic hierarchy (H1–H4, comfortable body prose scaling with Reading Text Size)
 * - Clean semantic Markdown (zero raw markers, safe clickable links, escaped punctuation, snake_case safe)
 * - Educational blocks: Definitions, Worked Examples, Step-by-Step Explanations, Semantic Callouts
 * - Smart Bullet & Ordered Lists (hanging indentation, 1-level nesting, 1-item bullet normalization)
 * - Native offline MathJax 3 rendering (`MathJaxDisplayBlock` + `MathAwareInlineMarkdownText`)
 * - Structured Tables with column alignments, tabular numerals, horizontal scroll, Light/Dark & RTL
 * - Syntax-highlighted Code Blocks with language header and one-tap Copy confirmation
 * - Full English LTR + Urdu/Arabic RTL support with strict LTR isolation for math & code
 */
@Composable
fun MarkdownMessageText(
    markdown: String,
    textColor: Color,
    isUserBubble: Boolean,
    modifier: Modifier = Modifier,
    isStreaming: Boolean = false
) {
    val blocks = remember(markdown, isStreaming) { parseMarkdownBlocks(markdown, isStreaming) }
    val codeBackground = if (isUserBubble) {
        textColor.copy(alpha = 0.14f)
    } else {
        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f)
    }

    RenderMarkdownBlocks(
        blocks = blocks,
        textColor = textColor,
        codeBackground = codeBackground,
        isUserBubble = isUserBubble,
        modifier = modifier
    )
}

@Composable
private fun RenderMarkdownBlocks(
    blocks: List<MarkdownBlock>,
    textColor: Color,
    codeBackground: Color,
    isUserBubble: Boolean,
    modifier: Modifier = Modifier,
    compactSpacing: Boolean = false
) {
    val eduType = LocalEducationalTypography.current
    val isDark = LocalChatoffDarkTheme.current
    val verticalGap = if (compactSpacing) 8.dp else 11.dp

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(verticalGap)
    ) {
        blocks.forEachIndexed { index, block ->
            val isFirst = index == 0
            when (block) {
                is MarkdownBlock.Heading -> {
                    HeadingBlockView(
                        block = block,
                        isFirst = isFirst,
                        textColor = textColor,
                        codeBackground = codeBackground
                    )
                }

                is MarkdownBlock.Paragraph -> {
                    val isRtl = block.direction == DetectedTextDirection.RTL
                    val baseStyle = when {
                        isUserBubble -> MaterialTheme.typography.bodyLarge
                        isRtl -> eduType.paragraphRtl
                        else -> eduType.paragraph
                    }
                    val textDir = if (isRtl) TextDirection.Rtl else TextDirection.Ltr
                    CompositionLocalProvider(
                        LocalLayoutDirection provides block.direction.toLayoutDirection()
                    ) {
                        MathAwareInlineMarkdownText(
                            text = block.text,
                            style = baseStyle.copy(textDirection = textDir),
                            textColor = textColor,
                            codeBackground = codeBackground,
                            textAlign = TextAlign.Start,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                is MarkdownBlock.ListBlock -> {
                    StructuredListView(
                        block = block,
                        textColor = textColor,
                        codeBackground = codeBackground
                    )
                }

                is MarkdownBlock.DefinitionBlock -> {
                    DefinitionBlockView(
                        block = block,
                        textColor = textColor,
                        codeBackground = codeBackground,
                        isDark = isDark
                    )
                }

                is MarkdownBlock.ExampleBlock -> {
                    ExampleBlockView(
                        block = block,
                        textColor = textColor,
                        codeBackground = codeBackground,
                        isDark = isDark
                    )
                }

                is MarkdownBlock.StepsBlock -> {
                    StepsBlockView(
                        block = block,
                        textColor = textColor,
                        codeBackground = codeBackground,
                        isDark = isDark
                    )
                }

                is MarkdownBlock.CalloutBlock -> {
                    SemanticCalloutCard(
                        variant = block.variant,
                        label = block.label,
                        body = block.body,
                        listItems = block.listItems,
                        direction = block.direction,
                        textColor = textColor,
                        codeBackground = codeBackground,
                        isDark = isDark
                    )
                }

                is MarkdownBlock.BlockQuote -> {
                    if (block.calloutVariant != null && !block.calloutLabel.isNullOrBlank()) {
                        SemanticCalloutCard(
                            variant = block.calloutVariant,
                            label = block.calloutLabel,
                            body = block.text,
                            listItems = emptyList(),
                            direction = block.direction,
                            textColor = textColor,
                            codeBackground = codeBackground,
                            isDark = isDark
                        )
                    } else {
                        StandardBlockQuoteView(
                            block = block,
                            textColor = textColor,
                            codeBackground = codeBackground
                        )
                    }
                }

                is MarkdownBlock.MathBlock -> {
                    MathJaxDisplayBlock(
                        expression = block.expression,
                        textColor = textColor,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                is MarkdownBlock.StreamingMathPreview -> {
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                            border = BorderStroke(
                                1.dp,
                                MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState())
                                    .padding(horizontal = 14.dp, vertical = 10.dp)
                            ) {
                                Text(
                                    text = formatLatexMath(block.rawExpression),
                                    style = eduType.paragraph.copy(
                                        fontFamily = FontFamily.Serif,
                                        fontStyle = FontStyle.Italic,
                                        textDirection = TextDirection.Ltr
                                    ),
                                    color = textColor.copy(alpha = 0.85f)
                                )
                            }
                        }
                    }
                }

                is MarkdownBlock.CodeBlock -> {
                    EducationalCodeBlockView(
                        block = block,
                        isDark = isDark
                    )
                }

                is MarkdownBlock.TableBlock -> {
                    MarkdownTableView(
                        table = block,
                        textColor = textColor,
                        codeBackground = codeBackground
                    )
                }

                is MarkdownBlock.VisualBlock -> {
                    EducationalVisualCard(
                        spec = block.spec,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                is MarkdownBlock.StreamingVisualPlaceholder -> {
                    StreamingVisualPlaceholderCard(
                        titleHint = block.titleHint,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                is MarkdownBlock.InvalidVisualFallback -> {
                    InvalidVisualFallbackCard(
                        titleHint = block.titleHint,
                        reason = block.reason,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                MarkdownBlock.HorizontalRule -> {
                    HorizontalDivider(
                        modifier = Modifier.padding(vertical = 4.dp),
                        thickness = 1.dp,
                        color = MaterialTheme.colorScheme.outline.copy(alpha = 0.7f)
                    )
                }
            }
        }
    }
}

@Composable
private fun HeadingBlockView(
    block: MarkdownBlock.Heading,
    isFirst: Boolean,
    textColor: Color,
    codeBackground: Color
) {
    val eduType = LocalEducationalTypography.current
    val baseStyle = when (block.level) {
        1 -> eduType.h1
        2 -> eduType.h2
        3 -> eduType.h3
        else -> eduType.h4
    }
    val topPadding = when {
        isFirst -> 0.dp
        block.level == 1 -> 6.dp
        block.level == 2 -> 10.dp
        block.level == 3 -> 6.dp
        else -> 4.dp
    }
    val textDir = if (block.direction == DetectedTextDirection.RTL) {
        TextDirection.Rtl
    } else {
        TextDirection.Ltr
    }

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = topPadding)
        ) {
            MathAwareInlineMarkdownText(
                text = block.text,
                style = baseStyle.copy(textDirection = textDir),
                textColor = textColor,
                codeBackground = codeBackground,
                textAlign = TextAlign.Start,
                modifier = Modifier.fillMaxWidth()
            )
            if (block.level == 1) {
                Spacer(modifier = Modifier.height(6.dp))
                HorizontalDivider(
                    thickness = 1.dp,
                    color = MaterialTheme.colorScheme.outline.copy(alpha = 0.65f)
                )
            }
        }
    }
}

@Composable
private fun StructuredListView(
    block: MarkdownBlock.ListBlock,
    textColor: Color,
    codeBackground: Color
) {
    val eduType = LocalEducationalTypography.current
    val isRtl = block.direction == DetectedTextDirection.RTL
    val baseStyle = if (isRtl) eduType.paragraphRtl else eduType.paragraph
    val markerColor = MaterialTheme.colorScheme.primary

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(7.dp)
        ) {
            block.items.forEachIndexed { idx, item ->
                val itemDir = item.direction
                val itemIsRtl = itemDir == DetectedTextDirection.RTL
                val itemStyle = (if (itemIsRtl) eduType.paragraphRtl else eduType.paragraph)
                    .copy(textDirection = if (itemIsRtl) TextDirection.Rtl else TextDirection.Ltr)

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top
                    ) {
                        if (block.ordered) {
                            val label = item.marker ?: "${idx + 1}."
                            Text(
                                text = label,
                                style = baseStyle.copy(
                                    fontWeight = FontWeight.SemiBold,
                                    fontFeatureSettings = "tnum"
                                ),
                                color = markerColor,
                                modifier = Modifier
                                    .widthIn(min = 26.dp)
                                    .padding(end = 6.dp)
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .width(20.dp)
                                    .padding(top = 10.dp),
                                contentAlignment = Alignment.CenterStart
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(markerColor.copy(alpha = 0.85f))
                                )
                            }
                        }

                        MathAwareInlineMarkdownText(
                            text = item.text,
                            style = itemStyle,
                            textColor = textColor,
                            codeBackground = codeBackground,
                            textAlign = TextAlign.Start,
                            modifier = Modifier.weight(1f)
                        )
                    }

                    if (item.subItems.isNotEmpty()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 24.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            item.subItems.forEach { sub ->
                                val subDir = MathLatexParser.detectDirectionIgnoringMath(sub)
                                val subRtl = subDir == DetectedTextDirection.RTL
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.Top
                                ) {
                                    Text(
                                        text = "◦",
                                        style = baseStyle.copy(fontWeight = FontWeight.Medium),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.width(16.dp)
                                    )
                                    MathAwareInlineMarkdownText(
                                        text = sub,
                                        style = (if (subRtl) eduType.paragraphRtl else eduType.paragraph)
                                            .copy(
                                                textDirection = if (subRtl) TextDirection.Rtl else TextDirection.Ltr
                                            ),
                                        textColor = textColor,
                                        codeBackground = codeBackground,
                                        textAlign = TextAlign.Start,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DefinitionBlockView(
    block: MarkdownBlock.DefinitionBlock,
    textColor: Color,
    codeBackground: Color,
    isDark: Boolean
) {
    val eduType = LocalEducationalTypography.current
    val isRtl = block.direction == DetectedTextDirection.RTL
    val textDir = if (isRtl) TextDirection.Rtl else TextDirection.Ltr

    val containerBg = if (isDark) {
        Color(0xFF0E2921)
    } else {
        Color(0xFFF2FBF7)
    }
    val borderColor = if (isDark) {
        Color(0xFF1F4E3F)
    } else {
        Color(0xFFB7E4D3)
    }
    val kickerColor = if (isDark) Color(0xFF6EE7B7) else Color(0xFF047857)

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = containerBg,
            border = BorderStroke(1.dp, borderColor),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
                Text(
                    text = block.kicker.uppercase(),
                    style = eduType.calloutLabel.copy(textDirection = textDir),
                    color = kickerColor
                )
                if (block.term.isNotBlank()) {
                    MathAwareInlineMarkdownText(
                        text = block.term,
                        style = eduType.h4.copy(
                            fontWeight = FontWeight.Bold,
                            textDirection = textDir
                        ),
                        textColor = textColor,
                        codeBackground = codeBackground,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                if (block.body.isNotBlank()) {
                    MathAwareInlineMarkdownText(
                        text = block.body,
                        style = (if (isRtl) eduType.paragraphRtl else eduType.calloutBody)
                            .copy(textDirection = textDir),
                        textColor = textColor,
                        codeBackground = codeBackground,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }
}

@Composable
private fun ExampleBlockView(
    block: MarkdownBlock.ExampleBlock,
    textColor: Color,
    codeBackground: Color,
    isDark: Boolean
) {
    val eduType = LocalEducationalTypography.current
    val isRtl = block.direction == DetectedTextDirection.RTL
    val textDir = if (isRtl) TextDirection.Rtl else TextDirection.Ltr

    val containerBg = if (isDark) Color(0xFF161E29) else Color(0xFFF8FAFC)
    val headerBg = if (isDark) Color(0xFF1E293B) else Color(0xFFF1F5F9)
    val borderColor = MaterialTheme.colorScheme.outline
    val answerBg = if (isDark) Color(0xFF0E2921) else Color(0xFFECFDF5)
    val answerBorder = if (isDark) Color(0xFF1F4E3F) else Color(0xFFA7F3D0)
    val accentColor = MaterialTheme.colorScheme.primary

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = containerBg,
            border = BorderStroke(1.dp, borderColor),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Header strip
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(headerBg)
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Text(
                        text = block.title,
                        style = eduType.calloutLabel.copy(
                            fontSize = (13.5f * eduType.scale).sp,
                            textDirection = textDir
                        ),
                        color = accentColor
                    )
                }

                HorizontalDivider(thickness = 1.dp, color = borderColor.copy(alpha = 0.7f))

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    block.sections.forEach { section ->
                        when (section.kind) {
                            ExampleSectionKind.ANSWER -> {
                                Surface(
                                    shape = RoundedCornerShape(9.dp),
                                    color = answerBg,
                                    border = BorderStroke(1.dp, answerBorder),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 9.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Text(
                                            text = section.label.uppercase(),
                                            style = eduType.calloutLabel.copy(textDirection = textDir),
                                            color = accentColor
                                        )
                                        RenderMarkdownBlocks(
                                            blocks = section.blocks,
                                            textColor = textColor,
                                            codeBackground = codeBackground,
                                            isUserBubble = false,
                                            compactSpacing = true
                                        )
                                    }
                                }
                            }

                            else -> {
                                Column(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalArrangement = Arrangement.spacedBy(5.dp)
                                ) {
                                    if (section.label.isNotBlank()) {
                                        Text(
                                            text = section.label.uppercase(),
                                            style = eduType.calloutLabel.copy(textDirection = textDir),
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    RenderMarkdownBlocks(
                                        blocks = section.blocks,
                                        textColor = textColor,
                                        codeBackground = codeBackground,
                                        isUserBubble = false,
                                        compactSpacing = true
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StepsBlockView(
    block: MarkdownBlock.StepsBlock,
    textColor: Color,
    codeBackground: Color,
    isDark: Boolean
) {
    val eduType = LocalEducationalTypography.current
    val badgeBg = if (isDark) Color(0xFF10372B) else Color(0xFFD1FAE5)
    val badgeText = if (isDark) Color(0xFFA7F3D0) else Color(0xFF047857)
    val cardBg = if (isDark) Color(0xFF161E29) else Color(0xFFFAFDFC)

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = cardBg,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.85f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                block.items.forEachIndexed { idx, step ->
                    val stepIsRtl = step.direction == DetectedTextDirection.RTL
                    val stepDir = if (stepIsRtl) TextDirection.Rtl else TextDirection.Ltr

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(26.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(badgeBg),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    text = step.number.toString(),
                                    style = eduType.tableHeader.copy(
                                        fontWeight = FontWeight.Bold,
                                        fontFeatureSettings = "tnum"
                                    ),
                                    color = badgeText
                                )
                            }
                            if (step.title.isNotBlank()) {
                                MathAwareInlineMarkdownText(
                                    text = step.title,
                                    style = eduType.h4.copy(
                                        fontWeight = FontWeight.SemiBold,
                                        textDirection = stepDir
                                    ),
                                    textColor = textColor,
                                    codeBackground = codeBackground,
                                    modifier = Modifier.weight(1f)
                                )
                            } else {
                                Text(
                                    text = step.label,
                                    style = eduType.h4.copy(
                                        fontWeight = FontWeight.SemiBold,
                                        textDirection = stepDir
                                    ),
                                    color = textColor,
                                    modifier = Modifier.weight(1f)
                                )
                            }
                        }

                        if (step.bodyBlocks.isNotEmpty()) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 36.dp)
                            ) {
                                RenderMarkdownBlocks(
                                    blocks = step.bodyBlocks,
                                    textColor = textColor,
                                    codeBackground = codeBackground,
                                    isUserBubble = false,
                                    compactSpacing = true
                                )
                            }
                        }
                    }

                    if (idx < block.items.lastIndex) {
                        HorizontalDivider(
                            thickness = 1.dp,
                            color = MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SemanticCalloutCard(
    variant: CalloutVariant,
    label: String,
    body: String,
    listItems: List<ListItemNode>,
    direction: DetectedTextDirection,
    textColor: Color,
    codeBackground: Color,
    isDark: Boolean
) {
    val eduType = LocalEducationalTypography.current
    val isRtl = direction == DetectedTextDirection.RTL
    val textDir = if (isRtl) TextDirection.Rtl else TextDirection.Ltr

    val (bgColor, borderColor, accentColor) = when (variant) {
        CalloutVariant.IMPORTANT -> if (isDark) {
            Triple(Color(0xFF0E2921), Color(0xFF1F4E3F), Color(0xFF6EE7B7))
        } else {
            Triple(Color(0xFFF0FDF8), Color(0xFFB7E4D3), Color(0xFF047857))
        }

        CalloutVariant.TIP -> if (isDark) {
            Triple(Color(0xFF0F2233), Color(0xFF1E3A5F), Color(0xFF7DD3FC))
        } else {
            Triple(Color(0xFFF0F9FF), Color(0xFFBAE6FD), Color(0xFF0369A1))
        }

        CalloutVariant.WARNING -> if (isDark) {
            Triple(Color(0xFF2B2110), Color(0xFF574018), Color(0xFFFCD34D))
        } else {
            Triple(Color(0xFFFFFBEB), Color(0xFFFDE68A), Color(0xFFB45309))
        }

        CalloutVariant.SUMMARY -> if (isDark) {
            Triple(Color(0xFF191D2D), Color(0xFF334155), Color(0xFFA5B4FC))
        } else {
            Triple(Color(0xFFF5F7FF), Color(0xFFC7D2FE), Color(0xFF4338CA))
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides direction.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = bgColor,
            border = BorderStroke(1.dp, borderColor),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp)
                ) {
                    when (variant) {
                        CalloutVariant.IMPORTANT -> Icon(
                            imageVector = Icons.Outlined.Info,
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(16.dp)
                        )

                        CalloutVariant.TIP -> Icon(
                            painter = painterResource(R.drawable.ic_sparkles),
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(16.dp)
                        )

                        CalloutVariant.WARNING -> Icon(
                            imageVector = Icons.Outlined.Warning,
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(16.dp)
                        )

                        CalloutVariant.SUMMARY -> Icon(
                            imageVector = Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            tint = accentColor,
                            modifier = Modifier.size(16.dp)
                        )
                    }
                    Text(
                        text = label.uppercase(),
                        style = eduType.calloutLabel.copy(textDirection = textDir),
                        color = accentColor
                    )
                }

                if (body.isNotBlank()) {
                    MathAwareInlineMarkdownText(
                        text = body,
                        style = (if (isRtl) eduType.paragraphRtl else eduType.calloutBody)
                            .copy(textDirection = textDir),
                        textColor = textColor,
                        codeBackground = codeBackground,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                if (listItems.isNotEmpty()) {
                    StructuredListView(
                        block = MarkdownBlock.ListBlock(
                            ordered = false,
                            items = listItems,
                            direction = direction
                        ),
                        textColor = textColor,
                        codeBackground = codeBackground
                    )
                }
            }
        }
    }
}

@Composable
private fun StandardBlockQuoteView(
    block: MarkdownBlock.BlockQuote,
    textColor: Color,
    codeBackground: Color
) {
    val eduType = LocalEducationalTypography.current
    val isRtl = block.direction == DetectedTextDirection.RTL
    val textDir = if (isRtl) TextDirection.Rtl else TextDirection.Ltr

    CompositionLocalProvider(LocalLayoutDirection provides block.direction.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.8f)),
            modifier = Modifier.fillMaxWidth()
        ) {
            MathAwareInlineMarkdownText(
                text = block.text,
                style = (if (isRtl) eduType.paragraphRtl else eduType.calloutBody).copy(
                    fontStyle = FontStyle.Italic,
                    textDirection = textDir
                ),
                textColor = textColor.copy(alpha = 0.92f),
                codeBackground = codeBackground,
                textAlign = TextAlign.Start,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 10.dp)
            )
        }
    }
}

@Composable
private fun EducationalCodeBlockView(
    block: MarkdownBlock.CodeBlock,
    isDark: Boolean
) {
    val eduType = LocalEducationalTypography.current
    val context = LocalContext.current
    var copied by remember(block.code) { mutableStateOf(false) }

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800L)
            copied = false
        }
    }

    val containerBg = if (isDark) Color(0xFF0E1520) else Color(0xFFF6F8FA)
    val headerBg = if (isDark) Color(0xFF16202E) else Color(0xFFEEF2F6)
    val borderColor = MaterialTheme.colorScheme.outline
    val plainCodeColor = if (isDark) Color(0xFFE2E8F0) else Color(0xFF1E293B)
    val label = remember(block.language) { CodeSyntaxHighlighter.formatLanguageLabel(block.language) }
    val highlightedCode = remember(block.code, block.language, isDark, plainCodeColor) {
        CodeSyntaxHighlighter.buildHighlightedCode(
            code = block.code,
            language = block.language,
            isDarkTheme = isDark,
            plainColor = plainCodeColor
        )
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            color = containerBg,
            border = BorderStroke(1.dp, borderColor),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Language + Copy header bar
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(headerBg)
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = label,
                        style = eduType.calloutLabel.copy(
                            fontFamily = FontFamily.Monospace,
                            letterSpacing = 0.2.sp
                        ),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .clickable {
                                val manager =
                                    context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                manager?.setPrimaryClip(ClipData.newPlainText("Code", block.code))
                                copied = true
                            }
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        if (copied) {
                            Icon(
                                imageVector = Icons.Outlined.Check,
                                contentDescription = "Copied",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(14.dp)
                            )
                        } else {
                            Icon(
                                painter = painterResource(R.drawable.ic_copy),
                                contentDescription = "Copy code",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(14.dp)
                            )
                        }
                        Text(
                            text = if (copied) "Copied" else "Copy",
                            style = eduType.calloutLabel.copy(letterSpacing = 0.sp),
                            color = if (copied) {
                                MaterialTheme.colorScheme.primary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            }
                        )
                    }
                }

                HorizontalDivider(thickness = 1.dp, color = borderColor.copy(alpha = 0.7f))

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 14.dp, vertical = 12.dp)
                ) {
                    Text(
                        text = highlightedCode,
                        style = eduType.code.copy(textDirection = TextDirection.Ltr)
                    )
                }
            }
        }
    }
}

/**
 * Plain directional message text for user bubbles:
 * detects Urdu/Arabic vs English per paragraph so multilingual user messages align cleanly.
 */
@Composable
fun DirectionalPlainMessageText(
    text: String,
    textColor: Color,
    modifier: Modifier = Modifier
) {
    val paragraphs = remember(text) { text.split("\n") }
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        paragraphs.forEach { paragraph ->
            val direction = remember(paragraph) {
                TextDirectionUtils.detectDirection(paragraph)
            }
            val textDir = if (direction == DetectedTextDirection.RTL) {
                TextDirection.Rtl
            } else {
                TextDirection.Ltr
            }
            CompositionLocalProvider(
                LocalLayoutDirection provides direction.toLayoutDirection()
            ) {
                Text(
                    text = paragraph,
                    style = MaterialTheme.typography.bodyLarge.copy(textDirection = textDir),
                    textAlign = TextAlign.Start,
                    color = textColor
                )
            }
        }
    }
}

@Composable
private fun MarkdownTableView(
    table: MarkdownBlock.TableBlock,
    textColor: Color,
    codeBackground: Color
) {
    val eduType = LocalEducationalTypography.current
    val columnCount = maxOf(
        table.headers.size,
        table.rows.maxOfOrNull { it.size } ?: 0
    ).coerceAtLeast(1)

    val columnWidths = remember(table) {
        (0 until columnCount).map { col ->
            val headerLen = table.headers.getOrNull(col)?.length ?: 0
            val maxCellLen = table.rows.maxOfOrNull { it.getOrNull(col)?.length ?: 0 } ?: 0
            val longest = maxOf(headerLen, maxCellLen)
            when {
                longest <= 10 -> 108.dp
                longest <= 20 -> 144.dp
                longest <= 34 -> 182.dp
                else -> 216.dp
            }
        }
    }

    val borderColor = MaterialTheme.colorScheme.outline
    val headerBg = if (table.isMinimalDataTable) {
        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.8f)
    } else {
        MaterialTheme.colorScheme.primary
    }
    val headerTextColor = if (table.isMinimalDataTable) {
        MaterialTheme.colorScheme.onSurface
    } else {
        MaterialTheme.colorScheme.onPrimary
    }
    val altRowBg = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)

    // Detect overall table direction from headers and sample cells
    val tableTextSample = remember(table) {
        (table.headers + table.rows.take(3).flatten()).joinToString(" ")
    }
    val tableDirection = remember(tableTextSample) {
        MathLatexParser.detectDirectionIgnoringMath(tableTextSample)
    }

    CompositionLocalProvider(LocalLayoutDirection provides tableDirection.toLayoutDirection()) {
        Surface(
            shape = RoundedCornerShape(12.dp),
            border = BorderStroke(1.dp, borderColor),
            color = MaterialTheme.colorScheme.surface,
            modifier = Modifier.fillMaxWidth()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
            ) {
                Column {
                    // Header row
                    Row(
                        modifier = Modifier
                            .background(headerBg)
                            .height(IntrinsicSize.Min)
                    ) {
                        for (col in 0 until columnCount) {
                            val headerCell = table.headers.getOrNull(col).orEmpty()
                            val cellDir = MathLatexParser.detectDirectionIgnoringMath(headerCell)
                            val colAlign = table.alignments.getOrNull(col) ?: TableColumnAlign.AUTO
                            Box(
                                modifier = Modifier
                                    .width(columnWidths[col])
                                    .fillMaxHeight()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                contentAlignment = colAlign.toBoxAlignment()
                            ) {
                                CompositionLocalProvider(
                                    LocalLayoutDirection provides cellDir.toLayoutDirection()
                                ) {
                                    MathAwareInlineMarkdownText(
                                        text = headerCell,
                                        style = eduType.tableHeader.copy(
                                            textDirection = if (cellDir == DetectedTextDirection.RTL) {
                                                TextDirection.Rtl
                                            } else {
                                                TextDirection.Ltr
                                            }
                                        ),
                                        textColor = headerTextColor,
                                        codeBackground = headerTextColor.copy(alpha = 0.16f),
                                        textAlign = colAlign.toTextAlign(),
                                        modifier = Modifier.fillMaxWidth()
                                    )
                                }
                            }
                            if (col < columnCount - 1) {
                                Box(
                                    modifier = Modifier
                                        .width(1.dp)
                                        .fillMaxHeight()
                                        .background(
                                            if (table.isMinimalDataTable) {
                                                borderColor
                                            } else {
                                                headerTextColor.copy(alpha = 0.22f)
                                            }
                                        )
                                )
                            }
                        }
                    }

                    HorizontalDivider(color = borderColor)

                    // Body rows
                    table.rows.forEachIndexed { rowIdx, rowCells ->
                        Row(
                            modifier = Modifier
                                .background(if (rowIdx % 2 == 1) altRowBg else Color.Transparent)
                                .height(IntrinsicSize.Min)
                        ) {
                            for (col in 0 until columnCount) {
                                val cellText = rowCells.getOrNull(col).orEmpty()
                                val cellDir = MathLatexParser.detectDirectionIgnoringMath(cellText)
                                val colAlign = table.alignments.getOrNull(col) ?: TableColumnAlign.AUTO
                                Box(
                                    modifier = Modifier
                                        .width(columnWidths[col])
                                        .fillMaxHeight()
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    contentAlignment = colAlign.toBoxAlignment()
                                ) {
                                    CompositionLocalProvider(
                                        LocalLayoutDirection provides cellDir.toLayoutDirection()
                                    ) {
                                        MathAwareInlineMarkdownText(
                                            text = cellText,
                                            style = eduType.tableCell.copy(
                                                textDirection = if (cellDir == DetectedTextDirection.RTL) {
                                                    TextDirection.Rtl
                                                } else {
                                                    TextDirection.Ltr
                                                }
                                            ),
                                            textColor = textColor,
                                            codeBackground = codeBackground,
                                            textAlign = colAlign.toTextAlign(),
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                    }
                                }
                                if (col < columnCount - 1) {
                                    Box(
                                        modifier = Modifier
                                            .width(1.dp)
                                            .fillMaxHeight()
                                            .background(borderColor.copy(alpha = 0.7f))
                                    )
                                }
                            }
                        }
                        if (rowIdx < table.rows.lastIndex) {
                            HorizontalDivider(color = borderColor.copy(alpha = 0.7f))
                        }
                    }
                }
            }
        }
    }
}

private fun TableColumnAlign.toTextAlign(): TextAlign = when (this) {
    TableColumnAlign.LEFT -> TextAlign.Left
    TableColumnAlign.CENTER -> TextAlign.Center
    TableColumnAlign.RIGHT -> TextAlign.Right
    TableColumnAlign.AUTO -> TextAlign.Start
}

private fun TableColumnAlign.toBoxAlignment(): Alignment = when (this) {
    TableColumnAlign.LEFT -> Alignment.CenterStart
    TableColumnAlign.CENTER -> Alignment.Center
    TableColumnAlign.RIGHT -> Alignment.CenterEnd
    TableColumnAlign.AUTO -> Alignment.CenterStart
}

private fun DetectedTextDirection.toLayoutDirection(): LayoutDirection = when (this) {
    DetectedTextDirection.RTL -> LayoutDirection.Rtl
    DetectedTextDirection.LTR -> LayoutDirection.Ltr
}

// ── Phase 10 Block Parser ────────────────────────────────────────────────────────

private val headingRegex = Regex("""^(#{1,6})\s+(.+?)\s*#*\s*$""")
private val horizontalRuleRegex = Regex("""^([-*_])\1{2,}$""")
private val setextH1Regex = Regex("""^={3,}$""")
private val setextH2Regex = Regex("""^-{3,}$""")
private val bulletLineRegex = Regex("""^(\s*)[-*•]\s+(.+)$""")
private val orderedLineRegex = Regex("""^(\s*)(\d+[.)])\s+(.+)$""")

private val definitionPrefixRegex = Regex(
    """^(?:\*\*|__)?(Definition|Key\s+Definition|Term|تعریف|التعريف)(?:\*\*|__)?(?:\s*[:—–-]\s*|\s+of\s+)(?:\*\*|__)?\s*(.+)$""",
    RegexOption.IGNORE_CASE
)

private val exampleHeaderRegex = Regex(
    """^(?:#{2,4}\s+)?(?:\*\*|__)?((?:Worked\s+)?Example(?:\s+\d+)?|مثال(?:\s+\d+)?)(?:\*\*|__)?(?:\s*[:—–-]\s*(?:\*\*|__)?\s*(.*?))?(?:\*\*|__)?\s*$""",
    RegexOption.IGNORE_CASE
)

private val exampleSolutionRegex = Regex(
    """^(?:\*\*|__)?(Solution|Working|Explanation|حل)(?:\*\*|__)?\s*[:—–-]?\s*(?:\*\*|__)?\s*(.*)$""",
    RegexOption.IGNORE_CASE
)

private val exampleAnswerRegex = Regex(
    """^(?:\*\*|__)?(Final\s+Answer|Answer|Result|جواب)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.+)$""",
    RegexOption.IGNORE_CASE
)

private val stepLineRegex = Regex(
    """^(?:#{3,4}\s+)?(?:\*\*|__)?(Step|مرحلہ|الخطوة)\s+(\d+)(?:\*\*|__)?\s*[:—–.-]?\s*(?:\*\*|__)?\s*(.*)$""",
    RegexOption.IGNORE_CASE
)

private data class CalloutPrefixMatch(
    val variant: CalloutVariant,
    val label: String,
    val remainder: String
)

private fun matchCalloutPrefix(line: String): CalloutPrefixMatch? {
    val trimmed = line.trim()
    val patterns: List<Pair<Regex, Pair<CalloutVariant, String>>> = listOf(
        Regex("""^(?:\*\*|__)?(Important(?:\s+Note)?|Key\s+Point|Remember|Note|اہم\s+نکتہ|ملاحظة)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.+)$""", RegexOption.IGNORE_CASE)
            to (CalloutVariant.IMPORTANT to "Important"),
        Regex("""^(?:\*\*|__)?(Learning\s+Tip|Study\s+Tip|Pro\s+Tip|Tip|Hint|ٹپ|نصيحة)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.+)$""", RegexOption.IGNORE_CASE)
            to (CalloutVariant.TIP to "Learning Tip"),
        Regex("""^(?:\*\*|__)?(Common\s+Mistake|Warning|Caution|Watch\s+Out|Avoid|انتباہ|تحذير)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.+)$""", RegexOption.IGNORE_CASE)
            to (CalloutVariant.WARNING to "Common Mistake"),
        Regex("""^(?:\*\*|__)?(Summary|Conclusion|Key\s+Takeaways?|Quick\s+Review|In\s+Summary|خلاصہ|الخلاصة)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s*(.*)$""", RegexOption.IGNORE_CASE)
            to (CalloutVariant.SUMMARY to "Summary")
    )

    for ((regex, meta) in patterns) {
        val m = regex.matchEntire(trimmed) ?: continue
        val rawLabel = m.groupValues[1].trim()
        val body = m.groupValues[2].trim()
        val cleanLabel = rawLabel.replaceFirstChar { it.uppercase() }
        return CalloutPrefixMatch(
            variant = meta.first,
            label = cleanLabel.ifBlank { meta.second },
            remainder = body
        )
    }
    return null
}

private fun parseDefinitionFromLine(trimmed: String): MarkdownBlock.DefinitionBlock? {
    val m = definitionPrefixRegex.matchEntire(trimmed) ?: return null
    val kicker = m.groupValues[1].trim()
    val rest = m.groupValues[2].trim()
    // Check for `**Term:** body`, `Term:** body`, or `Term: body`
    val termSplit = Regex("""^(?:\*\*|__)?([^:*_\n]{2,60}?)(?:\*\*|__)?\s*[:—–-]\s*(?:\*\*|__)?\s+(.+)$""").matchEntire(rest)
    return if (termSplit != null) {
        val term = termSplit.groupValues[1].trim().trim('*', '_')
        val body = termSplit.groupValues[2].trim()
        MarkdownBlock.DefinitionBlock(
            kicker = kicker,
            term = term,
            body = body,
            direction = MathLatexParser.detectDirectionIgnoringMath("$term $body")
        )
    } else {
        val cleanBody = rest.removePrefix("**").removePrefix("__").removeSuffix("**").removeSuffix("__").trim()
        MarkdownBlock.DefinitionBlock(
            kicker = kicker,
            term = "",
            body = cleanBody,
            direction = MathLatexParser.detectDirectionIgnoringMath(cleanBody)
        )
    }
}

private fun parseStandaloneTermDefinition(
    lines: List<String>,
    index: Int
): Pair<MarkdownBlock.DefinitionBlock, Int>? {
    if (index + 1 >= lines.size) return null
    val first = lines[index].trim()
    val boldTermMatch = Regex("""^\*\*([^*\n]{2,48})\*\*:?$""").matchEntire(first) ?: return null
    val term = boldTermMatch.groupValues[1].trim()
    // Exclude headings that look like structural labels (Example, Step, Note, Warning, etc.)
    if (exampleHeaderRegex.matches(first) || stepLineRegex.matches(first) || matchCalloutPrefix("$term: x") != null) {
        return null
    }
    val next = lines[index + 1].trim()
    if (next.isBlank()) return null
    val lowerTerm = term.lowercase()
    val lowerNext = next.lowercase()
    val looksDefinitional = (lowerNext.startsWith(lowerTerm) || lowerNext.startsWith("a $lowerTerm") || lowerNext.startsWith("an $lowerTerm") || lowerNext.startsWith("the $lowerTerm")) &&
        Regex("""\b(is|are|refers to|means|represents|describes)\b""").containsMatchIn(lowerNext)
    if (!looksDefinitional) return null

    return MarkdownBlock.DefinitionBlock(
        kicker = "Definition",
        term = term,
        body = next,
        direction = MathLatexParser.detectDirectionIgnoringMath("$term $next")
    ) to (index + 2)
}

internal fun parseMarkdownBlocks(input: String, isStreaming: Boolean = false): List<MarkdownBlock> {
    val sanitizedInput = AiResponseVisualSanitizer.sanitize(input, isStreaming)
    val lines = sanitizedInput.replace("\r\n", "\n").split("\n")
    val blocks = mutableListOf<MarkdownBlock>()
    var i = 0

    while (i < lines.size) {
        val rawLine = lines[i]
        val trimmed = rawLine.trim()

        if (trimmed.isEmpty()) {
            i++
            continue
        }

        // 1. Fenced code block OR inline educational visual block (streaming-safe)
        if (trimmed.startsWith("```")) {
            val language = trimmed.removePrefix("```").trim()
            val codeLines = mutableListOf<String>()
            i++
            var foundClose = false
            while (i < lines.size) {
                if (lines[i].trim().startsWith("```")) {
                    foundClose = true
                    i++ // consume closing ```
                    break
                }
                codeLines.add(lines[i])
                i++
            }
            val rawContent = codeLines.joinToString("\n")
            if (EducationalVisualParser.isVisualFenceLanguage(language)) {
                if (!foundClose) {
                    blocks.add(
                        MarkdownBlock.StreamingVisualPlaceholder(
                            titleHint = EducationalVisualParser.extractTitleHint(rawContent)
                        )
                    )
                } else {
                    when (val parsed = EducationalVisualParser.parse(rawContent)) {
                        is VisualParseResult.Valid -> blocks.add(MarkdownBlock.VisualBlock(parsed.spec))
                        is VisualParseResult.Invalid -> blocks.add(
                            MarkdownBlock.InvalidVisualFallback(
                                titleHint = parsed.titleHint,
                                reason = parsed.reason
                            )
                        )
                    }
                }
            } else {
                blocks.add(MarkdownBlock.CodeBlock(language, rawContent))
            }
            continue
        }

        // 2. Display LaTeX block delimited by $$ ... $$ or \[ ... \]
        if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
            val isDoubleDollar = trimmed.startsWith("$$")
            val openDelim = if (isDoubleDollar) "$$" else "\\["
            val closeDelim = if (isDoubleDollar) "$$" else "\\]"

            val afterOpen = trimmed.removePrefix(openDelim)
            val sameLineCloseIdx = afterOpen.indexOf(closeDelim)
            if (sameLineCloseIdx >= 0) {
                val mathContent = afterOpen.substring(0, sameLineCloseIdx).trim()
                val trailingText = afterOpen.substring(sameLineCloseIdx + closeDelim.length).trim()
                if (mathContent.isNotEmpty()) {
                    blocks.add(MarkdownBlock.MathBlock(mathContent))
                }
                if (trailingText.isNotEmpty()) {
                    emitTextWithInlineDisplayMath(trailingText, blocks)
                }
                i++
                continue
            }

            val mathLines = mutableListOf<String>()
            if (afterOpen.isNotBlank()) mathLines.add(afterOpen.trim())
            i++
            var foundClose = false
            var trailingAfterClose = ""
            while (i < lines.size) {
                val cur = lines[i]
                val closeIdx = cur.indexOf(closeDelim)
                if (closeIdx >= 0) {
                    val beforeClose = cur.substring(0, closeIdx).trim()
                    if (beforeClose.isNotEmpty()) mathLines.add(beforeClose)
                    trailingAfterClose = cur.substring(closeIdx + closeDelim.length).trim()
                    foundClose = true
                    i++
                    break
                }
                mathLines.add(cur)
                i++
            }

            val mathContent = mathLines.joinToString("\n").trim()
            if (mathContent.isNotEmpty()) {
                if (foundClose) {
                    blocks.add(MarkdownBlock.MathBlock(mathContent))
                } else {
                    blocks.add(MarkdownBlock.StreamingMathPreview(mathContent))
                }
            }
            if (trailingAfterClose.isNotEmpty()) {
                emitTextWithInlineDisplayMath(trailingAfterClose, blocks)
            }
            continue
        }

        // 3. Markdown Table
        if (isMarkdownTableStart(lines, i)) {
            val headers = splitPipeRow(lines[i])
            val alignments = parseTableAlignments(lines[i + 1])
            i += 2
            val rows = mutableListOf<List<String>>()
            while (i < lines.size && lines[i].contains("|") && lines[i].trim().isNotEmpty()) {
                rows.add(splitPipeRow(lines[i]))
                i++
            }
            val isMinimal = headers.size == 2 &&
                rows.size <= 6 &&
                headers.all { it.length <= 22 } &&
                rows.flatten().all { it.length <= 28 }
            blocks.add(
                MarkdownBlock.TableBlock(
                    headers = headers,
                    rows = rows,
                    isMinimalDataTable = isMinimal,
                    alignments = alignments
                )
            )
            continue
        }

        // 4. Worked Example block (e.g. "**Example:** ...", followed by Problem / Solution / Answer)
        val exampleMatch = exampleHeaderRegex.matchEntire(trimmed)
        if (exampleMatch != null && hasWorkedExampleFollowUp(lines, i)) {
            val (exampleBlock, nextIndex) = parseWorkedExampleBlock(lines, i, exampleMatch)
            blocks.add(exampleBlock)
            i = nextIndex
            continue
        }

        // 5. Sequential Step-by-Step block (only grouped when >= 2 sequential steps)
        if (stepLineRegex.matches(trimmed) && hasMultipleSequentialSteps(lines, i)) {
            val (stepsBlock, nextIndex) = parseSequentialStepsBlock(lines, i)
            blocks.add(stepsBlock)
            i = nextIndex
            continue
        }

        // 6. Blockquote (`> ...`) — preserves `MarkdownBlock.BlockQuote` type and attaches semantic callout metadata if present
        if (trimmed.startsWith(">")) {
            val quoteLines = mutableListOf<String>()
            while (i < lines.size && lines[i].trim().startsWith(">")) {
                quoteLines.add(lines[i].trim().removePrefix(">").trim())
                i++
            }
            val quoteText = quoteLines.joinToString("\n").trim()
            if (quoteText.isNotEmpty()) {
                val firstLine = quoteLines.firstOrNull().orEmpty()
                val callout = matchCalloutPrefix(firstLine)
                if (callout != null) {
                    val remaining = listOf(callout.remainder)
                        .plus(quoteLines.drop(1))
                        .filter { it.isNotBlank() }
                        .joinToString("\n")
                    blocks.add(
                        MarkdownBlock.BlockQuote(
                            text = remaining.ifBlank { quoteText },
                            direction = MathLatexParser.detectDirectionIgnoringMath(quoteText),
                            calloutVariant = callout.variant,
                            calloutLabel = callout.label
                        )
                    )
                } else {
                    blocks.add(
                        MarkdownBlock.BlockQuote(
                            text = quoteText,
                            direction = MathLatexParser.detectDirectionIgnoringMath(quoteText)
                        )
                    )
                }
            }
            continue
        }

        // 7. Horizontal rule
        if (horizontalRuleRegex.matches(trimmed)) {
            blocks.add(MarkdownBlock.HorizontalRule)
            i++
            continue
        }

        // 8. ATX Headings (# through ######, clamped to 1..4, stripping trailing #)
        val headingMatch = headingRegex.matchEntire(trimmed)
        if (headingMatch != null) {
            val level = headingMatch.groupValues[1].length.coerceIn(1, 4)
            val headingText = headingMatch.groupValues[2].trim()
            blocks.add(
                MarkdownBlock.Heading(
                    level = level,
                    text = headingText,
                    direction = MathLatexParser.detectDirectionIgnoringMath(headingText)
                )
            )
            i++
            continue
        }

        // 9. Setext Heading (`Title\n===` or `Title\n---`)
        if (i + 1 < lines.size &&
            !trimmed.startsWith("-") &&
            !trimmed.startsWith("*") &&
            !trimmed.contains("|") &&
            (setextH1Regex.matches(lines[i + 1].trim()) || setextH2Regex.matches(lines[i + 1].trim()))
        ) {
            val level = if (setextH1Regex.matches(lines[i + 1].trim())) 1 else 2
            blocks.add(
                MarkdownBlock.Heading(
                    level = level,
                    text = trimmed,
                    direction = MathLatexParser.detectDirectionIgnoringMath(trimmed)
                )
            )
            i += 2
            continue
        }

        // 10. Definition block (`Definition: ...` or standalone `**Term**\nTerm is ...`)
        val inlineDef = parseDefinitionFromLine(trimmed)
        if (inlineDef != null) {
            blocks.add(inlineDef)
            i++
            continue
        }
        val standaloneDef = parseStandaloneTermDefinition(lines, i)
        if (standaloneDef != null) {
            blocks.add(standaloneDef.first)
            i = standaloneDef.second
            continue
        }

        // 11. Standalone Semantic Callout (`**Important:** ...`, `**Tip:** ...`, `**Warning:** ...`, `**Summary:** ...`)
        val calloutMatch = matchCalloutPrefix(trimmed)
        if (calloutMatch != null) {
            val isSummaryWithFollowingBullets = calloutMatch.variant == CalloutVariant.SUMMARY
            var body = calloutMatch.remainder
            var nextIdx = i + 1
            val summaryList = mutableListOf<ListItemNode>()

            if (isSummaryWithFollowingBullets) {
                while (nextIdx < lines.size && lines[nextIdx].trim().isEmpty()) {
                    nextIdx++
                }
                if (nextIdx < lines.size && bulletLineRegex.matches(lines[nextIdx])) {
                    val (parsedList, afterListIdx) = parseListBlock(lines, nextIdx, ordered = false)
                    summaryList.addAll(parsedList)
                    nextIdx = afterListIdx
                } else if (body.isBlank()) {
                    // Nothing followed an empty Summary label — rewind so it doesn't drop lines
                    nextIdx = i + 1
                }
            }

            if (body.isNotBlank() || summaryList.isNotEmpty()) {
                val dirSample = listOf(body)
                    .plus(summaryList.map { it.text })
                    .joinToString(" ")
                blocks.add(
                    MarkdownBlock.CalloutBlock(
                        variant = calloutMatch.variant,
                        label = calloutMatch.label,
                        body = body,
                        listItems = summaryList,
                        direction = MathLatexParser.detectDirectionIgnoringMath(dirSample)
                    )
                )
                i = nextIdx
                continue
            }
        }

        // 12. Structured Bullet List (with 1-level nesting + single-item normalization)
        if (bulletLineRegex.matches(rawLine)) {
            val (items, nextIdx) = parseListBlock(lines, i, ordered = false)
            if (items.size == 1 && items[0].subItems.isEmpty()) {
                // Single-item bullet normalization: render as clean paragraph
                emitTextWithInlineDisplayMath(items[0].text, blocks)
            } else if (items.isNotEmpty()) {
                val sample = items.joinToString(" ") { it.text }
                blocks.add(
                    MarkdownBlock.ListBlock(
                        ordered = false,
                        items = items,
                        direction = MathLatexParser.detectDirectionIgnoringMath(sample)
                    )
                )
            }
            i = nextIdx
            continue
        }

        // 13. Structured Ordered List (with 1-level nesting + single-item normalization)
        if (orderedLineRegex.matches(rawLine)) {
            val (items, nextIdx) = parseListBlock(lines, i, ordered = true)
            if (items.size == 1 && items[0].subItems.isEmpty()) {
                emitTextWithInlineDisplayMath(items[0].text, blocks)
            } else if (items.isNotEmpty()) {
                val sample = items.joinToString(" ") { it.text }
                blocks.add(
                    MarkdownBlock.ListBlock(
                        ordered = true,
                        items = items,
                        direction = MathLatexParser.detectDirectionIgnoringMath(sample)
                    )
                )
            }
            i = nextIdx
            continue
        }

        // 14. Standard paragraph line (promotes any embedded `\[ ... \]` or `$$ ... $$` to MathBlock)
        emitTextWithInlineDisplayMath(trimmed, blocks)
        i++
    }

    return if (blocks.isEmpty() && input.isNotBlank()) {
        listOf(
            MarkdownBlock.Paragraph(
                input,
                MathLatexParser.detectDirectionIgnoringMath(input)
            )
        )
    } else {
        blocks
    }
}

private fun parseListBlock(
    lines: List<String>,
    startIndex: Int,
    ordered: Boolean
): Pair<List<ListItemNode>, Int> {
    val items = mutableListOf<ListItemNode>()
    var i = startIndex
    val topRegex = if (ordered) orderedLineRegex else bulletLineRegex

    while (i < lines.size) {
        val raw = lines[i]
        if (raw.trim().isEmpty()) {
            // Peek ahead to see if another list item continues immediately after a blank line
            val nextNonEmpty = ((i + 1) until lines.size).firstOrNull { lines[it].trim().isNotEmpty() }
            if (nextNonEmpty != null && topRegex.matches(lines[nextNonEmpty]) && leadingIndent(lines[nextNonEmpty]) == 0) {
                i = nextNonEmpty
                continue
            }
            break
        }

        val indent = leadingIndent(raw)
        if (indent >= 2 && items.isNotEmpty()) {
            val subBullet = bulletLineRegex.matchEntire(raw)
            val subOrdered = orderedLineRegex.matchEntire(raw)
            val subText = when {
                subBullet != null -> subBullet.groupValues[2].trim()
                subOrdered != null -> subOrdered.groupValues[3].trim()
                else -> null
            }
            if (subText != null) {
                val last = items.removeAt(items.lastIndex)
                items.add(last.copy(subItems = last.subItems + subText))
                i++
                continue
            }
        }

        val match = topRegex.matchEntire(raw) ?: break
        if (indent >= 2) break

        if (ordered) {
            val marker = match.groupValues[2].trim()
            val text = match.groupValues[3].trim()
            items.add(
                ListItemNode(
                    text = text,
                    marker = marker,
                    direction = MathLatexParser.detectDirectionIgnoringMath(text)
                )
            )
        } else {
            val text = match.groupValues[2].trim()
            items.add(
                ListItemNode(
                    text = text,
                    marker = null,
                    direction = MathLatexParser.detectDirectionIgnoringMath(text)
                )
            )
        }
        i++
    }

    return items to i
}

private fun leadingIndent(line: String): Int {
    var count = 0
    for (ch in line) {
        when (ch) {
            ' ' -> count++
            '\t' -> count += 2
            else -> break
        }
    }
    return count
}

private fun hasWorkedExampleFollowUp(lines: List<String>, startIndex: Int): Boolean {
    val maxLookahead = minOf(lines.size, startIndex + 12)
    for (j in (startIndex + 1) until maxLookahead) {
        val t = lines[j].trim()
        if (t.isEmpty()) continue
        if (headingRegex.matches(t) && !exampleHeaderRegex.matches(t)) return false
        if (exampleSolutionRegex.matches(t) || exampleAnswerRegex.matches(t)) return true
    }
    return false
}

private fun parseWorkedExampleBlock(
    lines: List<String>,
    startIndex: Int,
    headerMatch: MatchResult
): Pair<MarkdownBlock.ExampleBlock, Int> {
    val baseTitle = headerMatch.groupValues[1].trim().replaceFirstChar { it.uppercase() }
    val inlineProblem = headerMatch.groupValues[2].trim().trim('*', '_')

    val sections = mutableListOf<ExampleSectionNode>()
    var currentKind = ExampleSectionKind.PROBLEM
    var currentLabel = "Problem"
    val currentLines = mutableListOf<String>()
    if (inlineProblem.isNotBlank()) {
        currentLines.add(inlineProblem)
    }

    fun flushSection() {
        val raw = currentLines.joinToString("\n").trim()
        if (raw.isNotEmpty()) {
            sections.add(
                ExampleSectionNode(
                    label = currentLabel,
                    kind = currentKind,
                    blocks = parseMarkdownBlocks(raw)
                )
            )
        }
        currentLines.clear()
    }

    var i = startIndex + 1
    var insideFence = false
    var insideMath = false

    while (i < lines.size) {
        val raw = lines[i]
        val trimmed = raw.trim()

        if (trimmed.startsWith("```")) {
            insideFence = !insideFence
            currentLines.add(raw)
            i++
            continue
        }
        if (!insideFence && (trimmed == "$$" || trimmed == "\\[" || trimmed == "\\]")) {
            insideMath = !insideMath
            currentLines.add(raw)
            i++
            continue
        }

        if (!insideFence && !insideMath) {
            // Stop at a new top-level heading, horizontal rule, another example, or callout
            if (headingRegex.matches(trimmed) || horizontalRuleRegex.matches(trimmed)) break
            if (exampleHeaderRegex.matches(trimmed)) break
            if (matchCalloutPrefix(trimmed) != null && currentKind != ExampleSectionKind.PROBLEM) break

            val solMatch = exampleSolutionRegex.matchEntire(trimmed)
            if (solMatch != null) {
                flushSection()
                currentKind = ExampleSectionKind.SOLUTION
                currentLabel = solMatch.groupValues[1].trim().replaceFirstChar { it.uppercase() }
                val rest = solMatch.groupValues[2].trim()
                if (rest.isNotBlank()) currentLines.add(rest)
                i++
                continue
            }

            val ansMatch = exampleAnswerRegex.matchEntire(trimmed)
            if (ansMatch != null) {
                flushSection()
                currentKind = ExampleSectionKind.ANSWER
                currentLabel = ansMatch.groupValues[1].trim().replaceFirstChar { it.uppercase() }
                val rest = ansMatch.groupValues[2].trim()
                if (rest.isNotBlank()) currentLines.add(rest)
                flushSection()
                i++
                break
            }
        }

        currentLines.add(raw)
        i++
    }
    flushSection()

    val dirSample = sections.flatMap { sec ->
        sec.blocks.mapNotNull { blk ->
            when (blk) {
                is MarkdownBlock.Paragraph -> blk.text
                is MarkdownBlock.Heading -> blk.text
                else -> null
            }
        }
    }.joinToString(" ")

    return MarkdownBlock.ExampleBlock(
        title = baseTitle,
        sections = sections,
        direction = MathLatexParser.detectDirectionIgnoringMath(dirSample.ifBlank { baseTitle })
    ) to i
}

private fun hasMultipleSequentialSteps(lines: List<String>, startIndex: Int): Boolean {
    var stepCount = 0
    var i = startIndex
    var insideFence = false
    var insideMath = false

    while (i < lines.size) {
        val trimmed = lines[i].trim()
        if (trimmed.startsWith("```")) {
            insideFence = !insideFence
            i++
            continue
        }
        if (!insideFence && (trimmed == "$$" || trimmed == "\\[" || trimmed == "\\]")) {
            insideMath = !insideMath
            i++
            continue
        }
        if (!insideFence && !insideMath) {
            if (stepLineRegex.matches(trimmed)) {
                stepCount++
                if (stepCount >= 2) return true
            } else if (headingRegex.matches(trimmed) || horizontalRuleRegex.matches(trimmed)) {
                break
            }
        }
        i++
    }
    return false
}

private fun parseSequentialStepsBlock(
    lines: List<String>,
    startIndex: Int
): Pair<MarkdownBlock.StepsBlock, Int> {
    val steps = mutableListOf<StepItemNode>()
    var i = startIndex
    var insideFence = false
    var insideMath = false

    var activeNum = 0
    var activeLabel = ""
    var activeTitle = ""
    val bodyLines = mutableListOf<String>()

    fun flushStep() {
        if (activeNum == 0) return
        val rawBody = bodyLines.joinToString("\n").trim()
        val parsedBody = if (rawBody.isNotEmpty()) parseMarkdownBlocks(rawBody) else emptyList()
        steps.add(
            StepItemNode(
                number = activeNum,
                label = activeLabel,
                title = activeTitle,
                bodyBlocks = parsedBody,
                direction = MathLatexParser.detectDirectionIgnoringMath("$activeTitle $rawBody")
            )
        )
        bodyLines.clear()
    }

    while (i < lines.size) {
        val raw = lines[i]
        val trimmed = raw.trim()

        if (trimmed.startsWith("```")) {
            insideFence = !insideFence
            bodyLines.add(raw)
            i++
            continue
        }
        if (!insideFence && (trimmed == "$$" || trimmed == "\\[" || trimmed == "\\]")) {
            insideMath = !insideMath
            bodyLines.add(raw)
            i++
            continue
        }

        if (!insideFence && !insideMath) {
            val match = stepLineRegex.matchEntire(trimmed)
            if (match != null) {
                flushStep()
                val word = match.groupValues[1].trim()
                val num = match.groupValues[2].toIntOrNull() ?: (steps.size + 1)
                var rest = match.groupValues[3].trim()
                // Strip unbalanced trailing bold if opening `**` wrapped `Step 1:`
                if (rest.startsWith("**") && !rest.drop(2).contains("**")) {
                    rest = rest.removePrefix("**").trim()
                }
                rest = rest.removeSuffix("**").removeSuffix("__").trim()
                activeNum = num
                activeLabel = "$word $num"
                activeTitle = rest
                i++
                continue
            }

            if (headingRegex.matches(trimmed) ||
                horizontalRuleRegex.matches(trimmed) ||
                matchCalloutPrefix(trimmed) != null ||
                exampleHeaderRegex.matches(trimmed)
            ) {
                break
            }
        }

        bodyLines.add(raw)
        i++
    }
    flushStep()

    val dirSample = steps.joinToString(" ") { it.title }
    return MarkdownBlock.StepsBlock(
        items = steps,
        direction = MathLatexParser.detectDirectionIgnoringMath(dirSample)
    ) to i
}

/**
 * Splits a paragraph line that contains embedded display math (`\[ ... \]` or `$$ ... $$`)
 * into clean `Paragraph` + `MathBlock` blocks while preserving inline code spans.
 */
private fun emitTextWithInlineDisplayMath(
    line: String,
    out: MutableList<MarkdownBlock>
) {
    val parts = MathLatexParser.splitLineDisplayMath(line)
    parts.forEach { part ->
        when (part) {
            is LineMathPart.DisplayMath -> {
                if (part.latex.isNotBlank()) {
                    out.add(MarkdownBlock.MathBlock(part.latex))
                }
            }

            is LineMathPart.Text -> {
                val cleaned = part.value.trim()
                if (cleaned.isNotEmpty()) {
                    out.add(
                        MarkdownBlock.Paragraph(
                            text = cleaned,
                            direction = MathLatexParser.detectDirectionIgnoringMath(cleaned)
                        )
                    )
                }
            }
        }
    }
}

private fun isMarkdownTableStart(lines: List<String>, index: Int): Boolean {
    if (index + 1 >= lines.size) return false
    val header = lines[index].trim()
    val sep = lines[index + 1].trim()
    if (!header.contains("|") || !sep.contains("|")) return false
    val cells = splitPipeRow(sep)
    return cells.isNotEmpty() && cells.all { Regex("^:?-{2,}:?$").matches(it.trim()) }
}

private fun parseTableAlignments(separatorLine: String): List<TableColumnAlign> {
    return splitPipeRow(separatorLine).map { cell ->
        val t = cell.trim()
        val left = t.startsWith(":")
        val right = t.endsWith(":")
        when {
            left && right -> TableColumnAlign.CENTER
            right -> TableColumnAlign.RIGHT
            left -> TableColumnAlign.LEFT
            else -> TableColumnAlign.AUTO
        }
    }
}

private fun splitPipeRow(line: String): List<String> {
    val trimmed = line.trim().removePrefix("|").removeSuffix("|")
    return trimmed.split(Regex("(?<!\\\\)\\|")).map {
        it.replace("\\|", "|").trim()
    }
}

// ── Safe URL Allowlist & Inline Markdown Formatter ──────────────────────────────

internal fun sanitizeHrefUrl(rawUrl: String): String? {
    val trimmed = rawUrl.trim()
    if (trimmed.isEmpty()) return null
    // Reject whitespace or control characters in URLs
    if (trimmed.any { it.isISOControl() }) return null
    val lower = trimmed.lowercase()
    return when {
        lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:") -> trimmed
        else -> null
    }
}

internal fun buildInlineStyledText(
    text: String,
    inlineCodeBg: Color,
    applyMathFallback: Boolean = true,
    linkColor: Color? = null
): AnnotatedString {
    val normalized = if (applyMathFallback) normalizeInlineLatex(text) else text
    return buildAnnotatedString {
        appendInlineMarkdown(
            builder = this,
            source = normalized,
            inlineCodeBg = inlineCodeBg,
            linkColor = linkColor,
            depth = 0
        )
    }
}

private fun appendInlineMarkdown(
    builder: AnnotatedString.Builder,
    source: String,
    inlineCodeBg: Color,
    linkColor: Color?,
    depth: Int
) {
    if (depth > 4) {
        builder.append(source)
        return
    }
    var idx = 0
    val len = source.length

    while (idx < len) {
        val ch = source[idx]

        // 1. Escaped Markdown punctuation (\*, \_, \#, \~, \`, \$, \\, \[, \])
        if (ch == '\\' && idx + 1 < len && source[idx + 1] in "\\*_#~`$[]()") {
            builder.append(source[idx + 1])
            idx += 2
            continue
        }

        // 2. Inline code (`...`) — strictly literal, never parses Markdown inside
        if (ch == '`') {
            val end = source.indexOf('`', idx + 1)
            if (end != -1 && end > idx + 1) {
                builder.withStyle(
                    SpanStyle(
                        fontFamily = FontFamily.Monospace,
                        background = inlineCodeBg
                    )
                ) {
                    append(" ${source.substring(idx + 1, end)} ")
                }
                idx = end + 1
                continue
            } else {
                builder.append('`')
                idx++
                continue
            }
        }

        // 3. Safe Markdown links [label](url)
        if (ch == '[') {
            val closeBracket = source.indexOf(']', idx + 1)
            if (closeBracket != -1 && closeBracket + 1 < len && source[closeBracket + 1] == '(') {
                val closeParen = source.indexOf(')', closeBracket + 2)
                if (closeParen != -1) {
                    val label = source.substring(idx + 1, closeBracket)
                    val rawUrl = source.substring(closeBracket + 2, closeParen)
                    val safeUrl = sanitizeHrefUrl(rawUrl)
                    if (safeUrl != null && label.isNotBlank()) {
                        builder.withLink(
                            LinkAnnotation.Url(
                                url = safeUrl,
                                styles = TextLinkStyles(
                                    style = SpanStyle(
                                        color = linkColor ?: Color(0xFF059669),
                                        textDecoration = TextDecoration.Underline,
                                        fontWeight = FontWeight.Medium
                                    )
                                )
                            )
                        ) {
                            appendInlineMarkdown(this, label, inlineCodeBg, linkColor, depth + 1)
                        }
                    } else if (label.isNotBlank()) {
                        // Unsafe scheme (e.g. javascript:, data:) -> render plain label text only
                        appendInlineMarkdown(builder, label, inlineCodeBg, linkColor, depth + 1)
                    }
                    idx = closeParen + 1
                    continue
                }
            }
        }

        // 4. Bold + Italic (***...*** or ___...___)
        if (source.startsWith("***", idx) || source.startsWith("___", idx)) {
            val delim = source.substring(idx, idx + 3)
            val end = source.indexOf(delim, idx + 3)
            if (end != -1 && end > idx + 3) {
                builder.withStyle(SpanStyle(fontWeight = FontWeight.Bold, fontStyle = FontStyle.Italic)) {
                    appendInlineMarkdown(this, source.substring(idx + 3, end), inlineCodeBg, linkColor, depth + 1)
                }
                idx = end + 3
                continue
            }
        }

        // 5. Bold (**...** or __...__)
        if (source.startsWith("**", idx) || source.startsWith("__", idx)) {
            val delim = source.substring(idx, idx + 2)
            val prevIsWord = idx > 0 && source[idx - 1].isLetterOrDigit()
            val end = source.indexOf(delim, idx + 2)
            if (end != -1 && end > idx + 2 && !(delim == "__" && prevIsWord)) {
                builder.withStyle(SpanStyle(fontWeight = FontWeight.Bold)) {
                    appendInlineMarkdown(this, source.substring(idx + 2, end), inlineCodeBg, linkColor, depth + 1)
                }
                idx = end + 2
                continue
            }
        }

        // 6. Strikethrough (~~...~~)
        if (source.startsWith("~~", idx)) {
            val end = source.indexOf("~~", idx + 2)
            if (end != -1 && end > idx + 2) {
                builder.withStyle(SpanStyle(textDecoration = TextDecoration.LineThrough)) {
                    appendInlineMarkdown(this, source.substring(idx + 2, end), inlineCodeBg, linkColor, depth + 1)
                }
                idx = end + 2
                continue
            }
        }

        // 7. HTML underline (<u>...</u>)
        if (source.startsWith("<u>", idx, ignoreCase = true)) {
            val end = source.indexOf("</u>", idx + 3, ignoreCase = true)
            if (end != -1) {
                builder.withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) {
                    appendInlineMarkdown(this, source.substring(idx + 3, end), inlineCodeBg, linkColor, depth + 1)
                }
                idx = end + 4
                continue
            }
        }

        // 8. Italic (*...*) — avoid eating standalone math/multiplication spaces like `2 * 3` or unclosed `**`
        if (ch == '*' && idx + 1 < len && !source[idx + 1].isWhitespace() && source[idx + 1] != '*') {
            val end = findClosingEmphasis(source, '*', idx + 1)
            if (end != -1 && end > idx + 1) {
                builder.withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                    appendInlineMarkdown(this, source.substring(idx + 1, end), inlineCodeBg, linkColor, depth + 1)
                }
                idx = end + 1
                continue
            }
        }

        // 9. Italic (_..._) — strictly word-boundary safe so `snake_case_var` stays intact
        if (ch == '_' && idx + 1 < len && !source[idx + 1].isWhitespace()) {
            val prevIsWord = idx > 0 && (source[idx - 1].isLetterOrDigit() || source[idx - 1] == '_')
            if (!prevIsWord) {
                val end = findClosingUnderscoreItalic(source, idx + 1)
                if (end != -1 && end > idx + 1) {
                    builder.withStyle(SpanStyle(fontStyle = FontStyle.Italic)) {
                        appendInlineMarkdown(this, source.substring(idx + 1, end), inlineCodeBg, linkColor, depth + 1)
                    }
                    idx = end + 1
                    continue
                }
            }
        }

        builder.append(ch)
        idx++
    }
}

private fun findClosingEmphasis(source: String, marker: Char, startIdx: Int): Int {
    var i = startIdx
    while (i < source.length) {
        if (source[i] == '\\' && i + 1 < source.length) {
            i += 2
            continue
        }
        if (source[i] == marker && !source[i - 1].isWhitespace()) {
            return i
        }
        i++
    }
    return -1
}

private fun findClosingUnderscoreItalic(source: String, startIdx: Int): Int {
    var i = startIdx
    while (i < source.length) {
        if (source[i] == '\\' && i + 1 < source.length) {
            i += 2
            continue
        }
        if (source[i] == '_' && !source[i - 1].isWhitespace()) {
            val nextIsWord = i + 1 < source.length && (source[i + 1].isLetterOrDigit() || source[i + 1] == '_')
            if (!nextIsWord) return i
        }
        i++
    }
    return -1
}

private fun normalizeInlineLatex(text: String): String {
    var result = text
    result = Regex("""\\\((.+?)\\\)""").replace(result) { match ->
        formatLatexMath(match.groupValues[1])
    }
    result = Regex("""\\\[(.+?)\\\]""").replace(result) { match ->
        formatLatexMath(match.groupValues[1])
    }
    result = Regex("""\$([^$\n]+?)\$""").replace(result) { match ->
        formatLatexMath(match.groupValues[1])
    }
    return result
}

internal fun formatLatexMath(expr: String): String {
    var s = expr.trim()

    // Format blackboard-bold sets (\mathbb{R}, \mathbb{N}, \mathbb{Z}, \mathbb{Q}, \mathbb{C})
    val blackboardMap = mapOf(
        "R" to "ℝ",
        "N" to "ℕ",
        "Z" to "ℤ",
        "Q" to "ℚ",
        "C" to "ℂ"
    )
    s = Regex("""\\mathbb\{([A-Za-z])\}""").replace(s) { m ->
        blackboardMap[m.groupValues[1]] ?: m.groupValues[1]
    }

    // Format basic matrix & aligned environments cleanly for fallback text / alt descriptions
    s = Regex("""\\begin\{(?:p|b|v|B|V)?matrix\}([\s\S]*?)\\end\{(?:p|b|v|B|V)?matrix\}""")
        .replace(s) { m ->
            val rows = m.groupValues[1].trim().split("""\\""").map { row ->
                row.split("&").joinToString(", ") { it.trim() }
            }
            "[ ${rows.joinToString(" ; ")} ]"
        }
    s = Regex("""\\begin\{aligned?\}([\s\S]*?)\\end\{aligned?\}""")
        .replace(s) { m ->
            m.groupValues[1].trim()
                .split("""\\""")
                .joinToString("  |  ") { it.replace("&", " ").trim() }
        }

    // Apply up to 2 passes for nested fractions / roots
    repeat(2) {
        s = Regex("""\\d?frac\{([^{}]+)\}\{([^{}]+)\}""").replace(s) { m ->
            "(${m.groupValues[1]})/(${m.groupValues[2]})"
        }
        s = Regex("""\\sqrt\[([^\]]+)\]\{([^{}]+)\}""").replace(s) { m ->
            "${toSuperscript(m.groupValues[1])}√(${m.groupValues[2]})"
        }
        s = Regex("""\\sqrt\{([^{}]+)\}""").replace(s) { m ->
            "√(${m.groupValues[1]})"
        }
        s = Regex("""\\text\{([^{}]+)\}""").replace(s) { m ->
            m.groupValues[1]
        }
        s = Regex("""\\boxed\{([^{}]+)\}""").replace(s) { m ->
            "[ ${m.groupValues[1]} ]"
        }
    }

    s = Regex("""\^\{([^{}]+)\}""").replace(s) { m ->
        val inner = m.groupValues[1]
        if (inner == "\\circ") "°" else toSuperscript(inner)
    }
    s = Regex("""_\{([^{}]+)\}""").replace(s) { m ->
        toSubscript(m.groupValues[1])
    }

    val replacements = listOf(
        "\\qquad" to "  ",
        "\\quad" to " ",
        "\\," to " ",
        "\\;" to " ",
        "\\:" to " ",
        "\\!" to "",
        "\\times" to "×",
        "\\cdot" to "·",
        "\\div" to "÷",
        "\\pm" to "±",
        "\\mp" to "∓",
        "\\leq" to "≤",
        "\\le" to "≤",
        "\\geq" to "≥",
        "\\ge" to "≥",
        "\\neq" to "≠",
        "\\ne" to "≠",
        "\\approx" to "≈",
        "\\equiv" to "≡",
        "\\propto" to "∝",
        "\\infty" to "∞",
        "\\pi" to "π",
        "\\theta" to "θ",
        "\\alpha" to "α",
        "\\beta" to "β",
        "\\gamma" to "γ",
        "\\delta" to "δ",
        "\\lambda" to "λ",
        "\\mu" to "μ",
        "\\sigma" to "σ",
        "\\omega" to "ω",
        "\\phi" to "φ",
        "\\Delta" to "Δ",
        "\\Sigma" to "Σ",
        "\\Omega" to "Ω",
        "\\angle" to "∠",
        "\\triangle" to "△",
        "\\perp" to "⊥",
        "\\parallel" to "∥",
        "\\cong" to "≅",
        "\\sim" to "∼",
        "\\circ" to "°",
        "\\degree" to "°",
        "\\sum" to "∑",
        "\\prod" to "∏",
        "\\int" to "∫",
        "\\partial" to "∂",
        "\\notin" to "∉",
        "\\in" to "∈",
        "\\subseteq" to "⊆",
        "\\subset" to "⊂",
        "\\cup" to "∪",
        "\\cap" to "∩",
        "\\forall" to "∀",
        "\\exists" to "∃",
        "\\rightarrow" to "→",
        "\\to" to "→",
        "\\leftarrow" to "←",
        "\\leftrightarrow" to "↔",
        "\\Rightarrow" to "⇒",
        "\\Leftrightarrow" to "⇔",
        "\\therefore" to "∴",
        "\\because" to "∵",
        "\\sin" to "sin",
        "\\cos" to "cos",
        "\\tan" to "tan",
        "\\log" to "log",
        "\\ln" to "ln",
        "\\lim" to "lim",
        "\\left" to "",
        "\\right" to "",
        "^\\circ" to "°",
        "^0" to "⁰",
        "^1" to "¹",
        "^2" to "²",
        "^3" to "³",
        "^4" to "⁴",
        "^5" to "⁵",
        "^6" to "⁶",
        "^7" to "⁷",
        "^8" to "⁸",
        "^9" to "⁹",
        "^n" to "ⁿ"
    )
    for ((from, to) in replacements) {
        s = s.replace(from, to)
    }
    return s.replace(Regex("""\s{2,}"""), " ").trim()
}

private fun toSuperscript(input: String): String {
    val map = mapOf(
        '0' to '⁰', '1' to '¹', '2' to '²', '3' to '³', '4' to '⁴',
        '5' to '⁵', '6' to '⁶', '7' to '⁷', '8' to '⁸', '9' to '⁹',
        '+' to '⁺', '-' to '⁻', '=' to '⁼', '(' to '⁽', ')' to '⁾', 'n' to 'ⁿ'
    )
    return if (input.all { it in map }) {
        input.map { map[it]!! }.joinToString("")
    } else {
        "^($input)"
    }
}

private fun toSubscript(input: String): String {
    val map = mapOf(
        '0' to '₀', '1' to '₁', '2' to '₂', '3' to '₃', '4' to '₄',
        '5' to '₅', '6' to '₆', '7' to '₇', '8' to '₈', '9' to '₉',
        '+' to '₊', '-' to '₋', '=' to '₌', '(' to '₍', ')' to '₎'
    )
    return if (input.all { it in map }) {
        input.map { map[it]!! }.joinToString("")
    } else {
        "_($input)"
    }
}
