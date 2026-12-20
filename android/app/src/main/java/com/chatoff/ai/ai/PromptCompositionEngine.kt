package com.chatoff.ai.ai

import com.chatoff.ai.domain.model.AttachmentType
import com.chatoff.ai.domain.model.ChatAttachment
import com.chatoff.ai.domain.model.EducationalTool
import com.chatoff.ai.domain.model.Subject

/**
 * Composes authoritative system prompts without modifying any original subject prompt in [Subject].
 * Layers:
 * 1. Exact original subject teacher prompt ([Subject.systemPrompt]).
 * 2. Project workspace custom instructions (take priority over generic subject preferences when present,
 *    while maintaining safety and factual accuracy).
 * 3. Multimodal Vision & Mathematics Vision Engine rules when images or PDFs are attached.
 * 4. PDF Intelligence & complete extraction accuracy rules when PDFs are attached.
 * 5. Active [EducationalTool] mode directive when selected by the student.
 */
object PromptCompositionEngine {

    fun buildSystemInstruction(
        subject: Subject,
        projectInstructions: String? = null,
        attachments: List<ChatAttachment> = emptyList(),
        educationalTool: EducationalTool? = null,
        includeVisualGuidance: Boolean = true,
        includeIdentityRules: Boolean = true
    ): String {
        val sb = StringBuilder()
        sb.append(subject.systemPrompt.trim())

        if (includeIdentityRules) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine(com.chatoff.ai.brand.ChatoffBranding.BRAND_IDENTITY_AND_INTRODUCTION_RULES)
        }

