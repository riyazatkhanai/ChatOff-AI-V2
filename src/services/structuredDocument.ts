import type {
  ChatAttachment,
  ChatMessage,
  Conversation,
  TeacherToolkitModuleId,
} from '../types/chat';
import {
  isVisualFenceLanguage,
  parseEducationalVisual,
  sanitizeVisualResponse,
} from './educationalVisualEngine.ts';
import {
  findClosingDoubleDollar,
  findClosingEscapedDelimiter,
  findClosingSingleDollar,
  looksLikeInlineDollarMath,
  stripMathForDirectionDetection,
} from './mathLatexParser.ts';

export type TextDirection = 'ltr' | 'rtl';

export type DocPageSize = 'A4' | 'LETTER';

export type ExportDocumentType = 'general' | TeacherToolkitModuleId;

export type CalloutVariant =
  | 'quote'
  | 'definition'
  | 'example'
  | 'note'
  | 'instruction'
  | 'activity'
  | 'answer_key';

export interface EducationalDocumentMeta {
  schoolName?: string;
  classGrade?: string;
  subject?: string;
  topic?: string;
  duration?: string;
  maxMarks?: string;
  difficulty?: string;
  questionCount?: string;
  date?: string;
  academicYear?: string;
  examTitle?: string;
  termOrQuarter?: string;
  studentHeaderFields?: boolean;
}

export interface DocPageSpec {
  id: DocPageSize;
  label: string;
  pdfWidthPt: number;
  pdfHeightPt: number;
  docxWidthTwips: number;
  docxHeightTwips: number;
}

/**
 * Page dimensions matching Android StructuredDocument.kt (DocPageSize enum).
 */
export const DOC_PAGE_SPECS: Record<DocPageSize, DocPageSpec> = {
  A4: {
    id: 'A4',
    label: 'A4',
    pdfWidthPt: 595,
    pdfHeightPt: 842,
    docxWidthTwips: 11906,
    docxHeightTwips: 16838,
  },
  LETTER: {
    id: 'LETTER',
    label: 'US Letter',
    pdfWidthPt: 612,
    pdfHeightPt: 792,
    docxWidthTwips: 12240,
    docxHeightTwips: 15840,
  },
};

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  /** Raw LaTeX source preserved for native Word OMML and vector PDF MathJax rendering. */
  latex?: string;
  isDisplayMath?: boolean;
}

export interface DocImageData {
  bytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  fileName: string;
  caption?: string;
  width?: number;
  height?: number;
}

export interface DocListItem {
  runs: InlineRun[];
  direction: TextDirection;
  /** Optional explicit number label (e.g., "Q1." or "1.") preserved for exams/worksheets. */
  marker?: string;
  /** Optional right-aligned per-question marks badge (e.g., "[4]" or "[2 Marks]"). */
  marksLabel?: string;
  /** Optional nesting level (0 = top-level question, 1 = sub-question (i)/(a)). */
  indentLevel?: number;
}

export interface McqOptionItem {
  label: string; // e.g., "A", "B", "C", "D"
  runs: InlineRun[];
  direction: TextDirection;
}

export interface TrueFalseItem {
  marker: string;
  runs: InlineRun[];
  direction: TextDirection;
}

export interface MarksVerificationSummary {
  sectionBreakdown: Array<{ title: string; marks: number }>;
  sumOfSectionMarks: number;
  declaredTotalMarks: number | null;
  isConsistent: boolean;
  summary: string;
}

export type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3; runs: InlineRun[]; direction: TextDirection }
  | {
      type: 'sectionBanner';
      title: string;
      marksLabel?: string;
      direction: TextDirection;
    }
  | { type: 'paragraph'; runs: InlineRun[]; direction: TextDirection }
  | { type: 'bulletList'; items: DocListItem[] }
  | { type: 'numberedList'; items: DocListItem[] }
  | { type: 'mcqOptions'; options: McqOptionItem[] }
  | { type: 'trueFalseList'; items: TrueFalseItem[] }
  | {
      type: 'diagramBox';
      title: string;
      instructions?: InlineRun[];
      heightLines: number;
      direction: TextDirection;
    }
  | { type: 'answerLines'; lineCount: number; promptLabel?: string }
  | {
      type: 'table';
      headers: InlineRun[][];
      rows: InlineRun[][][];
      direction: TextDirection;
      isMatchingTable?: boolean;
    }
  | { type: 'mathBlock'; expression: string; latex?: string }
  | { type: 'codeBlock'; language: string; code: string }
  | {
      type: 'quoteBlock';
      runs: InlineRun[];
      direction: TextDirection;
      variant?: CalloutVariant;
      label?: string;
    }
  | { type: 'horizontalRule' }
  | { type: 'image'; image: DocImageData }
  | { type: 'pageBreak' };

export interface StructuredDocument {
  title: string;
  subtitle: string;
  pageSize: DocPageSize;
  documentType?: ExportDocumentType;
  templateMeta?: EducationalDocumentMeta;
  marksVerification?: MarksVerificationSummary;
  blocks: DocBlock[];
  createdAt: number;
}

// ---------------------------------------------------------------------------
// Text Direction Utilities (exact parity with Android TextDirectionUtils.kt)
// ---------------------------------------------------------------------------

export function isRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabic & Urdu (پ چ ژ گ ٹ ڈ ڑ ں ہ ھ ی ے)
    (cp >= 0x0700 && cp <= 0x074f) || // Syriac
    (cp >= 0x0750 && cp <= 0x077f) || // Arabic Supplement
    (cp >= 0x0780 && cp <= 0x07bf) || // Thaana
    (cp >= 0x07c0 && cp <= 0x07ff) || // NKo
    (cp >= 0x0870 && cp <= 0x089f) || // Arabic Extended-B
    (cp >= 0x08a0 && cp <= 0x08ff) || // Arabic Extended-A
    (cp >= 0xfb50 && cp <= 0xfdff) || // Arabic Presentation Forms-A
    (cp >= 0xfe70 && cp <= 0xfeff) // Arabic Presentation Forms-B
  );
}

export function isLtrCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) || // Latin A-Z
    (cp >= 0x0061 && cp <= 0x007a) || // Latin a-z
    (cp >= 0x00c0 && cp <= 0x024f) || // Latin Extended
    (cp >= 0x0370 && cp <= 0x03ff) || // Greek
    (cp >= 0x0400 && cp <= 0x04ff) || // Cyrillic
    (cp >= 0x0900 && cp <= 0x097f) || // Devanagari
    (cp >= 0x0980 && cp <= 0x0dff) || // Indic & Sinhala
    (cp >= 0x1e00 && cp <= 0x1eff) || // Latin Extended Additional
    (cp >= 0x4e00 && cp <= 0x9fff) // CJK
  );
}

export function hasRtlCharacters(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isRtlCodePoint(cp)) return true;
  }
  return false;
}

