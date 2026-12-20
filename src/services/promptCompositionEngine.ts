import { APPROVED_CHAT_OPTIONS, getSubjectById } from '../data/subjects.ts';
import type { AttachmentType, SubjectId } from '../types/chat.ts';
import { BRAND_IDENTITY_AND_INTRODUCTION_RULES } from './chatoffBranding.ts';

/**
 * Exact Android PromptCompositionEngine constants ported from
 * android/app/src/main/java/com/chatoff/ai/ai/PromptCompositionEngine.kt.
 */
export const PROJECT_INSTRUCTIONS_HEADER =
  'PROJECT WORKSPACE INSTRUCTIONS (Follow these with priority over generic subject style preferences, while preserving safety and factual accuracy):';

export const MULTIMODAL_MATH_VISION_RULES = `MULTIMODAL & MATHEMATICS VISION PROTOCOL:
- Examine the complete uploaded image or page visually, including handwritten text, printed text, mathematical symbols, graphs, charts, tables, and scientific or geometric diagrams.
- For geometry and mathematics problems: identify every visible figure (triangles, circles, angles, polygons, parallel/perpendicular lines), all labels, dimensions, arrows, and angle measurements directly from the visual image rather than relying only on OCR.
- Solve step by step, format equations clearly, verify every calculation, and explain at the student's level.
- NEVER invent missing measurements, unseen values, or unclear mathematical symbols. If any part of an image or handwriting is blurry or illegible, explicitly state what is unclear and politely request a clearer image.`;

export const PDF_INTELLIGENCE_RULES = `PDF INTELLIGENCE & EXTRACTION PROTOCOL:
- Analyze the PDF page by page in strict sequence. Preserve headings, subheadings, paragraph order, numbered lists, Markdown tables, mathematical notation, and page-number references (e.g., Page 1, Page 2).
- When asked to extract complete text, extract all readable content faithfully without silently skipping pages or inventing missing text.
- Explicitly mark any smudged, cut-off, or unreadable sections as [Unreadable/Unclear section on Page X].`;

export const DOCX_INTELLIGENCE_RULES = `WORD DOCUMENT (.DOCX) INTELLIGENCE PROTOCOL:
- Use the structured Word document content (headings, paragraphs, tables, lists, mathematical expressions, headers/footers, and any embedded diagrams) provided in the message.
- Preserve original wording and structure when the user requests extraction or faithful analysis, and cite sections clearly.`;

