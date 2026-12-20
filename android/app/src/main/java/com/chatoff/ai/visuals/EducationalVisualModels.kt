package com.chatoff.ai.visuals

/**
 * Structured, validated visual specification model for CHATOFF AI's native offline-first
 * Inline Visual Learning Engine.
 *
 * All visual payloads are deterministic and validated before rendering so malformed or
 * incomplete AI data can never crash the chat or export engines.
 */
enum class VisualCategory(val displayLabel: String) {
    MATH_GRAPH("Mathematical Graph"),
    GEOMETRY("Geometry Figure"),
    SCIENCE_DIAGRAM("Science Diagram"),
    ILLUSTRATION("Educational Illustration")
}

data class VisualRenderConfig(
    val aspectRatio: Float = 1.48f,
    val showGrid: Boolean = true,
    val showLegend: Boolean = false,
    val allowExpand: Boolean = true
)

data class EducationalVisualSpec(
    val visualId: String,
    val visualType: String,
    val category: VisualCategory,
    val title: String,
    val description: String = "",
    val accessibilityDescription: String,
    val labels: List<String> = emptyList(),
    val structuredData: VisualPayload,
    val renderConfig: VisualRenderConfig = VisualRenderConfig()
)

sealed interface VisualPayload {

    // ── A. Mathematical Graphs ─────────────────────────────────────────────────

    data class GraphFunctionSeries(
        val expression: String,
        val label: String = expression,
        val colorHex: String? = null
    )

    data class PlottedPoint(
        val x: Double,
        val y: Double,
        val label: String = ""
    )

    data class FunctionGraphPayload(
        val functions: List<GraphFunctionSeries>,
        val xMin: Double = -6.0,
        val xMax: Double = 6.0,
        val yMin: Double = -6.0,
        val yMax: Double = 6.0,
        val xLabel: String = "x",
        val yLabel: String = "y",
        val points: List<PlottedPoint> = emptyList()
    ) : VisualPayload

    data class BarItem(
        val label: String,
        val value: Double,
        val colorHex: String? = null
    )

    data class BarChartPayload(
        val items: List<BarItem>,
        val xLabel: String = "",
        val yLabel: String = "Value",
        val isHistogram: Boolean = false
    ) : VisualPayload

    data class LineSeries(
        val name: String,
        val points: List<PlottedPoint>,
        val colorHex: String? = null
    )

    data class LineChartPayload(
        val series: List<LineSeries>,
        val xLabel: String = "x",
        val yLabel: String = "y"
    ) : VisualPayload

    data class PieSlice(
        val label: String,
        val value: Double,
        val colorHex: String? = null
    )

    data class PieChartPayload(
        val slices: List<PieSlice>
    ) : VisualPayload

    data class NumberLineMarker(
        val value: Double,
        val label: String = "",
        val filled: Boolean = true
    )

    data class NumberLineInterval(
        val start: Double?,
        val end: Double?,
        val startInclusive: Boolean = true,
        val endInclusive: Boolean = true
    )

    data class NumberLinePayload(
        val min: Double = -5.0,
        val max: Double = 5.0,
        val step: Double = 1.0,
        val markers: List<NumberLineMarker> = emptyList(),
        val intervals: List<NumberLineInterval> = emptyList()
    ) : VisualPayload

    // ── B. Geometry Figures ────────────────────────────────────────────────────

    data class GeoPoint(
        val name: String,
        val x: Double,
        val y: Double
    )

    data class GeoSegment(
        val from: String,
        val to: String,
        val label: String = "",
        val dashed: Boolean = false,
        val arrow: Boolean = false
    )

    data class GeoCircle(
        val cx: Double,
        val cy: Double,
        val radius: Double,
        val label: String = ""
    )

    data class GeoAngleMarker(
        val vertex: String,
        val label: String,
        val isRightAngle: Boolean = false
    )

    data class GeometryPayload(
        val figureType: String,
        val sideA: Double? = null,
        val sideB: Double? = null,
        val sideC: Double? = null,
        val radius: Double? = null,
        val height: Double? = null,
        val width: Double? = null,
        val depth: Double? = null,
        val angleDegrees: Double? = null,
        val sideCount: Int? = null,
        val unit: String = "",
        val vertexLabels: List<String> = emptyList(),
        val sideLabels: List<String> = emptyList(),
        val angleLabels: List<String> = emptyList(),
        val points: List<GeoPoint> = emptyList(),
        val segments: List<GeoSegment> = emptyList(),
        val circles: List<GeoCircle> = emptyList(),
        val angles: List<GeoAngleMarker> = emptyList(),
        val showAreaSquares: Boolean = false,
        val showCoordinates: Boolean = false
    ) : VisualPayload

    // ── C. Science Diagrams ────────────────────────────────────────────────────

    data class DiagramNode(
        val id: String,
        val label: String,
        val xFrac: Float,
        val yFrac: Float,
        val subtitle: String = ""
    )

    data class DiagramConnection(
        val fromId: String,
        val toId: String,
        val label: String = "",
        val directed: Boolean = true
    )

    data class ScienceDiagramPayload(
        val diagramKey: String,
        val discipline: String = "science",
        val customLabels: Map<String, String> = emptyMap(),
        val nodes: List<DiagramNode> = emptyList(),
        val connections: List<DiagramConnection> = emptyList(),
        val annotations: List<String> = emptyList()
    ) : VisualPayload

    // ── D. Educational Illustrations ───────────────────────────────────────────

    data class FlowNode(
        val id: String,
        val label: String,
        val shape: String = "process" // start_end, process, decision, io
    )

    data class FlowEdge(
        val from: String,
        val to: String,
        val label: String = ""
    )

    data class FlowchartPayload(
        val nodes: List<FlowNode>,
        val edges: List<FlowEdge> = emptyList()
    ) : VisualPayload

    data class TimelineEvent(
        val dateOrStep: String,
        val title: String,
        val detail: String = ""
    )

    data class TimelinePayload(
        val events: List<TimelineEvent>
    ) : VisualPayload

    data class HierarchyBranch(
        val title: String,
        val children: List<String> = emptyList()
    )

    data class HierarchyPayload(
        val root: String,
        val branches: List<HierarchyBranch>
    ) : VisualPayload

    data class ProcessStep(
        val stepTitle: String,
        val detail: String = ""
    )

    data class ProcessDiagramPayload(
        val steps: List<ProcessStep>,
        val cyclic: Boolean = false
    ) : VisualPayload
}

/**
 * Result of validating and parsing a visual block from AI output.
 */
sealed interface VisualParseResult {
    data class Valid(val spec: EducationalVisualSpec) : VisualParseResult
    data class Invalid(val titleHint: String, val reason: String) : VisualParseResult
}