function lineHasStrongDirectionalChars(line: string): boolean {
  const stripped = stripMathForDirectionDetection(line);
  for (const ch of stripped) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isRtlCodePoint(cp) || isLtrCodePoint(cp)) return true;
  }
  return false;
}

export function detectTextDirection(raw: string): TextDirection {
  if (!raw.trim()) return 'ltr';

  const cleaned = stripMathForDirectionDetection(raw)
    .replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+|[۰-۹]+[.)]\s+)/, '')
    .replace(/`[^`]*`/g, ' ');

  let rtl = 0;
  let ltr = 0;
  let firstStrong: TextDirection | null = null;

  for (const ch of cleaned) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isRtlCodePoint(cp)) {
      rtl++;
      if (!firstStrong) firstStrong = 'rtl';
    } else if (isLtrCodePoint(cp)) {
      ltr++;
      if (!firstStrong) firstStrong = 'ltr';
    }
  }

  if (rtl === 0) return 'ltr';
  if (ltr === 0) return 'rtl';
  if (firstStrong === 'rtl' && rtl * 2 >= ltr) return 'rtl';
  return rtl >= ltr ? 'rtl' : 'ltr';
}

export function splitLinesByDirection(
  lines: string[]
): Array<{ direction: TextDirection; content: string }> {
  if (lines.length === 0) return [];
  const result: Array<{ direction: TextDirection; content: string }> = [];
  let currentDir: TextDirection | null = null;
  let buffer: string[] = [];

  for (const line of lines) {
    const lineDir: TextDirection = lineHasStrongDirectionalChars(line)
      ? detectTextDirection(line)
      : currentDir ?? 'ltr';

    if (currentDir === null) {
      currentDir = lineDir;
      buffer.push(line);
    } else if (lineDir === currentDir) {
      buffer.push(line);
    } else {
      result.push({ direction: currentDir, content: buffer.join('\n') });
      buffer = [line];
      currentDir = lineDir;
    }
  }

  if (buffer.length > 0 && currentDir !== null) {
    result.push({ direction: currentDir, content: buffer.join('\n') });
  }
  return result;
}

// ---------------------------------------------------------------------------
// LaTeX Math Fallback Formatting (Unicode plain-text representation)
// NOTE: Native Word OMML and PDF MathJax vector renderers use `run.latex` / `block.latex`
// directly; `formatLatexMath` is kept for readable fallback & plain-text extraction.
// ---------------------------------------------------------------------------

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
};

function toSuperscript(input: string): string {
  let out = '';
  for (const ch of input) {
    const mapped = SUPERSCRIPT_MAP[ch];
    if (!mapped) return `^(${input})`;
    out += mapped;
  }
  return out;
}

function toSubscript(input: string): string {
  let out = '';
  for (const ch of input) {
    const mapped = SUBSCRIPT_MAP[ch];
    if (!mapped) return `_(${input})`;
    out += mapped;
  }
  return out;
}

const LATEX_REPLACEMENTS: ReadonlyArray<[string, string]> = [
  ['\\times', '×'],
  ['\\cdot', '·'],
  ['\\div', '÷'],
  ['\\pm', '±'],
  ['\\mp', '∓'],
  ['\\leq', '≤'],
  ['\\le', '≤'],
  ['\\geq', '≥'],
  ['\\ge', '≥'],
  ['\\neq', '≠'],
  ['\\ne', '≠'],
  ['\\approx', '≈'],
  ['\\equiv', '≡'],
  ['\\propto', '∝'],
  ['\\infty', '∞'],
  ['\\pi', 'π'],
  ['\\theta', 'θ'],
  ['\\alpha', 'α'],
  ['\\beta', 'β'],
  ['\\gamma', 'γ'],
  ['\\delta', 'δ'],
  ['\\epsilon', 'ε'],
  ['\\varepsilon', 'ε'],
  ['\\lambda', 'λ'],
  ['\\mu', 'μ'],
  ['\\rho', 'ρ'],
  ['\\sigma', 'σ'],
  ['\\tau', 'τ'],
  ['\\omega', 'ω'],
  ['\\phi', 'φ'],
  ['\\varphi', 'φ'],
  ['\\psi', 'ψ'],
  ['\\eta', 'η'],
  ['\\Delta', 'Δ'],
  ['\\Gamma', 'Γ'],
  ['\\Lambda', 'Λ'],
  ['\\Pi', 'Π'],
  ['\\Sigma', 'Σ'],
  ['\\Theta', 'Θ'],
  ['\\Omega', 'Ω'],
  ['\\Phi', 'Φ'],
  ['\\Psi', 'Ψ'],
  ['\\angle', '∠'],
  ['\\triangle', '△'],
  ['\\perp', '⊥'],
  ['\\parallel', '∥'],
  ['\\cong', '≅'],
  ['\\sim', '∼'],
  ['^\\circ', '°'],
  ['\\circ', '°'],
  ['\\degree', '°'],
  ['\\sum', '∑'],
  ['\\prod', '∏'],
  ['\\iint', '∬'],
  ['\\iiint', '∭'],
  ['\\oint', '∮'],
  ['\\int', '∫'],
  ['\\partial', '∂'],
  ['\\nabla', '∇'],
  ['\\notin', '∉'],
  ['\\in', '∈'],
  ['\\subseteq', '⊆'],
  ['\\subset', '⊂'],
  ['\\supseteq', '⊇'],
  ['\\supset', '⊃'],
  ['\\cup', '∪'],
  ['\\cap', '∩'],
  ['\\emptyset', '∅'],
  ['\\forall', '∀'],
  ['\\exists', '∃'],
  ['\\leftrightarrow', '↔'],
  ['\\rightarrow', '→'],
  ['\\to', '→'],
  ['\\leftarrow', '←'],
  ['\\Leftrightarrow', '⇔'],
  ['\\Rightarrow', '⇒'],
  ['\\Leftarrow', '⇐'],
  ['\\therefore', '∴'],
  ['\\because', '∵'],
  ['\\sin', 'sin'],
  ['\\cos', 'cos'],
  ['\\tan', 'tan'],
  ['\\csc', 'csc'],
  ['\\sec', 'sec'],
  ['\\cot', 'cot'],
  ['\\log', 'log'],
  ['\\ln', 'ln'],
  ['\\lim', 'lim'],
  ['\\max', 'max'],
  ['\\min', 'min'],
  ['\\quad', '  '],
  ['\\qquad', '    '],
  ['\\,', ' '],
  ['\\;', ' '],
  ['\\:', ' '],
  ['\\!', ''],
  ['\\left', ''],
  ['\\right', ''],
  ['^0', '⁰'],
  ['^1', '¹'],
  ['^2', '²'],
  ['^3', '³'],
  ['^4', '⁴'],
  ['^5', '⁵'],
  ['^6', '⁶'],
  ['^7', '⁷'],
  ['^8', '⁸'],
  ['^9', '⁹'],
  ['^n', 'ⁿ'],
];

export function formatLatexMath(expr: string): string {
  let s = expr.trim();

  // Flatten simple environments in fallback text so raw \begin / \end never leaks
  s = s
    .replace(/\\begin\{[a-zA-Z*]+\}/g, '')
    .replace(/\\end\{[a-zA-Z*]+\}/g, '')
    .replace(/\\\\/g, ' ; ')
    .replace(/&/g, ' ');

  for (let pass = 0; pass < 4; pass++) {
    s = s.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    s = s.replace(/\\binom\{([^{}]+)\}\{([^{}]+)\}/g, 'C($1, $2)');
    s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, (_m, root: string, inner: string) => {
      return `${toSuperscript(root)}√(${inner})`;
    });
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    s = s.replace(/\\(?:text|mathrm|mathbf|mathit|mathbb|mathcal|operatorname)\{([^{}]+)\}/g, '$1');
    s = s.replace(/\\(?:vec|hat|bar|overline|underline|tilde)\{([^{}]+)\}/g, '$1');
    s = s.replace(/\\boxed\{([^{}]+)\}/g, '[ $1 ]');
  }

  s = s.replace(/\^\{([^{}]+)\}/g, (_m, inner: string) => {
    return inner === '\\circ' ? '°' : toSuperscript(inner);
  });
  s = s.replace(/_\{([^{}]+)\}/g, (_m, inner: string) => toSubscript(inner));

  for (const [from, to] of LATEX_REPLACEMENTS) {
    s = s.split(from).join(to);
  }

  // Strip any stray LaTeX spacing/formatting backslashes
  s = s.replace(/\\([{}%$&_#])/g, '$1');
  return s.replace(/\s{2,}/g, ' ').trim();
}

export function normalizeInlineLatex(text: string): string {
  return text
    .replace(/\\\((.+?)\\\)/g, (_m, inner: string) => formatLatexMath(inner))
    .replace(/\\\[(.+?)\\\]/g, (_m, inner: string) => formatLatexMath(inner))
    .replace(/\$([^$\n]+?)\$/g, (_m, inner: string) => formatLatexMath(inner));
}

// ---------------------------------------------------------------------------
// Document Markdown Parser (Preserves Raw LaTeX + Rich Educational Structures)
// ---------------------------------------------------------------------------

function splitPipeRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const header = lines[index].trim();
  const sep = lines[index + 1].trim();
  if (!header.includes('|') || !sep.includes('|')) return false;
  const sepCells = splitPipeRow(sep);
  return sepCells.length > 0 && sepCells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

const BULLET_LINE_RE = /^[-*•]\s+(.+)$/;
const NUMBERED_LINE_RE = /^(\d+|[۰-۹]+)[.)]\s+(.+)$/;
const MCQ_OPTION_LINE_RE = /^(?:[-*•]\s+)?(?:\*\*)?(?:\(([A-Da-d])\)|([A-Da-d])[.)])(?:\*\*)?\s+(.+)$/;
const ANSWER_LINE_MARKER_RE =
  /^(?:\[\s*(?:answer\s*space|writing\s*space|working\s*space|student\s*answer|space\s*for\s*answer)\s*\]|(?:answer|working|solution)\s*:\s*_{4,}|[*_]*\s*(?:workspace|working\s*space|answer\s*space|student\s*work)\s*:?\s*[*_]*|_{8,})$/i;

/**
 * Detects a single-line MCQ options row emitted by AI question papers such as:
 * `a) $b^2 + 4ac$ b) $b^2 - 4ac$ c) $\sqrt{b^2 - 4ac}$ d) $-b^2 - 4ac$`
 * Respects `$...$` math spans so option labels inside formulas are never split.
 */
function parseSingleLineMcqOptions(line: string): McqOptionItem[] | null {
  const trimmed = line.trim();
  const firstMatch = trimmed.match(/^(?:\(([A-Da-d])\)|([A-Da-d])[.)])\s+/);
  if (!firstMatch) return null;

  // Find option marker offsets outside $...$ / \(...\) math delimiters
  const markers: Array<{ start: number; bodyStart: number; label: string }> = [];
  let inDollar = false;
  let inParenMath = false;

  for (let idx = 0; idx < trimmed.length; idx++) {
    const ch = trimmed[idx];
    if (ch === '\\' && idx + 1 < trimmed.length) {
      if (trimmed[idx + 1] === '(') inParenMath = true;
      else if (trimmed[idx + 1] === ')') inParenMath = false;
      idx++;
      continue;
    }
    if (ch === '$') {
      inDollar = !inDollar;
      continue;
    }
    if (inDollar || inParenMath) continue;

    if (idx === 0 || /\s/.test(trimmed[idx - 1])) {
      const sub = trimmed.slice(idx);
      const m = sub.match(/^(?:\(([A-Da-d])\)|([A-Da-d])[.)])\s+/);
      if (m) {
        const label = (m[1] ?? m[2] ?? '').toUpperCase();
        // Ensure sequential option letters (A -> B -> C -> D)
        const expectedCode = 'A'.charCodeAt(0) + markers.length;
        if (label.charCodeAt(0) === expectedCode) {
          markers.push({ start: idx, bodyStart: idx + m[0].length, label });
          idx += m[0].length - 1;
        }
      }
    }
  }

  if (markers.length < 2) return null;

  const items: McqOptionItem[] = [];
  for (let k = 0; k < markers.length; k++) {
    const bodyEnd = k + 1 < markers.length ? markers[k + 1].start : trimmed.length;
    const body = trimmed.slice(markers[k].bodyStart, bodyEnd).trim();
    if (!body) return null;
    items.push({
      label: markers[k].label,
      runs: parseInlineRuns(body),
      direction: detectTextDirection(body),
    });
  }
  return items;
}

/**
 * Parses inline Markdown AND math delimiters in a single streaming-safe pass.
 * Preserves exact `latex` on math runs while also populating readable fallback `text`
 * so native Word OMML and PDF vector MathJax renderers never receive stripped formulas.
 */
export function parseInlineRuns(
  text: string,
  inherited: { bold?: boolean; italic?: boolean; underline?: boolean } = {}
): InlineRun[] {
  if (!text) return [{ text: '' }];

  const runs: InlineRun[] = [];
  let plainBuf = '';
  let idx = 0;
  const n = text.length;

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      const run: InlineRun = { text: plainBuf };
      if (inherited.bold) run.bold = true;
      if (inherited.italic) run.italic = true;
      if (inherited.underline) run.underline = true;
      runs.push(run);
      plainBuf = '';
    }
  };

  const pushMathRun = (rawLatex: string, isDisplay: boolean) => {
    const cleanLatex = rawLatex.trim();
    if (!cleanLatex) return;
    flushPlain();
    const run: InlineRun = {
      text: formatLatexMath(cleanLatex),
      latex: cleanLatex,
      isDisplayMath: isDisplay,
    };
    if (inherited.bold) run.bold = true;
    if (inherited.italic) run.italic = true;
    if (inherited.underline) run.underline = true;
    runs.push(run);
  };

  while (idx < n) {
    const ch = text[idx];

    // 1. Inline code spans (`...`) stay strictly literal (never parse math or * inside code)
    if (ch === '`') {
      const end = text.indexOf('`', idx + 1);
      if (end !== -1 && end > idx + 1) {
        flushPlain();
        runs.push({
          text: text.slice(idx + 1, end),
          code: true,
          bold: inherited.bold,
          italic: inherited.italic,
          underline: inherited.underline,
        });
        idx = end + 1;
        continue;
      }
      plainBuf += '`';
      idx += 1;
      continue;
    }

    // 2. Escaped Markdown punctuation outside math/code (`\$`, `\_`, `\*`, `\#`, `\|`, `\-`, `\+`)
    if (
      ch === '\\' &&
      idx + 1 < n &&
      '$*#_|-+!'.includes(text[idx + 1])
    ) {
      plainBuf += text[idx + 1];
      idx += 2;
      continue;
    }

    // 3. Inline LaTeX `\( ... \)`
    if (ch === '\\' && idx + 1 < n && text[idx + 1] === '(') {
      const closeIdx = findClosingEscapedDelimiter(text, idx + 2, ')');
      if (closeIdx !== -1) {
        const inner = text.slice(idx + 2, closeIdx).trim();
        if (inner) {
          pushMathRun(inner, false);
          idx = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. Inline-embedded display LaTeX `\[ ... \]`
    if (ch === '\\' && idx + 1 < n && text[idx + 1] === '[') {
      const closeIdx = findClosingEscapedDelimiter(text, idx + 2, ']');
      if (closeIdx !== -1) {
        const inner = text.slice(idx + 2, closeIdx).trim();
        if (inner) {
          pushMathRun(inner, true);
          idx = closeIdx + 2;
          continue;
        }
      }
    }

    // 5. Inline-embedded display LaTeX `$$ ... $$`
    if (ch === '$' && idx + 1 < n && text[idx + 1] === '$') {
      const closeIdx = findClosingDoubleDollar(text, idx + 2);
      if (closeIdx !== -1) {
        const inner = text.slice(idx + 2, closeIdx).trim();
        if (inner) {
          pushMathRun(inner, true);
          idx = closeIdx + 2;
          continue;
        }
      }
      plainBuf += '$$';
      idx += 2;
      continue;
    }

    // 6. Unambiguous single-dollar inline math `$ ... $`
    if (ch === '$') {
      const closeIdx = findClosingSingleDollar(text, idx + 1);
      if (closeIdx !== -1) {
        const inner = text.slice(idx + 1, closeIdx);
        if (looksLikeInlineDollarMath(inner)) {
          pushMathRun(inner, false);
          idx = closeIdx + 1;
          continue;
        }
      }
      plainBuf += '$';
      idx += 1;
      continue;
    }

    // 7. ***bold italic***
    if (text.startsWith('***', idx)) {
      const end = text.indexOf('***', idx + 3);
      if (end !== -1 && end > idx + 3) {
        flushPlain();
        runs.push(
          ...parseInlineRuns(text.slice(idx + 3, end), {
            ...inherited,
            bold: true,
            italic: true,
          })
        );
        idx = end + 3;
        continue;
      }
      plainBuf += '***';
      idx += 3;
      continue;
    }

    // 8. **bold**
    if (text.startsWith('**', idx)) {
      const end = text.indexOf('**', idx + 2);
      if (end !== -1 && end > idx + 2) {
        flushPlain();
        runs.push(
          ...parseInlineRuns(text.slice(idx + 2, end), {
            ...inherited,
            bold: true,
          })
        );
        idx = end + 2;
        continue;
      }
      plainBuf += '**';
      idx += 2;
      continue;
    }

    // 9. <u>underline</u>
    if (text.slice(idx, idx + 3).toLowerCase() === '<u>') {
      const relEnd = text.slice(idx + 3).toLowerCase().indexOf('</u>');
      if (relEnd !== -1) {
        flushPlain();
        runs.push(
          ...parseInlineRuns(text.slice(idx + 3, idx + 3 + relEnd), {
            ...inherited,
            underline: true,
          })
        );
        idx = idx + 3 + relEnd + 4;
        continue;
      }
      plainBuf += text.slice(idx, idx + 3);
      idx += 3;
      continue;
    }

    // 10. *italic*
    if (ch === '*') {
      const end = text.indexOf('*', idx + 1);
      if (end !== -1 && end > idx + 1) {
        flushPlain();
        runs.push(
          ...parseInlineRuns(text.slice(idx + 1, end), {
            ...inherited,
            italic: true,
          })
        );
        idx = end + 1;
        continue;
      }
      plainBuf += '*';
      idx += 1;
      continue;
    }

    plainBuf += ch;
    idx += 1;
  }

  flushPlain();
  return runs.length > 0 ? runs : [{ text }];
}

export function runsToPlainText(runs: ReadonlyArray<InlineRun>): string {
  return runs.map((r) => r.text).join('');
}

function classifyCalloutPrefix(text: string): {
  variant: CalloutVariant;
  label: string;
  body: string;
} | null {
  const cleaned = text.trim();
  const match = cleaned.match(
    /^(?:\*\*)?(Definition|Key Definition|Worked Example|Example|Important Note|Note|Key Takeaway|General Instructions?|Instructions?|Activity|Classroom Activity|Answer Key|Marking Scheme|Teacher Tip|Tip)(?:\*\*)?\s*:\s*(?:\*\*)?\s*([\s\S]+)$/i
  );
  if (!match) return null;

  const rawLabel = match[1].trim();
  const body = match[2].replace(/^\*\*\s*/, '').trim();
  if (!body) return null;
  const lower = rawLabel.toLowerCase();

  let variant: CalloutVariant = 'note';
  if (lower.includes('definition')) variant = 'definition';
  else if (lower.includes('example')) variant = 'example';
  else if (lower.includes('instruction')) variant = 'instruction';
  else if (lower.includes('activity')) variant = 'activity';
  else if (lower.includes('answer') || lower.includes('marking')) variant = 'answer_key';
  else variant = 'note';

  return { variant, label: rawLabel, body };
}

function parseNumericMarksValue(raw?: string): number | null {
  if (!raw) return null;
  // Support "10 x 1 = 10 Marks" -> take the product/result after '=', otherwise first number
  const eqMatch = raw.match(/=\s*(\d+(?:\.\d+)?)/);
  if (eqMatch) {
    const val = Number(eqMatch[1]);
    return Number.isFinite(val) ? val : null;
  }
  const numMatch = raw.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return null;
  const val = Number(numMatch[1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * Verifies that section marks across a Question Paper sum consistently to the
 * declared total/maximum marks (or blueprint total).
 */
export function verifyQuestionPaperMarksConsistency(
  blocks: ReadonlyArray<DocBlock>,
  declaredMaxMarks?: string | number
): MarksVerificationSummary {
  const sectionBreakdown: Array<{ title: string; marks: number }> = [];
  for (const block of blocks) {
    if (block.type === 'sectionBanner' && block.marksLabel) {
      const val = parseNumericMarksValue(block.marksLabel);
      if (val !== null && val > 0) {
        sectionBreakdown.push({ title: block.title, marks: val });
      }
    }
  }

  const sumOfSectionMarks = sectionBreakdown.reduce((acc, s) => acc + s.marks, 0);
  const declaredTotalMarks =
    typeof declaredMaxMarks === 'number'
      ? declaredMaxMarks
      : parseNumericMarksValue(declaredMaxMarks);

  if (sectionBreakdown.length === 0) {
    return {
      sectionBreakdown,
      sumOfSectionMarks: 0,
      declaredTotalMarks,
      isConsistent: true,
      summary: declaredTotalMarks
        ? `Total Marks: ${declaredTotalMarks}`
        : 'Section marks not explicitly totaled',
    };
  }

  if (declaredTotalMarks === null || declaredTotalMarks <= 0) {
    return {
      sectionBreakdown,
      sumOfSectionMarks,
      declaredTotalMarks: null,
      isConsistent: true,
      summary: `Section marks total: ${sumOfSectionMarks} Marks (${sectionBreakdown.length} sections)`,
    };
  }

  const isConsistent = Math.abs(sumOfSectionMarks - declaredTotalMarks) < 0.01;
  return {
    sectionBreakdown,
    sumOfSectionMarks,
    declaredTotalMarks,
    isConsistent,
    summary: isConsistent
      ? `Section marks verified: ${sumOfSectionMarks} / ${declaredTotalMarks} Marks`
      : `Section marks sum to ${sumOfSectionMarks} vs. declared ${declaredTotalMarks} Marks`,
  };
}

function extractTrailingQuestionMarks(
  rawText: string,
  enabled: boolean
): { text: string; marksLabel?: string } {
  if (!enabled) return { text: rawText };
  const match = rawText.match(
    /\s+(?:\*\*)?([\[(]\s*\d+(?:\s*(?:marks?|pts?|points?))?\s*[\])])(?:\*\*)?\.?$/i
  );
  if (!match || match.index === undefined) return { text: rawText };
  const cleaned = rawText.slice(0, match.index).trim();
  if (!cleaned) return { text: rawText };
  return {
    text: cleaned,
    marksLabel: match[1].replace(/\s+/g, ' ').trim(),
  };
}

const TRUE_FALSE_SUFFIX_RE =
  /\s*(?:_{2,}\s*)?(?:[\[(]\s*(?:true\s*[/|]\s*false|t\s*[/|]\s*f)\s*[\])]|(?:true\s*[/|]\s*false)\s*\??)\s*$/i;

function stripTrueFalseSuffix(text: string): { cleaned: string; hadExplicitMarker: boolean } {
  if (TRUE_FALSE_SUFFIX_RE.test(text)) {
    return {
      cleaned: text.replace(TRUE_FALSE_SUFFIX_RE, '').trim(),
      hadExplicitMarker: true,
    };
  }
  return { cleaned: text.trim(), hadExplicitMarker: false };
}

function isMatchingTableHeaders(headers: string[]): boolean {
  if (headers.length < 2 || headers.length > 3) return false;
  const h0 = headers[0].toLowerCase().trim();
  const hLast = headers[headers.length - 1].toLowerCase().trim();
  return (
    /(?:column\s*[a1i]|list\s*[a1i]|term|item|match)/.test(h0) &&
    /(?:column\s*[b2ii]|list\s*[b2ii]|definition|description|function|match)/.test(hLast)
  );
}

const DIAGRAM_MARKER_RE =
  /^(?:\[\s*(?:diagram|figure|sketch|drawing\s*space|label(?:ed)?\s*diagram)\s*(?::\s*([^\]]+))?\s*\]|(?:\*\*)?(?:Diagram(?:\s+Box|\s+Space|\s+Sketch)?|Draw\s+a\s+(?:neat\s+)?(?:labeled\s+)?diagram(?:\s+of)?)\s*(?:\*\*)?\s*:\s*(.+))$/i;

function parseExamSectionBanner(
  headingText: string,
  documentType?: ExportDocumentType
): { title: string; marksLabel?: string } | null {
  const isExamOrWorksheet =
    documentType === 'question_paper_generator' ||
    documentType === 'worksheet_generator' ||
    documentType === 'assessment_evaluation';
  if (!isExamOrWorksheet) return null;

  const clean = headingText.replace(/\*\*/g, '').trim();
  const isSectionLike = /^(?:section|part|group|unit)\s+[A-Z0-9IVX]+/i.test(clean);
  if (!isSectionLike) return null;

  // Extract trailing marks like "(20 Marks)", "[15 Marks]", "— 10 Marks", "– 10 × 1 = 10 Marks"
  const marksMatch = clean.match(
    /(?:\s*[-–—|]\s*|\s*[\[(])(\d+(?:\s*[x×*]\s*\d+\s*=\s*\d+)?\s*(?:marks?|pts?|points?))[\])]?$/i
  );
  if (marksMatch) {
    const title = clean.slice(0, marksMatch.index).replace(/[-–—:|]+$/, '').trim();
    return {
      title: title || clean,
      marksLabel: marksMatch[1].trim(),
    };
  }
  return { title: clean };
}

export interface ParseStructuredDocumentOptions {
  title: string;
  subtitle?: string;
  markdown: string;
  pageSize?: DocPageSize;
  documentType?: ExportDocumentType;
  templateMeta?: EducationalDocumentMeta;
  images?: DocImageData[];
  createdAt?: number;
}

/**
 * Parses Markdown into a deterministic StructuredDocument tree matching Android's
 * DocumentMarkdownParser, preserving exact LaTeX for native OMML/vector math rendering
 * and rich educational layouts (exam sections, MCQ grids, callout boxes, answer lines).
 */
export function parseMarkdownToStructuredDocument(
  options: ParseStructuredDocumentOptions
): StructuredDocument {
  const cleanTitle = options.title.trim() || 'CHATOFF AI Document';
  const cleanSubtitle = (options.subtitle ?? '').trim();
  const pageSize: DocPageSize = options.pageSize ?? 'A4';
  const documentType: ExportDocumentType = options.documentType ?? 'general';
  const markdown = sanitizeVisualResponse(options.markdown ?? '', false);

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let paraBuffer: string[] = [];

  const flushParagraph = () => {
    if (paraBuffer.length === 0) return;
    const grouped = splitLinesByDirection(paraBuffer);
    for (const seg of grouped) {
      const text = seg.content.trim();
      if (!text) continue;

      // Detect educational callout paragraphs (Definition:, Worked Example:, Important Note:, etc.)
      const callout =
        documentType !== 'general' ? classifyCalloutPrefix(text) : null;
      if (callout) {
        blocks.push({
          type: 'quoteBlock',
          variant: callout.variant,
          label: callout.label,
          runs: parseInlineRuns(callout.body),
          direction: seg.direction,
        });
      } else {
        blocks.push({
          type: 'paragraph',
          runs: parseInlineRuns(text),
          direction: seg.direction,
        });
      }
    }
    paraBuffer = [];
  };

  let i = 0;
  let inTrueFalseSection = false;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // Explicit page break markers (exact parity with Android)
    if (trimmed === '---pagebreak---' || trimmed === '\\pagebreak') {
      flushParagraph();
      blocks.push({ type: 'pageBreak' });
      i++;
      continue;
    }

    // Fenced code block OR inline educational visual block
    if (trimmed.startsWith('```')) {
      flushParagraph();
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      const rawFence = codeLines.join('\n');
      if (isVisualFenceLanguage(lang)) {
        const parsed = parseEducationalVisual(rawFence);
        if (parsed.ok) {
          const spec = parsed.spec;
          const summaryParts: string[] = [];
          if (spec.payload.kind === 'bar_chart') {
            summaryParts.push(
              spec.payload.items.map((it) => `${it.label} = ${it.value}`).join(', ')
            );
          } else if (spec.payload.kind === 'pie_chart') {
            summaryParts.push(
              spec.payload.slices.map((sl) => `${sl.label}: ${sl.value}`).join(', ')
            );
          } else if (spec.description) {
            summaryParts.push(spec.description);
          }
          blocks.push({
            type: 'diagramBox',
            title: `${spec.categoryLabel}: ${spec.title}`,
            instructions: summaryParts[0] ? parseInlineRuns(summaryParts[0]) : undefined,
            heightLines: 5,
            direction: 'ltr',
          });
        } else {
          blocks.push({
            type: 'diagramBox',
            title: parsed.titleHint || 'Educational Diagram',
            instructions: parseInlineRuns(parsed.reason),
            heightLines: 4,
            direction: 'ltr',
          });
        }
      } else if (
        (documentType === 'worksheet_generator' || documentType === 'question_paper_generator') &&
        (!lang || lang.toLowerCase() === 'text') &&
        rawFence.trim().length > 0 &&
        /^[+\-|_=┌┐└┘─│\s]+$/.test(rawFence)
      ) {
        // Convert ASCII-art empty sketch box (`+-----+ | | +-----+`) into a crisp Diagram Box
        blocks.push({
          type: 'diagramBox',
          title: 'Diagram / Sketch Space',
          heightLines: Math.min(Math.max(codeLines.length, 5), 9),
          direction: 'ltr',
        });
      } else {
        blocks.push({
          type: 'codeBlock',
          language: lang,
          code: rawFence,
        });
      }
      i++;
      continue;
    }

    // Display math block $$...$$
    if (trimmed.startsWith('$$')) {
      flushParagraph();
      const closeSameLine = trimmed.indexOf('$$', 2);
      if (closeSameLine !== -1) {
        const mathContent = trimmed.slice(2, closeSameLine).trim();
        const trailing = trimmed.slice(closeSameLine + 2).trim();
        if (trailing) {
          // Mixed line like "$$...$$ — **[1 Mark]**": preserve both equation and trailing note cleanly
          if (mathContent) {
            blocks.push({
              type: 'mathBlock',
              expression: formatLatexMath(mathContent),
              latex: mathContent,
            });
          }
          const cleanTrail = trailing.replace(/^[-–—:]\s*/, '').trim();
          if (cleanTrail) {
            blocks.push({
              type: 'paragraph',
              runs: parseInlineRuns(cleanTrail),
              direction: detectTextDirection(cleanTrail),
            });
          }
        } else if (mathContent) {
          blocks.push({
            type: 'mathBlock',
            expression: formatLatexMath(mathContent),
            latex: mathContent,
          });
        }
        i++;
        continue;
      }

      const mathLines: string[] = [];
      const rem = trimmed.slice(2).trim();
      if (rem) mathLines.push(rem);
      i++;
      while (i < lines.length && !lines[i].trim().includes('$$')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const closePos = lines[i].indexOf('$$');
        const closing = lines[i].slice(0, closePos).trim();
        if (closing) mathLines.push(closing);
      }
      const mathContent = mathLines.join('\n').trim();
      if (mathContent) {
        blocks.push({
          type: 'mathBlock',
          expression: formatLatexMath(mathContent),
          latex: mathContent,
        });
      }
      i++;
      continue;
    }

    // Display math block \[ ... \]
    if (trimmed.startsWith('\\[')) {
      flushParagraph();
      const closeSameLine = trimmed.indexOf('\\]', 2);
      if (closeSameLine !== -1) {
        const mathContent = trimmed.slice(2, closeSameLine).trim();
        const trailing = trimmed.slice(closeSameLine + 2).trim();
        if (mathContent) {
          blocks.push({
            type: 'mathBlock',
            expression: formatLatexMath(mathContent),
            latex: mathContent,
          });
        }
        const cleanTrail = trailing.replace(/^[-–—:]\s*/, '').trim();
        if (cleanTrail) {
          blocks.push({
            type: 'paragraph',
            runs: parseInlineRuns(cleanTrail),
            direction: detectTextDirection(cleanTrail),
          });
        }
        i++;
        continue;
      }

      const mathLines: string[] = [];
      const rem = trimmed.slice(2).trim();
      if (rem) mathLines.push(rem);
      i++;
      while (i < lines.length && !lines[i].trim().includes('\\]')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const closePos = lines[i].indexOf('\\]');
        const closing = lines[i].slice(0, closePos).trim();
        if (closing) mathLines.push(closing);
      }
      const mathContent = mathLines.join('\n').trim();
      if (mathContent) {
        blocks.push({
          type: 'mathBlock',
          expression: formatLatexMath(mathContent),
          latex: mathContent,
        });
      }
      i++;
      continue;
    }

    // Diagram / Sketch Box marker in worksheets & question papers
    if (
      documentType === 'worksheet_generator' ||
      documentType === 'question_paper_generator' ||
      documentType === 'lesson_plan_creator'
    ) {
      const diagMatch = trimmed.match(DIAGRAM_MARKER_RE);
      if (diagMatch) {
        flushParagraph();
        const detail = (diagMatch[1] ?? diagMatch[2] ?? '').trim();
        blocks.push({
          type: 'diagramBox',
          title: 'Diagram / Sketch Space',
          instructions: detail ? parseInlineRuns(detail) : undefined,
          heightLines: 6,
          direction: detectTextDirection(detail || 'Diagram'),
        });
        i++;
        continue;
      }
    }

    // Explicit student answer space lines in worksheets
    if (
      (documentType === 'worksheet_generator' || documentType === 'question_paper_generator') &&
      ANSWER_LINE_MARKER_RE.test(trimmed)
    ) {
      flushParagraph();
      let count = 1;
      const promptMatch = trimmed
        .replace(/[*_]/g, '')
        .trim()
        .match(/^(Answer|Working|Solution|Workspace|Working\s*Space)\s*:/i);
      while (i + 1 < lines.length && ANSWER_LINE_MARKER_RE.test(lines[i + 1].trim())) {
        count++;
        i++;
      }
      blocks.push({
        type: 'answerLines',
        lineCount: Math.max(count, promptMatch ? 3 : 3),
        promptLabel: promptMatch ? `${promptMatch[1]}:` : undefined,
      });
      i++;
      continue;
    }

    // Markdown table
    if (isTableStart(lines, i)) {
      flushParagraph();
      const headerCells = splitPipeRow(lines[i]);
      i += 2;
      const bodyRows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes('|') &&
        !lines[i].trim().startsWith('#')
      ) {
        const rowCells = splitPipeRow(lines[i]);
        if (rowCells.length > 0) bodyRows.push(rowCells);
        i++;
      }
      const combinedSample = [
        ...headerCells,
        ...bodyRows.slice(0, 3).flat(),
      ].join(' ');
      const matchingTable =
        (documentType === 'worksheet_generator' || documentType === 'question_paper_generator') &&
        isMatchingTableHeaders(headerCells);
      blocks.push({
        type: 'table',
        headers: headerCells.map((cell) => parseInlineRuns(cell)),
        rows: bodyRows.map((row) => row.map((cell) => parseInlineRuns(cell))),
        direction: detectTextDirection(combinedSample),
        isMatchingTable: matchingTable || undefined,
      });
      continue;
    }

    // Blockquote / Callout box
    if (trimmed.startsWith('>')) {
      flushParagraph();
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, '').trim());
        i++;
      }
      const qText = quoteLines.join('\n').trim();
      if (qText) {
        const classified = classifyCalloutPrefix(qText);
        if (classified) {
          blocks.push({
            type: 'quoteBlock',
            variant: classified.variant,
            label: classified.label,
            runs: parseInlineRuns(classified.body),
            direction: detectTextDirection(classified.body),
          });
        } else {
          blocks.push({
            type: 'quoteBlock',
            variant: 'quote',
            runs: parseInlineRuns(qText),
            direction: detectTextDirection(qText),
          });
        }
      }
      continue;
    }

    // Heading (# to ###, clamp ####..###### to level 3)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      const rawLevel = headingMatch[1].length;
      const level: 1 | 2 | 3 = rawLevel <= 1 ? 1 : rawLevel === 2 ? 2 : 3;
      const hText = headingMatch[2].trim();
      inTrueFalseSection = /\btrue\s*(?:or|\/|&)\s*false\b/i.test(hText);
      const banner = parseExamSectionBanner(hText, documentType);
      if (banner) {
        blocks.push({
          type: 'sectionBanner',
          title: banner.title,
          marksLabel: banner.marksLabel,
          direction: detectTextDirection(banner.title),
        });
      } else {
        blocks.push({
          type: 'heading',
          level,
          runs: parseInlineRuns(hText),
          direction: detectTextDirection(hText),
        });
      }
      i++;
      continue;
    }

    // Standalone Markdown hard-break backslash line `\` used as vertical spacer
    if (trimmed === '\\') {
      flushParagraph();
      i++;
      continue;
    }

    // Horizontal rule (---, ***, ___) — must come after ---pagebreak---
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: 'horizontalRule' });
      i++;
      continue;
    }

    // MCQ option group (multi-line OR single-line A) ... B) ... C) ... D) ...) for worksheets & question papers
    if (
      (documentType === 'worksheet_generator' || documentType === 'question_paper_generator') &&
      MCQ_OPTION_LINE_RE.test(trimmed)
    ) {
      const singleLineMcq = parseSingleLineMcqOptions(trimmed);
      if (singleLineMcq) {
        flushParagraph();
        blocks.push({ type: 'mcqOptions', options: singleLineMcq });
        i++;
        continue;
      }

      // Look ahead to ensure at least 2 consecutive MCQ options
      let look = i;
      const collected: McqOptionItem[] = [];
      while (look < lines.length) {
        const m = lines[look].trim().match(MCQ_OPTION_LINE_RE);
        if (!m) break;
        const optLabel = (m[1] ?? m[2] ?? '').toUpperCase();
        const optBody = m[3].trim();
        collected.push({
          label: optLabel,
          runs: parseInlineRuns(optBody),
          direction: detectTextDirection(optBody),
        });
        look++;
      }
      if (collected.length >= 2) {
        flushParagraph();
        blocks.push({ type: 'mcqOptions', options: collected });
        i = look;
        continue;
      }
    }

    // Bullet list
    const bulletMatch = trimmed.match(BULLET_LINE_RE);
    if (bulletMatch) {
      flushParagraph();
      const items: DocListItem[] = [];
      while (i < lines.length) {
        const lineT = lines[i].trim();
        // Stop bullet list if an MCQ option block begins
        if (
          (documentType === 'worksheet_generator' ||
            documentType === 'question_paper_generator') &&
          MCQ_OPTION_LINE_RE.test(lineT)
        ) {
          break;
        }
        const m = lineT.match(BULLET_LINE_RE);
        if (!m) break;
        const itemText = m[1].trim();
        items.push({
          runs: parseInlineRuns(itemText),
          direction: detectTextDirection(itemText),
        });
        i++;
      }
      if (items.length > 0) {
        blocks.push({ type: 'bulletList', items });
      }
      continue;
    }

    // Numbered list (also detects True/False question groups & right-aligned exam marks)
    const numberedMatch = trimmed.match(NUMBERED_LINE_RE);
    if (numberedMatch) {
      flushParagraph();
      const isExamOrWorksheet =
        documentType === 'worksheet_generator' || documentType === 'question_paper_generator';
      const rawItems: Array<{ marker: string; rawText: string; indentLevel: number }> = [];
      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        const m = curTrim.match(NUMBERED_LINE_RE);
        if (!m) {
          // Support indented roman/alpha sub-questions like "  (i) ..." or "  a) ..." inside Long Answer
          const subMatch =
            isExamOrWorksheet && /^\s{2,}/.test(curRaw)
              ? curTrim.match(/^(\([ivxIVX]+\)|[ivxIVX]+\)|\([a-z]\)|[a-z]\))\s+(.+)$/)
              : null;
          // Do not consume single-line MCQ options as sub-questions
          if (subMatch && !parseSingleLineMcqOptions(curTrim)) {
            // Also peek ahead: if consecutive lines are a), b), c), d) MCQ options, stop so mcqOptions block handles them
            const nextTrim = i + 1 < lines.length ? lines[i + 1].trim() : '';
            if (MCQ_OPTION_LINE_RE.test(curTrim) && MCQ_OPTION_LINE_RE.test(nextTrim)) {
              break;
            }
            rawItems.push({
              marker: subMatch[1],
              rawText: subMatch[2].trim(),
              indentLevel: 1,
            });
            i++;
            continue;
          }
          break;
        }
        rawItems.push({
          marker: `${m[1]}.`,
          rawText: m[2].trim(),
          indentLevel: 0,
        });
        i++;
      }

      if (rawItems.length > 0) {
        const allExplicitTf =
          isExamOrWorksheet &&
          rawItems.every((it) => stripTrueFalseSuffix(it.rawText).hadExplicitMarker);
        const treatAsTrueFalse =
          isExamOrWorksheet &&
          (allExplicitTf || (inTrueFalseSection && rawItems.every((it) => it.indentLevel === 0)));

        if (treatAsTrueFalse) {
          blocks.push({
            type: 'trueFalseList',
            items: rawItems.map((it) => {
              const { cleaned } = stripTrueFalseSuffix(it.rawText);
              return {
                marker: it.marker,
                runs: parseInlineRuns(cleaned),
                direction: detectTextDirection(cleaned),
              };
            }),
          });
        } else {
          blocks.push({
            type: 'numberedList',
            items: rawItems.map((it) => {
              const extracted = extractTrailingQuestionMarks(it.rawText, isExamOrWorksheet);
              return {
                marker: it.marker,
                marksLabel: extracted.marksLabel,
                indentLevel: it.indentLevel > 0 ? it.indentLevel : undefined,
                runs: parseInlineRuns(extracted.text),
                direction: detectTextDirection(extracted.text),
              };
            }),
          });
        }
      }
      continue;
    }

    // Blank line ends current paragraph
    if (!trimmed) {
      flushParagraph();
      i++;
      continue;
    }

    paraBuffer.push(rawLine);
    i++;
  }

  flushParagraph();

  // Append embedded images when supplied (e.g. from conversation attachments)
  if (options.images && options.images.length > 0) {
    for (const image of options.images) {
      blocks.push({ type: 'image', image });
    }
  }

  // Always preserve at least one block if input was blank
  if (blocks.length === 0) {
    blocks.push({
      type: 'paragraph',
      runs: [{ text: markdown.trim() || ' ' }],
      direction: detectTextDirection(markdown),
    });
  }

  const marksVerification =
    documentType === 'question_paper_generator'
      ? verifyQuestionPaperMarksConsistency(blocks, options.templateMeta?.maxMarks)
      : undefined;

  return {
    title: cleanTitle,
    subtitle: cleanSubtitle,
    pageSize,
    documentType,
    templateMeta: options.templateMeta,
    marksVerification,
    blocks,
    createdAt: options.createdAt ?? Date.now(),
  };
}