export const INLINE_VISUAL_LEARNING_RULES = `INLINE EDUCATIONAL VISUALS PROTOCOL:
- Whenever a student asks to draw, plot, graph, chart, illustrate, or visualize data or a concept — OR when a mathematical graph, geometry figure, science diagram, or concept flowchart clearly improves understanding — render it inline using ONE clean fenced block tagged \`\`\`chatoff-visual containing valid JSON at the exact right position in your answer.
- CRITICAL PROHIBITIONS:
  * NEVER output external tool-call JSON such as \`dalle.text2im\`, \`action_input\`, \`tool_code\`, \`image_gen\`, or fake function calls.
  * NEVER write fake placeholders like "The graph is generated above.", "Here is the generated image above.", or "[Graph image]". Only reference a visual that you actually emit inside a \`\`\`chatoff-visual block.
  * NEVER expose raw JSON outside a valid \`\`\`chatoff-visual block.
- Do NOT generate unnecessary visuals for simple text answers, grammar questions, essays, or translations unless the student asks for a diagram or chart.
- Keep all titles, axis labels, scales, data values, and calculations 100% mathematically and scientifically consistent with your written explanation.
- Supported JSON \`visualType\` schemas inside \`\`\`chatoff-visual:
  1. Graphs (\`function_graph\`, \`linear_graph\`, \`quadratic_graph\`): {"visualType":"function_graph","title":"...","description":"...","data":{"xMin":-5,"xMax":5,"yMin":-5,"yMax":10,"functions":[{"expression":"2*x+1","label":"y = 2x + 1"}],"points":[{"x":0,"y":1,"label":"(0,1)"}]}}
  2. Bar / Histogram (\`bar_chart\`, \`histogram\`): {"visualType":"bar_chart","title":"...","description":"...","data":{"xLabel":"Category","yLabel":"Value","items":[{"label":"A","value":20},{"label":"B","value":35}]}}
  3. Line / Pie / Number Line (\`line_chart\`, \`pie_chart\`, \`number_line\`): {"visualType":"line_chart","title":"...","data":{"xLabel":"X","yLabel":"Y","series":[{"name":"Series 1","points":[{"x":1,"y":10},{"x":2,"y":20}]}]}} | {"visualType":"pie_chart","title":"...","data":{"slices":[{"label":"Oxygen","value":21}]}} | {"visualType":"number_line","title":"...","data":{"min":-5,"max":5,"step":1,"markers":[{"value":2,"label":"2","filled":true}]}}
  4. Geometry (\`right_triangle\`, \`pythagoras_theorem\`, \`equilateral_triangle\`, \`isosceles_triangle\`, \`scalene_triangle\`, \`square\`, \`rectangle\`, \`circle\`, \`semicircle\`, \`circle_chord_tangent\`, \`parallelogram\`, \`trapezium\`, \`rhombus\`, \`polygon\`, \`parallel_transversal\`, \`perpendicular_lines\`, \`angle\`, \`angle_bisector\`, \`coordinate_geometry\`, \`congruent_triangles\`, \`similar_triangles\`, \`cube\`, \`cuboid\`, \`cylinder\`, \`cone\`, \`sphere\`): {"visualType":"right_triangle","title":"...","data":{"sideA":3,"sideB":4,"sideC":5,"unit":"cm","vertexLabels":["A","B","C"],"showAreaSquares":false}}
  5. Science Diagrams (\`electric_circuit\`, \`reflection_refraction\`, \`force_diagram\`, \`motion_diagram\`, \`light_rays\`, \`simple_machine\`, \`energy_transformation\`, \`magnetic_field\`, \`atomic_structure\`, \`molecule\`, \`chemical_bonding\`, \`chemical_reaction\`, \`periodic_excerpt\`, \`lab_apparatus\`, \`plant_cell\`, \`animal_cell\`, \`human_heart\`, \`digestive_system\`, \`respiratory_system\`, \`circulatory_system\`, \`photosynthesis\`, \`plant_anatomy\`, \`food_chain\`, \`ecosystem\`): {"visualType":"plant_cell","title":"Plant Cell Structure","description":"Key organelles of a plant cell"}
  6. Illustrations (\`flowchart\`, \`timeline\`, \`classification_chart\`, \`mind_map\`, \`process_diagram\`, \`cycle_diagram\`): {"visualType":"flowchart","title":"...","data":{"nodes":[{"id":"1","label":"Start","shape":"start_end"},{"id":"2","label":"Process","shape":"process"}],"edges":[{"from":"1","to":"2"}]}}`;

export const LEGACY_CHAT_TYPE_ALIASES: Readonly<Record<string, SubjectId>> = {
  blank_chat: 'start_new_chat',
  english_grammar: 'english',
  english_speaking: 'english',
};

/**
 * Single source of truth for all seven approved subject system prompts,
 * derived directly from APPROVED_CHAT_OPTIONS (aligned verbatim with Android Subject.kt).
 */
export const APPROVED_CHAT_PROMPTS: Readonly<Record<SubjectId, string>> = Object.freeze(
  APPROVED_CHAT_OPTIONS.reduce(
    (acc, subject) => {
      acc[subject.id] = subject.systemPrompt;
      return acc;
    },
    {} as Record<SubjectId, string>
  )
);

export const VALID_ATTACHMENT_TYPES: ReadonlySet<AttachmentType> = new Set<AttachmentType>([
  'image',
  'pdf',
  'docx',
]);

/**
 * Resolves a raw chatType string (including legacy aliases) to a canonical SubjectId,
 * or returns null if the chatType is unknown/invalid.
 */
export function resolveCanonicalChatType(rawType: unknown): SubjectId | null {
  if (typeof rawType !== 'string') return null;
  const normalized = rawType.trim().toLowerCase();
  if (!normalized) return null;
  const canonical = (LEGACY_CHAT_TYPE_ALIASES[normalized] ?? normalized) as SubjectId;
  return Object.prototype.hasOwnProperty.call(APPROVED_CHAT_PROMPTS, canonical) ? canonical : null;
}