        val cleanedProjectInstr = projectInstructions?.trim().orEmpty()
        if (cleanedProjectInstr.isNotEmpty()) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine("PROJECT WORKSPACE INSTRUCTIONS (Follow these with priority over generic subject style preferences, while preserving safety and factual accuracy):")
            sb.append(cleanedProjectInstr)
        }

        val hasImage = attachments.any { it.type == AttachmentType.IMAGE }
        val hasPdf = attachments.any { it.type == AttachmentType.PDF }
        val hasDocx = attachments.any { it.type == AttachmentType.DOCX }

        if (hasImage || hasPdf) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine(MULTIMODAL_MATH_VISION_RULES)
        }

        if (hasPdf) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine(PDF_INTELLIGENCE_RULES)
        }

        if (hasDocx) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine(DOCX_INTELLIGENCE_RULES)
        }

        if (educationalTool != null) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine("ACTIVE EDUCATIONAL MODE (${educationalTool.label}):")
            sb.append(educationalTool.promptDirective)
        }

        if (includeVisualGuidance) {
            sb.appendLine()
            sb.appendLine()
            sb.appendLine(INLINE_VISUAL_LEARNING_RULES)
        }

        return sb.toString().trim()
    }

    const val MULTIMODAL_MATH_VISION_RULES = """MULTIMODAL & MATHEMATICS VISION PROTOCOL:
- Examine the complete uploaded image or page visually, including handwritten text, printed text, mathematical symbols, graphs, charts, tables, and scientific or geometric diagrams.
- For geometry and mathematics problems: identify every visible figure (triangles, circles, angles, polygons, parallel/perpendicular lines), all labels, dimensions, arrows, and angle measurements directly from the visual image rather than relying only on OCR.
- Solve step by step, format equations clearly, verify every calculation, and explain at the student's level.
- NEVER invent missing measurements, unseen values, or unclear mathematical symbols. If any part of an image or handwriting is blurry or illegible, explicitly state what is unclear and politely request a clearer image."""

    const val PDF_INTELLIGENCE_RULES = """PDF INTELLIGENCE & EXTRACTION PROTOCOL:
- Analyze the PDF page by page in strict sequence. Preserve headings, subheadings, paragraph order, numbered lists, Markdown tables, mathematical notation, and page-number references (e.g., Page 1, Page 2).
- When asked to extract complete text, extract all readable content faithfully without silently skipping pages or inventing missing text.
- Explicitly mark any smudged, cut-off, or unreadable sections as [Unreadable/Unclear section on Page X]."""

    const val DOCX_INTELLIGENCE_RULES = """WORD DOCUMENT (.DOCX) INTELLIGENCE PROTOCOL:
- Use the structured Word document content (headings, paragraphs, tables, lists, mathematical expressions, headers/footers, and any embedded diagrams) provided in the message.
- Preserve original wording and structure when the user requests extraction or faithful analysis, and cite sections clearly."""

    const val INLINE_VISUAL_LEARNING_RULES = """INLINE EDUCATIONAL VISUALS PROTOCOL:
- Whenever a student asks to draw, plot, graph, chart, illustrate, or visualize data or a concept — OR when a mathematical graph, geometry figure, science diagram, or concept flowchart clearly improves understanding — render it inline using ONE clean fenced block tagged ```chatoff-visual containing valid JSON at the exact right position in your answer.
- CRITICAL PROHIBITIONS:
  * NEVER output external tool-call JSON such as `dalle.text2im`, `action_input`, `tool_code`, `image_gen`, or fake function calls.
  * NEVER write fake placeholders like "The graph is generated above.", "Here is the generated image above.", or "[Graph image]". Only reference a visual that you actually emit inside a ```chatoff-visual block.
  * NEVER expose raw JSON outside a valid ```chatoff-visual block.
- Do NOT generate unnecessary visuals for simple text answers, grammar questions, essays, or translations unless the student asks for a diagram or chart.
- Keep all titles, axis labels, scales, data values, and calculations 100% mathematically and scientifically consistent with your written explanation.
- Supported JSON `visualType` schemas inside ```chatoff-visual:
  1. Graphs (`function_graph`, `linear_graph`, `quadratic_graph`): {"visualType":"function_graph","title":"...","description":"...","data":{"xMin":-5,"xMax":5,"yMin":-5,"yMax":10,"functions":[{"expression":"2*x+1","label":"y = 2x + 1"}],"points":[{"x":0,"y":1,"label":"(0,1)"}]}}
  2. Bar / Histogram (`bar_chart`, `histogram`): {"visualType":"bar_chart","title":"...","description":"...","data":{"xLabel":"Category","yLabel":"Value","items":[{"label":"A","value":20},{"label":"B","value":35}]}}
  3. Line / Pie / Number Line (`line_chart`, `pie_chart`, `number_line`): {"visualType":"line_chart","title":"...","data":{"xLabel":"X","yLabel":"Y","series":[{"name":"Series 1","points":[{"x":1,"y":10},{"x":2,"y":20}]}]}} | {"visualType":"pie_chart","title":"...","data":{"slices":[{"label":"Oxygen","value":21}]}} | {"visualType":"number_line","title":"...","data":{"min":-5,"max":5,"step":1,"markers":[{"value":2,"label":"2","filled":true}]}}
  4. Geometry (`right_triangle`, `pythagoras_theorem`, `equilateral_triangle`, `isosceles_triangle`, `scalene_triangle`, `square`, `rectangle`, `circle`, `semicircle`, `circle_chord_tangent`, `parallelogram`, `trapezium`, `rhombus`, `polygon`, `parallel_transversal`, `perpendicular_lines`, `angle`, `angle_bisector`, `coordinate_geometry`, `congruent_triangles`, `similar_triangles`, `cube`, `cuboid`, `cylinder`, `cone`, `sphere`): {"visualType":"right_triangle","title":"...","data":{"sideA":3,"sideB":4,"sideC":5,"unit":"cm","vertexLabels":["A","B","C"],"showAreaSquares":false}}
  5. Science Diagrams (`electric_circuit`, `reflection_refraction`, `force_diagram`, `motion_diagram`, `light_rays`, `simple_machine`, `energy_transformation`, `magnetic_field`, `atomic_structure`, `molecule`, `chemical_bonding`, `chemical_reaction`, `periodic_excerpt`, `lab_apparatus`, `plant_cell`, `animal_cell`, `human_heart`, `digestive_system`, `respiratory_system`, `circulatory_system`, `photosynthesis`, `plant_anatomy`, `food_chain`, `ecosystem`): {"visualType":"plant_cell","title":"Plant Cell Structure","description":"Key organelles of a plant cell"}
  6. Illustrations (`flowchart`, `timeline`, `classification_chart`, `mind_map`, `process_diagram`, `cycle_diagram`): {"visualType":"flowchart","title":"...","data":{"nodes":[{"id":"1","label":"Start","shape":"start_end"},{"id":"2","label":"Process","shape":"process"}],"edges":[{"from":"1","to":"2"}]}}"""
}