// ---------------------------------------------------------------------------
// Complete Conversation Export Formatter & Regenerate Prompt
// ---------------------------------------------------------------------------

function formatExportDateTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return new Date(timestamp).toISOString();
  }
}

/**
 * Strips any accidental internal/debug blocks while keeping all genuine educational content intact.
 */
function sanitizeExportMessageContent(content: string): string {
  return content
    .replace(/\[SYSTEM_PROMPT_START\][\s\S]*?\[SYSTEM_PROMPT_END\]/gi, '')
    .replace(/\[INTERNAL_DEBUG\][\s\S]*?\[\/INTERNAL_DEBUG\]/gi, '')
    .trim();
}

/**
 * Formats a complete conversation transcript for Word/PDF export.
 * Preserves message order, clearly separates Student questions and CHATOFF AI teacher responses,
 * includes subject identity and date/time, and excludes all internal prompts, API metadata, or secrets.
 */
export function buildConversationExportMarkdown(
  conversation: Pick<Conversation, 'title' | 'createdAt' | 'updatedAt'>,
  messages: ReadonlyArray<ChatMessage>,
  subjectDisplayName: string
): string {
  const lines: string[] = [];
  const exportedAt = formatExportDateTime(conversation.updatedAt || Date.now());
  lines.push(`# ${conversation.title.trim() || 'Study Conversation'}`);
  lines.push('');
  lines.push(`**Subject:** ${subjectDisplayName} · **Date:** ${exportedAt}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  for (const msg of messages) {
    const cleanContent = sanitizeExportMessageContent(msg.content);
    const hasAttachments = (msg.attachments?.length ?? 0) > 0;
    if (!cleanContent && !hasAttachments) continue;

    const speaker =
      msg.role === 'user' ? 'Student' : `CHATOFF AI (${subjectDisplayName})`;
    const turnTime = formatExportDateTime(msg.timestamp);
    lines.push(`## ${speaker}`);
    lines.push(`*${turnTime}*`);
    lines.push('');

    if (msg.attachments && msg.attachments.length > 0) {
      const names = msg.attachments.map((att) => att.fileName).join(', ');
      lines.push(`*Attachments: ${names}*`);
      lines.push('');
    }

    if (cleanContent) {
      lines.push(cleanContent);
      lines.push('');
    }
  }

  return lines.join('\n').trim();
}