export interface PromptCompositionInput {
  subjectId: SubjectId;
  projectInstructions?: string | null;
  attachmentTypes?: ReadonlyArray<AttachmentType> | null;
  projectRetrievedContext?: string | null;
  includeIdentityRules?: boolean;
  includeVisualGuidance?: boolean;
}

function appendSection(sections: string[], content: string): void {
  const trimmed = content.trim();
  if (!trimmed) return;
  if (sections.includes(trimmed)) return;
  sections.push(trimmed);
}

/**
 * Composes authoritative system prompts without modifying any original subject prompt.
 *
 * Strict Android-aligned layer order:
 * 1. Exact selected Subject.systemPrompt.
 * 2. CHATOFF AI Brand Identity & Introduction Protocol (enabled by default).
 * 3. Active Project Instructions (only when the conversation belongs to a project with non-empty instructions).
 * 4. MULTIMODAL_MATH_VISION_RULES (only when image or PDF attachments are active).
 * 5. PDF_INTELLIGENCE_RULES (only when PDF attachments are active).
 * 6. DOCX_INTELLIGENCE_RULES (only when DOCX attachments are active).
 * 7. Relevant retrieved Project Reference File context (only when available for the active project).
 * 8. INLINE_VISUAL_LEARNING_RULES (enabled by default for text chats, disabled for Live Voice).
 */
export function composeSystemInstruction(input: PromptCompositionInput): string {
  const subject = getSubjectById(input.subjectId);
  const sections: string[] = [];

  // Layer 1: Exact selected Subject.systemPrompt
  appendSection(sections, subject.systemPrompt);

  // Layer 2: CHATOFF AI Brand Identity & Response Consistency Protocol
  if (input.includeIdentityRules !== false) {
    appendSection(sections, BRAND_IDENTITY_AND_INTRODUCTION_RULES);
  }

  // Layer 3: Active Project Instructions
  const cleanedProjectInstr = (input.projectInstructions ?? '').trim();
  if (cleanedProjectInstr.length > 0) {
    const projectBlock = cleanedProjectInstr.startsWith(PROJECT_INSTRUCTIONS_HEADER)
      ? cleanedProjectInstr
      : `${PROJECT_INSTRUCTIONS_HEADER}\n${cleanedProjectInstr}`;
    appendSection(sections, projectBlock);
  }

  // Deduplicate active attachment types
  const activeTypes = new Set<AttachmentType>();
  if (Array.isArray(input.attachmentTypes)) {
    for (const t of input.attachmentTypes) {
      if (VALID_ATTACHMENT_TYPES.has(t)) {
        activeTypes.add(t);
      }
    }
  }

  const hasImage = activeTypes.has('image');
  const hasPdf = activeTypes.has('pdf');
  const hasDocx = activeTypes.has('docx');

  // Layer 4: MULTIMODAL_MATH_VISION_RULES (only for image or PDF)
  if (hasImage || hasPdf) {
    appendSection(sections, MULTIMODAL_MATH_VISION_RULES);
  }

  // Layer 5: PDF_INTELLIGENCE_RULES (only for PDF)
  if (hasPdf) {
    appendSection(sections, PDF_INTELLIGENCE_RULES);
  }

  // Layer 6: DOCX_INTELLIGENCE_RULES (only for DOCX)
  if (hasDocx) {
    appendSection(sections, DOCX_INTELLIGENCE_RULES);
  }

  // Layer 7: Relevant retrieved Project Reference File context (when available)
  const cleanedRetrievedContext = (input.projectRetrievedContext ?? '').trim();
  if (cleanedRetrievedContext.length > 0) {
    appendSection(sections, cleanedRetrievedContext);
  }

  // Layer 8: Inline Educational Visuals Protocol (for chat; omitted in Live Voice)
  if (input.includeVisualGuidance !== false) {
    appendSection(sections, INLINE_VISUAL_LEARNING_RULES);
  }

  return sections.join('\n\n').trim();
}