/**
 * Exact Android ChatoffViewModel.regenerateAsDocument instruction string.
 */
export function buildRegenerateAsDocumentPrompt(titleHint: string): string {
  const safeTitle = (titleHint.trim() || 'Study Document').slice(0, 80);
  return (
    `Please rewrite and organize the previous content titled "${safeTitle}" as a clean, ` +
    `publication-ready educational document with a clear title, structured headings, ` +
    `bullet points, tables where helpful, and step-by-step explanations suitable for Word (.docx) and PDF export.`
  );
}

/**
 * Extracts embeddable PNG/JPEG image payloads from message attachments (browser Blob -> Uint8Array).
 */
export async function extractEmbeddableImagesFromAttachments(
  attachments: ReadonlyArray<ChatAttachment>,
  maxImages = 4
): Promise<DocImageData[]> {
  const out: DocImageData[] = [];
  for (const att of attachments) {
    if (out.length >= maxImages) break;
    if (att.type !== 'image' || !att.blob) continue;

    const mime = att.mimeType.toLowerCase();
    if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg') {
      const buf = new Uint8Array(await att.blob.arrayBuffer());
      out.push({
        bytes: buf,
        mimeType: mime === 'image/png' ? 'image/png' : 'image/jpeg',
        fileName: att.fileName,
        caption: att.fileName,
        width: att.width,
        height: att.height,
      });
    }
  }
  return out;
}
