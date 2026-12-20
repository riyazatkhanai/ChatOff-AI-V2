import { Fragment, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Lightbulb,
} from 'lucide-react';
import {
  findClosingDoubleDollar,
  findClosingEscapedDelimiter,
  findClosingSingleDollar,
  looksLikeInlineDollarMath,
  parseInlineMathSegments,
  stripMathForDirectionDetection,
} from '../services/mathLatexParser';
import {
  formatCodeLanguageLabel,
  tokenizeCode,
  type CodeTokenKind,
} from '../services/codeHighlighter';
import { MathFormula } from './MathFormula';
import {
  EducationalVisualCard,
  InvalidVisualFallback,
  StreamingVisualPlaceholder,
} from './EducationalVisualCard';
import {
  extractVisualTitleHint,
  isVisualFenceLanguage,
  parseEducationalVisual,
  sanitizeVisualResponse,
  type EducationalVisualSpec,
} from '../services/educationalVisualEngine';

export type TextDirection = 'rtl' | 'ltr';
export type TableColumnAlign = 'left' | 'center' | 'right' | 'auto';
export type CalloutVariant = 'important' | 'tip' | 'warning' | 'summary';

// ---------------------------------------------------------------------------
// TextDirectionUtils (ported from Android TextDirectionUtils.kt)
// ---------------------------------------------------------------------------

function isRtlCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0590 && cp <= 0x05ff) || // Hebrew
    (cp >= 0x0600 && cp <= 0x06ff) || // Arabic & Urdu (includes پ چ ژ گ ٹ ڈ ڑ ں ہ ھ ی ے)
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

function isLtrCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) || // Latin A-Z
    (cp >= 0x0061 && cp <= 0x007a) || // Latin a-z
    (cp >= 0x00c0 && cp <= 0x024f) || // Latin Extended
    (cp >= 0x0370 && cp <= 0x03ff) || // Greek
    (cp >= 0x0400 && cp <= 0x04ff) || // Cyrillic
    (cp >= 0x0900 && cp <= 0x097f) || // Devanagari (Hindi, Marathi, Sanskrit)
    (cp >= 0x0980 && cp <= 0x0dff) || // Indic & Sinhala scripts
    (cp >= 0x1e00 && cp <= 0x1eff) || // Latin Extended Additional
    (cp >= 0x4e00 && cp <= 0x9fff) // CJK Unified Ideographs
  );
}

function lineHasStrongDirectionalChars(line: string): boolean {
  const withoutMath = stripMathForDirectionDetection(line);
  for (const ch of withoutMath) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isRtlCodePoint(cp) || isLtrCodePoint(cp)) return true;
  }
  return false;
}

export function detectTextDirection(raw: string): TextDirection {
  if (!raw.trim()) return 'ltr';

  const cleaned = stripMathForDirectionDetection(raw)
    .replace(/^\s*(?:#{1,6}\s+|[-*+•]\s+|\d+[.)]\s+|[۰-۹]+[.)]\s+|[٠-٩]+[.)]\s+)/, '')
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
// Safe URL Sanitization for Markdown Links (http, https, mailto only)
// ---------------------------------------------------------------------------

export function sanitizeHrefUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  // Block whitespace/control characters that could smuggle schemes
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// LaTeX Math Formatting Fallback (ported from Android MarkdownText.kt)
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
  ['\\lambda', 'λ'],
  ['\\mu', 'μ'],
  ['\\sigma', 'σ'],
  ['\\omega', 'ω'],
  ['\\phi', 'φ'],
  ['\\Delta', 'Δ'],
  ['\\Sigma', 'Σ'],
  ['\\Omega', 'Ω'],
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
  ['\\int', '∫'],
  ['\\partial', '∂'],
  ['\\notin', '∉'],
  ['\\in', '∈'],
  ['\\subseteq', '⊆'],
  ['\\subset', '⊂'],
  ['\\cup', '∪'],
  ['\\cap', '∩'],
  ['\\forall', '∀'],
  ['\\exists', '∃'],
  ['\\leftrightarrow', '↔'],
  ['\\rightarrow', '→'],
  ['\\to', '→'],
  ['\\leftarrow', '←'],
  ['\\Leftrightarrow', '⇔'],
  ['\\Rightarrow', '⇒'],
  ['\\therefore', '∴'],
  ['\\because', '∵'],
  ['\\sin', 'sin'],
  ['\\cos', 'cos'],
  ['\\tan', 'tan'],
  ['\\log', 'log'],
  ['\\ln', 'ln'],
  ['\\lim', 'lim'],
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

const BLACKBOARD_BOLD_MAP: Record<string, string> = {
  R: 'ℝ',
  N: 'ℕ',
  Z: 'ℤ',
  Q: 'ℚ',
  C: 'ℂ',
};

export function formatLatexMath(expr: string): string {
  let s = expr.trim();

  // Format matrix/aligned/cases environments cleanly for aria-label & fallback
  s = s.replace(
    /\\begin\{([pbvBV]?matrix)\}([\s\S]*?)\\end\{\1\}/g,
    (_m, _env: string, body: string) => {
      const rows = body
        .split('\\\\')
        .map((r) =>
          r
            .split('&')
            .map((c) => c.trim())
            .filter(Boolean)
            .join(', ')
        )
        .filter(Boolean);
      return `[${rows.join('; ')}]`;
    }
  );
  s = s.replace(
    /\\begin\{(aligned|align\*?|gather\*?|cases)\}([\s\S]*?)\\end\{\1\}/g,
    (_m, _env: string, body: string) =>
      body
        .replace(/&/g, ' ')
        .replace(/\\\\/g, '; ')
        .trim()
  );

  // Blackboard bold (\mathbb{R} -> ℝ, etc.)
  s = s.replace(/\\mathbb\{([A-Za-z])\}/g, (_m, ch: string) => BLACKBOARD_BOLD_MAP[ch] ?? ch);

  // Apply 2 passes for nested fractions / roots / text / boxed
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)');
    s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, (_m, root: string, inner: string) => {
      return `${toSuperscript(root)}√(${inner})`;
    });
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    s = s.replace(/\\text\{([^{}]+)\}/g, '$1');
    s = s.replace(/\\boxed\{([^{}]+)\}/g, '[ $1 ]');
  }

  s = s.replace(/\^\{([^{}]+)\}/g, (_m, inner: string) => {
    return inner === '\\circ' ? '°' : toSuperscript(inner);
  });
  s = s.replace(/_\{([^{}]+)\}/g, (_m, inner: string) => toSubscript(inner));

  for (const [from, to] of LATEX_REPLACEMENTS) {
    s = s.split(from).join(to);
  }

  // Strip TeX spacing commands
  s = s.replace(/\\(?:quad|qquad|,|;|!|:)/g, ' ');

  return s.replace(/\s{2,}/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Safe Search Highlight Helper (Pure React nodes, zero HTML string injection)
// ---------------------------------------------------------------------------

function highlightPlainText(
  text: string,
  highlightQuery: string | undefined,
  isUserBubble: boolean,
  keyPrefix: string
): ReactNode {
  const q = highlightQuery?.trim();
  if (!q || !text) return text;

  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  if (!lowerText.includes(lowerQ)) return text;

  const parts: ReactNode[] = [];
  let cursor = 0;
  let partIdx = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(
        <Fragment key={`${keyPrefix}-t-${partIdx++}`}>{text.slice(cursor, matchIdx)}</Fragment>
      );
    }
    parts.push(
      <mark
        key={`${keyPrefix}-m-${partIdx++}`}
        className={
          isUserBubble
            ? 'rounded px-0.5 bg-[#FEF08A] text-[#0F172A] font-medium'
            : 'rounded px-0.5 bg-[#FEF08A] dark:bg-[#854D0E] text-[#0F172A] dark:text-[#FEF9C3]'
        }
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }

  if (cursor < text.length) {
    parts.push(<Fragment key={`${keyPrefix}-e`}>{text.slice(cursor)}</Fragment>);
  }
  return parts;
}

// ---------------------------------------------------------------------------
// Inline Parser (MathJax 3 + Semantic Markdown, zero raw Markdown leakage)
// ---------------------------------------------------------------------------

type InlineCloseToken = '***' | '___' | '**' | '__' | '~~' | '*' | '_' | '</u>';

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}

function findClosingInlineToken(
  text: string,
  start: number,
  token: InlineCloseToken
): number {
  const isCaseInsensitive = token === '</u>';
  const isUnderscore = token === '_' || token === '__' || token === '___';
  const n = text.length;
  let i = start;

  while (i < n) {
    const ch = text[i];

    // Skip escaped punctuation
    if (ch === '\\' && i + 1 < n && /[*_~`#[\]\\]/.test(text[i + 1])) {
      i += 2;
      continue;
    }

    // Skip inline code span
    if (ch === '`') {
      let tickCount = 1;
      while (i + tickCount < n && text[i + tickCount] === '`') tickCount++;
      const close = text.indexOf('`'.repeat(tickCount), i + tickCount);
      if (close !== -1) {
        i = close + tickCount;
        continue;
      }
      return -1;
    }

    // Skip \( ... \)
    if (ch === '\\' && i + 1 < n && text[i + 1] === '(') {
      const close = findClosingEscapedDelimiter(text, i + 2, ')');
      if (close !== -1) {
        i = close + 2;
        continue;
      }
    }

    // Skip \[ ... \]
    if (ch === '\\' && i + 1 < n && text[i + 1] === '[') {
      const close = findClosingEscapedDelimiter(text, i + 2, ']');
      if (close !== -1) {
        i = close + 2;
        continue;
      }
    }

    // Skip $$ ... $$
    if (ch === '$' && i + 1 < n && text[i + 1] === '$') {
      const close = findClosingDoubleDollar(text, i + 2);
      if (close !== -1) {
        i = close + 2;
        continue;
      }
    }

    // Skip $ ... $
    if (ch === '$') {
      const close = findClosingSingleDollar(text, i + 1);
      if (close !== -1 && looksLikeInlineDollarMath(text.slice(i + 1, close))) {
        i = close + 1;
        continue;
      }
    }

    if (isCaseInsensitive) {
      if (text.slice(i, i + token.length).toLowerCase() === token) {
        return i;
      }
    } else if (text.startsWith(token, i)) {
      if (isUnderscore && isWordChar(text[i + token.length])) {
        i++;
        continue;
      }
      // Avoid matching empty or space-preceded closing `*` / `_`
      if ((token === '*' || token === '_') && i > start && /\s/.test(text[i - 1])) {
        i++;
        continue;
      }
      return i;
    }

    i++;
  }
  return -1;
}

/**
 * Parses a Markdown inline link `[label](url)` starting at `idx`.
 * Skips code spans and math delimiters inside `label`.
 */
function parseMarkdownLinkAt(
  text: string,
  idx: number
): { label: string; url: string; nextIdx: number } | null {
  if (text[idx] !== '[') return null;
  const n = text.length;
  let i = idx + 1;
  let bracketDepth = 1;

  while (i < n && bracketDepth > 0) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < n) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      const close = text.indexOf('`', i + 1);
      if (close !== -1) {
        i = close + 1;
        continue;
      }
    }
    if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth--;
    i++;
  }

  if (bracketDepth !== 0) return null;
  const labelEnd = i - 1;
  if (text[i] !== '(') return null;

  let j = i + 1;
  let parenDepth = 1;
  while (j < n && parenDepth > 0) {
    const ch = text[j];
    if (ch === '\\' && j + 1 < n) {
      j += 2;
      continue;
    }
    if (ch === '\n') return null;
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    j++;
  }
  if (parenDepth !== 0) return null;

  const label = text.slice(idx + 1, labelEnd);
  const rawUrl = text.slice(i + 1, j - 1).trim();
  if (!label.trim() || !rawUrl) return null;
  // Strip optional Markdown link title: (https://example.com "Title")
  const urlOnly = rawUrl.split(/\s+/)[0].replace(/^<|>$/g, '');
  return { label, url: urlOnly, nextIdx: j };
}

function renderInline(
  text: string,
  highlightQuery: string | undefined,
  isUserBubble = false,
  depth = 0
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let plainBuf = '';
  let idx = 0;
  let key = 0;
  const n = text.length;

  const flushPlain = () => {
    if (!plainBuf) return;
    nodes.push(
      <Fragment key={key++}>
        {highlightPlainText(plainBuf, highlightQuery, isUserBubble, `p-${depth}-${key}`)}
      </Fragment>
    );
    plainBuf = '';
  };

  while (idx < n) {
    const ch = text[idx];

    // 1. `inline code` — ALWAYS stays strictly literal (never parsed as math or markdown)
    if (ch === '`') {
      let tickCount = 1;
      while (idx + tickCount < n && text[idx + tickCount] === '`') tickCount++;
      const delim = '`'.repeat(tickCount);
      const end = text.indexOf(delim, idx + tickCount);
      if (end !== -1 && end > idx + tickCount) {
        flushPlain();
        const inner = text.slice(idx + tickCount, end);
        nodes.push(
          <code
            key={key++}
            dir="ltr"
            className="px-1.5 py-0.5 rounded-md bg-[#E7F4ED] dark:bg-[#192A30] border border-[#D5E6DD]/70 dark:border-[#22363D] font-mono text-[0.87em] text-[#064E3B] dark:text-[#A7F3D0]"
          >
            {highlightPlainText(inner, highlightQuery, isUserBubble, `c-${depth}-${key}`)}
          </code>
        );
        idx = end + tickCount;
        continue;
      }
      plainBuf += delim;
      idx += tickCount;
      continue;
    }

    // 2. Escaped dollar sign `\$`
    if (ch === '\\' && idx + 1 < n && text[idx + 1] === '$') {
      plainBuf += '$';
      idx += 2;
      continue;
    }

    // 3. Inline LaTeX `\( ... \)`
    if (ch === '\\' && idx + 1 < n && text[idx + 1] === '(') {
      const end = findClosingEscapedDelimiter(text, idx + 2, ')');
      if (end !== -1) {
        const inner = text.slice(idx + 2, end).trim();
        if (inner) {
          flushPlain();
          nodes.push(
            <MathFormula
              key={key++}
              latex={inner}
              display={false}
              fallbackText={formatLatexMath(inner)}
            />
          );
          idx = end + 2;
          continue;
        }
      }
      plainBuf += ch;
      idx += 1;
      continue;
    }

    // 4. Display LaTeX `\[ ... \]` when inline (e.g., inside table cell / heading / list)
    if (ch === '\\' && idx + 1 < n && text[idx + 1] === '[') {
      const end = findClosingEscapedDelimiter(text, idx + 2, ']');
      if (end !== -1) {
        const inner = text.slice(idx + 2, end).trim();
        if (inner) {
          flushPlain();
          nodes.push(
            <MathFormula
              key={key++}
              latex={inner}
              display={true}
              fallbackText={formatLatexMath(inner)}
            />
          );
          idx = end + 2;
          continue;
        }
      }
      plainBuf += ch;
      idx += 1;
      continue;
    }

    // 5. Escaped Markdown punctuation (\*, \_, \#, \~, \`) outside LaTeX delimiters
    if (ch === '\\' && idx + 1 < n && /[*_~#`]/.test(text[idx + 1])) {
      plainBuf += text[idx + 1];
      idx += 2;
      continue;
    }

    // 6. Display LaTeX `$$ ... $$` when inline (e.g., inside table cell / heading)
    if (ch === '$' && idx + 1 < n && text[idx + 1] === '$') {
      const end = findClosingDoubleDollar(text, idx + 2);
      if (end !== -1) {
        const inner = text.slice(idx + 2, end).trim();
        if (inner) {
          flushPlain();
          nodes.push(
            <MathFormula
              key={key++}
              latex={inner}
              display={true}
              fallbackText={formatLatexMath(inner)}
            />
          );
          idx = end + 2;
          continue;
        }
      }
      plainBuf += '$$';
      idx += 2;
      continue;
    }

    // 7. Unambiguous single-dollar inline math `$ ... $`
    if (ch === '$') {
      const end = findClosingSingleDollar(text, idx + 1);
      if (end !== -1) {
        const inner = text.slice(idx + 1, end);
        if (looksLikeInlineDollarMath(inner)) {
          flushPlain();
          const trimmedMath = inner.trim();
          nodes.push(
            <MathFormula
              key={key++}
              latex={trimmedMath}
              display={false}
              fallbackText={formatLatexMath(trimmedMath)}
            />
          );
          idx = end + 1;
          continue;
        }
      }
      plainBuf += ch;
      idx += 1;
      continue;
    }

    // 8. Markdown link `[label](url)` with strict safe-URL validation
    if (depth < 4 && ch === '[') {
      const link = parseMarkdownLinkAt(text, idx);
      if (link) {
        flushPlain();
        const safeHref = sanitizeHrefUrl(link.url);
        if (safeHref) {
          nodes.push(
            <a
              key={key++}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#059669] dark:text-[#10B981] underline decoration-[#059669]/45 dark:decoration-[#10B981]/50 underline-offset-[3px] hover:decoration-[#059669] dark:hover:decoration-[#10B981] transition-colors"
            >
              {renderInline(link.label, highlightQuery, isUserBubble, depth + 1)}
            </a>
          );
        } else {
          // Unsafe URL scheme (javascript:, data:, etc.) -> render label safely as plain text
          nodes.push(
            <Fragment key={key++}>
              {renderInline(link.label, highlightQuery, isUserBubble, depth + 1)}
            </Fragment>
          );
        }
        idx = link.nextIdx;
        continue;
      }
    }

    // 9. ***bold italic*** or ___bold italic___
    if (depth < 4 && (text.startsWith('***', idx) || text.startsWith('___', idx))) {
      const tok = text.startsWith('***', idx) ? '***' : '___';
      const end = findClosingInlineToken(text, idx + 3, tok);
      if (end !== -1 && end > idx + 3) {
        flushPlain();
        const inner = text.slice(idx + 3, end);
        nodes.push(
          <strong key={key++} className="font-semibold italic text-inherit">
            {renderInline(inner, highlightQuery, isUserBubble, depth + 1)}
          </strong>
        );
        idx = end + 3;
        continue;
      }
      plainBuf += tok;
      idx += 3;
      continue;
    }

    // 10. **bold** or __bold__
    if (
      depth < 4 &&
      (text.startsWith('**', idx) ||
        (text.startsWith('__', idx) && !isWordChar(text[idx - 1])))
    ) {
      const tok = text.startsWith('**', idx) ? '**' : '__';
      const end = findClosingInlineToken(text, idx + 2, tok);
      if (end !== -1 && end > idx + 2) {
        flushPlain();
        const inner = text.slice(idx + 2, end);
        nodes.push(
          <strong key={key++} className="font-semibold text-inherit">
            {renderInline(inner, highlightQuery, isUserBubble, depth + 1)}
          </strong>
        );
        idx = end + 2;
        continue;
      }
      plainBuf += tok;
      idx += 2;
      continue;
    }

    // 11. ~~strikethrough~~
    if (depth < 4 && text.startsWith('~~', idx)) {
      const end = findClosingInlineToken(text, idx + 2, '~~');
      if (end !== -1 && end > idx + 2) {
        flushPlain();
        const inner = text.slice(idx + 2, end);
        nodes.push(
          <del key={key++} className="line-through opacity-75">
            {renderInline(inner, highlightQuery, isUserBubble, depth + 1)}
          </del>
        );
        idx = end + 2;
        continue;
      }
      plainBuf += '~~';
      idx += 2;
      continue;
    }

    // 12. <u>underline</u> (pure React <u>, supports equations inside)
    if (depth < 4 && text.slice(idx, idx + 3).toLowerCase() === '<u>') {
      const end = findClosingInlineToken(text, idx + 3, '</u>');
      if (end !== -1) {
        flushPlain();
        const inner = text.slice(idx + 3, end);
        nodes.push(
          <u key={key++} className="underline underline-offset-2">
            {renderInline(inner, highlightQuery, isUserBubble, depth + 1)}
          </u>
        );
        idx = end + 4;
        continue;
      }
      plainBuf += text.slice(idx, idx + 3);
      idx += 3;
      continue;
    }

    // 13. *italic* or _italic_ (word-boundary safe so snake_case stays literal)
    if (
      depth < 4 &&
      ((ch === '*' && !/\s/.test(text[idx + 1] ?? '')) ||
        (ch === '_' && !isWordChar(text[idx - 1]) && !/\s/.test(text[idx + 1] ?? '')))
    ) {
      const tok = ch === '*' ? '*' : '_';
      const end = findClosingInlineToken(text, idx + 1, tok);
      if (end !== -1 && end > idx + 1) {
        flushPlain();
        const inner = text.slice(idx + 1, end);
        nodes.push(
          <em key={key++} className="italic">
            {renderInline(inner, highlightQuery, isUserBubble, depth + 1)}
          </em>
        );
        idx = end + 1;
        continue;
      }
      plainBuf += ch;
      idx += 1;
      continue;
    }

    plainBuf += ch;
    idx += 1;
  }

  flushPlain();
  return nodes;
}

// ---------------------------------------------------------------------------
// Semantic Educational Block Parser (Phase 10 + MathJax 3 + RTL Parity)
// ---------------------------------------------------------------------------

export interface ListItemNode {
  text: string;
  marker?: string;
  direction: TextDirection;
  subItems?: ListItemNode[];
}

export interface StepItemNode {
  label: string;
  numberLabel: string;
  title: string;
  bodyBlocks: MarkdownBlock[];
  direction: TextDirection;
}

export interface ExampleSectionNode {
  kind: 'problem' | 'solution' | 'answer';
  label: string;
  blocks: MarkdownBlock[];
  direction: TextDirection;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string; direction: TextDirection }
  | { type: 'paragraph'; text: string; direction: TextDirection }
  | { type: 'list'; ordered: boolean; items: ListItemNode[]; direction: TextDirection }
  | {
      type: 'definition';
      kicker: string;
      term: string;
      body: string;
      direction: TextDirection;
    }
  | {
      type: 'example';
      title: string;
      sections: ExampleSectionNode[];
      direction: TextDirection;
    }
  | {
      type: 'steps';
      items: StepItemNode[];
      direction: TextDirection;
    }
  | {
      type: 'callout';
      variant: CalloutVariant;
      label: string;
      body: string;
      listItems?: ListItemNode[];
      direction: TextDirection;
    }
  | { type: 'blockquote'; text: string; direction: TextDirection }
  | {
      type: 'table';
      headers: string[];
      rows: string[][];
      alignments: TableColumnAlign[];
      isMinimalDataTable: boolean;
    }
  | { type: 'code'; language: string; code: string }
  | { type: 'math'; expression: string }
  | { type: 'streaming-math'; rawExpression: string }
  | { type: 'visual'; spec: EducationalVisualSpec }
  | { type: 'visual-streaming'; titleHint: string }
  | { type: 'visual-invalid'; titleHint: string; reason: string }
  | { type: 'hr' };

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

function parseTableAlignments(sepLine: string): TableColumnAlign[] {
  return splitPipeRow(sepLine).map((cell) => {
    const t = cell.trim();
    const left = t.startsWith(':');
    const right = t.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return 'auto';
  });
}

function isMarkdownTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const header = lines[index].trim();
  const sep = lines[index + 1].trim();
  if (!header.includes('|') || !sep.includes('|')) return false;
  const cells = splitPipeRow(sep);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function stripSurroundingBold(text: string): string {
  const t = text.trim();
  if (t.startsWith('**') && t.endsWith('**') && t.length > 4) {
    return t.slice(2, -2).trim();
  }
  if (t.startsWith('__') && t.endsWith('__') && t.length > 4) {
    return t.slice(2, -2).trim();
  }
  return t;
}

function matchUnorderedItem(rawLine: string): { indent: number; text: string } | null {
  const m = rawLine.match(/^(\s*)(?:[-*+•])\s+(.+)$/);
  if (!m) return null;
  // Avoid matching horizontal rules (`---`, `***`)
  if (/^(\s*)(?:-{3,}|\*{3,})\s*$/.test(rawLine)) return null;
  return { indent: m[1].replace(/\t/g, '  ').length, text: m[2].trim() };
}

function matchOrderedItem(rawLine: string): { indent: number; marker: string; text: string } | null {
  const m = rawLine.match(/^(\s*)(\d+|[۰-۹]+|[٠-٩]+)[.)]\s+(.+)$/);
  if (!m) return null;
  return { indent: m[1].replace(/\t/g, '  ').length, marker: m[2], text: m[3].trim() };
}

function matchStepHeader(trimmed: string): {
  label: string;
  numberLabel: string;
  title: string;
  inlineBody: string;
} | null {
  const cleaned = trimmed.replace(/^#{2,4}\s+/, '').trim();
  // Match "Step 1: Title" or "**Step 1:** Explanation" or "**Step 1 — Title**" or "مرحلہ 1: ..."
  const m = cleaned.match(
    /^(?:\*\*|__)?(Step|Stage|مرحلہ|الخطوة)\s*(\d+|[۰-۹]+|[٠-٩]+)(?:\*\*|__)?(?:\s*[:\-–—.]\s*(?:\*\*|__)?(.*))?$/i
  );
  if (!m) return null;
  const word = m[1];
  const num = m[2];
  let rest = (m[3] ?? '').trim();
  // Clean stray closing bold marker right after colon or at end
  if (rest.startsWith('**') && !rest.slice(2).includes('**')) {
    rest = rest.slice(2).trim();
  }
  if (rest.endsWith('**') && !rest.slice(0, -2).includes('**')) {
    rest = rest.slice(0, -2).trim();
  }
  // If rest splits into "Short Title — details" or "**Short Title**: details", separate cleanly
  const boldPrefix = rest.match(/^\*\*([^*]{2,64})\*\*\s*[:\-–—.]?\s*(.*)$/);
  if (boldPrefix) {
    return {
      label: `${word} ${num}`,
      numberLabel: num,
      title: boldPrefix[1].trim(),
      inlineBody: boldPrefix[2].trim(),
    };
  }
  if (rest.length <= 72 && !rest.includes('. ')) {
    return {
      label: `${word} ${num}`,
      numberLabel: num,
      title: stripSurroundingBold(rest),
      inlineBody: '',
    };
  }
  return {
    label: `${word} ${num}`,
    numberLabel: num,
    title: '',
    inlineBody: rest,
  };
}

interface CalloutMatch {
  variant: CalloutVariant;
  label: string;
  body: string;
}

const CALLOUT_PREFIX_PATTERNS: ReadonlyArray<{
  variant: CalloutVariant;
  regex: RegExp;
}> = [
  {
    variant: 'warning',
    regex:
      /^(?:\*\*|__)?(Warning|Caution|Common Mistake|Common Mistakes|Avoid|Be Careful|انتباہ|عام غلطی|تنبيه)\s*(?:\*\*|__)?\s*[:\-–—]\s*(?:\*\*|__)?\s*(.*)$/i,
  },
  {
    variant: 'tip',
    regex:
      /^(?:\*\*|__)?(Learning Tip|Study Tip|Pro Tip|Quick Tip|Tip|Hint|مشورہ|نصيحة)\s*(?:\*\*|__)?\s*[:\-–—]\s*(?:\*\*|__)?\s*(.*)$/i,
  },
  {
    variant: 'summary',
    regex:
      /^(?:\*\*|__)?(Summary|Conclusion|Key Takeaways|Quick Recap|In Short|Recap|خلاصہ|نتیجہ|الخلاصة)\s*(?:\*\*|__)?\s*[:\-–—]?\s*(?:\*\*|__)?\s*(.*)$/i,
  },
  {
    variant: 'important',
    regex:
      /^(?:\*\*|__)?(Important|Key Point|Key Rule|Key Fact|Rule|Remember|Note|Formula|اہم نکتہ|نوٹ|قانون|ملاحظة|مهم)\s*(?:\*\*|__)?\s*[:\-–—]\s*(?:\*\*|__)?\s*(.*)$/i,
  },
];

function matchCalloutLead(trimmed: string): CalloutMatch | null {
  for (const { variant, regex } of CALLOUT_PREFIX_PATTERNS) {
    const m = trimmed.match(regex);
    if (!m) continue;
    const rawLabel = m[1].trim();
    const rawBody = (m[2] ?? '').trim();
    // Require either a colon/dash separator or a known summary heading alone
    const hasExplicitSeparator = /[:\-–—]/.test(trimmed.slice(0, rawLabel.length + 8));
    if (!hasExplicitSeparator && variant !== 'summary') continue;
    if (!hasExplicitSeparator && rawBody.length > 0) continue;
    return {
      variant,
      label: rawLabel,
      body: rawBody,
    };
  }
  return null;
}

function matchDefinitionLead(trimmed: string): {
  kicker: string;
  term: string;
  body: string;
} | null {
  // Explicit "Definition: ..." or "**Definition — Photosynthesis:** ..."
  const explicit = trimmed.match(
    /^(?:\*\*|__)?(Definition|تعریف|التعريف)(?:\s*(?:—|–|-|of)\s*([^:*_]{1,64}))?(?:\*\*|__)?\s*[:\-–—]\s*(?:\*\*|__)?\s*(.+)$/i
  );
  if (explicit) {
    return {
      kicker: explicit[1].trim(),
      term: (explicit[2] ?? '').trim(),
      body: explicit[3].trim(),
    };
  }
  return null;
}

function matchExampleHeader(trimmed: string): {
  title: string;
  inlineBody: string;
} | null {
  const cleaned = trimmed.replace(/^#{2,4}\s+/, '').trim();
  const m = cleaned.match(
    /^(?:\*\*|__)?(Example(?:\s+\d+)?|Worked Example(?:\s+\d+)?|Sample Problem(?:\s+\d+)?|مثال(?:\s+[۰-۹\d]+)?)(?:\s*[:\-–—]\s*([^*\n]{1,60}))?(?:\*\*|__)?\s*[:\-–—]?\s*(.*)$/i
  );
  if (!m) return null;
  const baseLabel = m[1].trim();
  const extraTitle = (m[2] ?? '').trim();
  const rest = (m[3] ?? '').trim();

  // Distinguish "**Example:** Find the value of 12 × 8." from an ordinary prose sentence like "Example problems are helpful."
  const isBoldOrHeading =
    trimmed.startsWith('**') ||
    trimmed.startsWith('__') ||
    trimmed.startsWith('#') ||
    new RegExp(`^${baseLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:[:\\-–—]|$)`, 'i').test(
      cleaned
    );
  if (!isBoldOrHeading) return null;

  // If the captured `extraTitle` actually looks like the problem statement (contains math or >5 words or ends with ?/.)
  if (
    extraTitle &&
    (extraTitle.includes('\\(') ||
      extraTitle.includes('$') ||
      /[?.]$/.test(extraTitle) ||
      extraTitle.split(/\s+/).length > 6)
  ) {
    return {
      title: baseLabel,
      inlineBody: rest ? `${extraTitle} ${rest}` : extraTitle,
    };
  }

  return {
    title: extraTitle ? `${baseLabel} — ${extraTitle}` : baseLabel,
    inlineBody: rest,
  };
}

function matchExampleSubLabel(trimmed: string): {
  kind: 'solution' | 'answer';
  label: string;
  inlineBody: string;
} | null {
  const mSol = trimmed.match(
    /^(?:\*\*|__)?(Solution|Working|Explanation|حل|الحل)(?:\*\*|__)?\s*[:\-–—]?\s*(?:\*\*|__)?\s*(.*)$/i
  );
  if (mSol) {
    const hasSepOrAlone =
      trimmed.startsWith('**') ||
      trimmed.startsWith('__') ||
      /[:\-–—]/.test(trimmed.slice(0, mSol[1].length + 6)) ||
      !mSol[2].trim();
    if (hasSepOrAlone) {
      return { kind: 'solution', label: mSol[1].trim(), inlineBody: mSol[2].trim() };
    }
  }
  const mAns = trimmed.match(
    /^(?:\*\*|__)?(Answer|Final Answer|Result|جواب|الإجابة)(?:\*\*|__)?\s*[:\-–—]\s*(?:\*\*|__)?\s*(.+)$/i
  );
  if (mAns) {
    const cleanBody = mAns[2].trim().replace(/(?:\*\*|__)$/, '').trim();
    return { kind: 'answer', label: mAns[1].trim(), inlineBody: cleanBody };
  }
  return null;
}

function isStructuralBoundary(lines: string[], idx: number): boolean {
  if (idx >= lines.length) return true;
  const t = lines[idx].trim();
  if (!t) return false;
  if (t.startsWith('```')) return true;
  if (/^#{1,6}\s+/.test(t)) return true;
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) return true;
  if (isMarkdownTableStart(lines, idx)) return true;
  if (matchCalloutLead(t)) return true;
  if (matchDefinitionLead(t)) return true;
  if (matchExampleHeader(t)) return true;
  if (matchStepHeader(t)) return true;
  return false;
}

function parseListBlock(
  lines: string[],
  startIdx: number,
  ordered: boolean
): { items: ListItemNode[]; nextIdx: number } {
  const items: ListItemNode[] = [];
  let i = startIdx;
  const baseIndent =
    (ordered ? matchOrderedItem(lines[startIdx]) : matchUnorderedItem(lines[startIdx]))?.indent ??
    0;

  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) break;

    const uMatch = matchUnorderedItem(raw);
    const oMatch = matchOrderedItem(raw);
    const matched = ordered ? oMatch ?? (uMatch && uMatch.indent > baseIndent ? uMatch : null) : uMatch ?? (oMatch && oMatch.indent > baseIndent ? oMatch : null);
    if (!matched) break;

    const isNested = matched.indent >= baseIndent + 2 && items.length > 0;
    const itemText = matched.text;
    const itemNode: ListItemNode = {
      text: itemText,
      marker: oMatch && matched === oMatch ? oMatch.marker : undefined,
      direction: detectTextDirection(itemText),
    };

    if (isNested) {
      const parent = items[items.length - 1];
      if (!parent.subItems) parent.subItems = [];
      parent.subItems.push(itemNode);
    } else {
      items.push(itemNode);
    }
    i++;
  }

  return { items, nextIdx: i };
}

export function parseMarkdownBlocks(
  input: string,
  allowEducationalBlocks = true,
  isStreaming = false
): MarkdownBlock[] {
  if (!input.trim()) {
    return [{ type: 'paragraph', text: '', direction: 'ltr' }];
  }

  const sanitizedInput = sanitizeVisualResponse(input, isStreaming);
  const lines = sanitizedInput.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const grouped = splitLinesByDirection(paragraphBuffer);
    for (const seg of grouped) {
      // Promote completed embedded display math (\[ ... \] or $$ ... $$) to standalone
      // horizontally scrollable math blocks so wide equations never overflow mobile screens.
      const inlineSegs = parseInlineMathSegments(seg.content);
      const hasEmbeddedDisplay = inlineSegs.some((s) => s.type === 'math' && s.isDisplay);
      if (!hasEmbeddedDisplay) {
        blocks.push({ type: 'paragraph', text: seg.content, direction: seg.direction });
      } else {
        let accum = '';
        const flushAccum = () => {
          const prose = accum.trim();
          if (prose) {
            blocks.push({
              type: 'paragraph',
              text: prose,
              direction: detectTextDirection(prose),
            });
          }
          accum = '';
        };
        for (const s of inlineSegs) {
          if (s.type === 'text') {
            accum += s.value;
          } else if (s.isDisplay) {
            flushAccum();
            blocks.push({ type: 'math', expression: s.latex });
          } else {
            accum += `\\(${s.latex}\\)`;
          }
        }
        flushAccum();
      }
    }
    paragraphBuffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // 1. Fenced code block OR inline educational visual block (streaming-safe)
    if (trimmed.startsWith('```')) {
      flushParagraph();
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      let foundClose = false;
      while (i < lines.length) {
        if (lines[i].trim().startsWith('```')) {
          foundClose = true;
          i++;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      const rawContent = codeLines.join('\n');
      if (isVisualFenceLanguage(lang)) {
        if (!foundClose) {
          blocks.push({
            type: 'visual-streaming',
            titleHint: extractVisualTitleHint(rawContent),
          });
        } else {
          const parsed = parseEducationalVisual(rawContent);
          if (parsed.ok) {
            blocks.push({ type: 'visual', spec: parsed.spec });
          } else {
            blocks.push({
              type: 'visual-invalid',
              titleHint: parsed.titleHint,
              reason: parsed.reason,
            });
          }
        }
      } else {
        blocks.push({ type: 'code', language: lang, code: rawContent });
      }
      continue;
    }

    // 2. Display math block ($$...$$) — supports single-line, multi-line & mid-stream unclosed
    if (
      trimmed.startsWith('$$') &&
      (trimmed.endsWith('$$') || trimmed.indexOf('$$', 2) === -1)
    ) {
      flushParagraph();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const mathContent = trimmed.slice(2, -2).trim();
        if (mathContent) blocks.push({ type: 'math', expression: mathContent });
        i++;
      } else {
        const mathLines: string[] = [];
        const firstRemainder = trimmed.slice(2).trim();
        if (firstRemainder) mathLines.push(firstRemainder);
        i++;
        let foundClosing = false;
        while (i < lines.length) {
          const curTrim = lines[i].trim();
          if (curTrim.endsWith('$$')) {
            const closing = curTrim.slice(0, -2).trim();
            if (closing) mathLines.push(closing);
            foundClosing = true;
            i++;
            break;
          }
          mathLines.push(lines[i]);
          i++;
        }
        const mathContent = mathLines.join('\n').trim();
        if (mathContent) {
          blocks.push(
            foundClosing
              ? { type: 'math', expression: mathContent }
              : { type: 'streaming-math', rawExpression: mathContent }
          );
        }
      }
      continue;
    }

    // 3. Display math block (\[...\]) — supports single-line, multi-line & mid-stream unclosed
    if (
      trimmed.startsWith('\\[') &&
      (trimmed.endsWith('\\]') || trimmed.indexOf('\\]', 2) === -1)
    ) {
      flushParagraph();
      if (trimmed.length > 4 && trimmed.endsWith('\\]')) {
        const mathContent = trimmed.slice(2, -2).trim();
        if (mathContent) blocks.push({ type: 'math', expression: mathContent });
        i++;
      } else {
        const mathLines: string[] = [];
        const firstRemainder = trimmed.slice(2).trim();
        if (firstRemainder) mathLines.push(firstRemainder);
        i++;
        let foundClosing = false;
        while (i < lines.length) {
          const curTrim = lines[i].trim();
          if (curTrim.endsWith('\\]')) {
            const closing = curTrim.slice(0, -2).trim();
            if (closing) mathLines.push(closing);
            foundClosing = true;
            i++;
            break;
          }
          mathLines.push(lines[i]);
          i++;
        }
        const mathContent = mathLines.join('\n').trim();
        if (mathContent) {
          blocks.push(
            foundClosing
              ? { type: 'math', expression: mathContent }
              : { type: 'streaming-math', rawExpression: mathContent }
          );
        }
      }
      continue;
    }

    // 4. Markdown table
    if (isMarkdownTableStart(lines, i)) {
      flushParagraph();
      const headers = splitPipeRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes('|') &&
        !lines[i].trim().startsWith('#')
      ) {
        const rowCells = splitPipeRow(lines[i]);
        if (rowCells.length > 0) rows.push(rowCells);
        i++;
      }
      const isMinimalDataTable =
        headers.length <= 2 &&
        rows.length <= 4 &&
        rows.every((row) => row.every((cell) => cell.length <= 28));
      blocks.push({ type: 'table', headers, rows, alignments, isMinimalDataTable });
      continue;
    }

    // 5. Blockquote
    if (trimmed.startsWith('>')) {
      flushParagraph();
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, '').trim());
        i++;
      }
      const qText = quoteLines.join('\n').trim();
      if (qText) {
        blocks.push({
          type: 'blockquote',
          text: qText,
          direction: detectTextDirection(qText),
        });
      }
      continue;
    }

    // 6. Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 7. Setext Heading (single short line followed by === or ---)
    if (
      paragraphBuffer.length === 0 &&
      trimmed &&
      trimmed.length <= 90 &&
      i + 1 < lines.length &&
      /^(=+|-+)$/.test(lines[i + 1].trim()) &&
      lines[i + 1].trim().length >= 3 &&
      !matchUnorderedItem(rawLine) &&
      !matchOrderedItem(rawLine)
    ) {
      const level: 1 | 2 = lines[i + 1].trim().startsWith('=') ? 1 : 2;
      blocks.push({
        type: 'heading',
        level,
        text: trimmed,
        direction: detectTextDirection(trimmed),
      });
      i += 2;
      continue;
    }

    // 8. Educational Step-by-Step Sequence (2+ consecutive Step N blocks)
    if (allowEducationalBlocks && matchStepHeader(trimmed)) {
      const stepItems: StepItemNode[] = [];
      let cursor = i;

      while (cursor < lines.length) {
        while (cursor < lines.length && !lines[cursor].trim()) cursor++;
        if (cursor >= lines.length) break;
        const header = matchStepHeader(lines[cursor].trim());
        if (!header) break;
        cursor++;

        const bodyLines: string[] = [];
        if (header.inlineBody) bodyLines.push(header.inlineBody);

        while (cursor < lines.length) {
          const curTrim = lines[cursor].trim();
          if (!curTrim) {
            // Peek ahead: if next non-empty line is another step or structural boundary, end this step
            let peek = cursor + 1;
            while (peek < lines.length && !lines[peek].trim()) peek++;
            if (peek >= lines.length || matchStepHeader(lines[peek].trim()) || isStructuralBoundary(lines, peek)) {
              cursor++;
              break;
            }
            // Keep at most one blank line inside a step if followed by math/continuation
            if (lines[peek].trim().startsWith('\\[') || lines[peek].trim().startsWith('$$')) {
              bodyLines.push('');
              cursor++;
              continue;
            }
            cursor++;
            break;
          }
          if (matchStepHeader(curTrim) || isStructuralBoundary(lines, cursor)) break;
          bodyLines.push(lines[cursor]);
          cursor++;
        }

        const rawBody = bodyLines.join('\n').trim();
        const bodyBlocks = rawBody ? parseMarkdownBlocks(rawBody, false) : [];
        stepItems.push({
          label: header.label,
          numberLabel: header.numberLabel,
          title: header.title,
          bodyBlocks,
          direction: detectTextDirection(`${header.title} ${rawBody}`),
        });
      }

      if (stepItems.length >= 2) {
        flushParagraph();
        blocks.push({
          type: 'steps',
          items: stepItems,
          direction: stepItems[0].direction,
        });
        i = cursor;
        continue;
      }
      // Single isolated "Step 1" line -> fall through cleanly to standard heading/paragraph
    }

    // 9. Worked Example Block (**Example:** ... optionally followed by **Solution:** and **Answer:**)
    if (allowEducationalBlocks && matchExampleHeader(trimmed)) {
      const exHeader = matchExampleHeader(trimmed)!;
      flushParagraph();
      const sections: ExampleSectionNode[] = [];
      let currentKind: 'problem' | 'solution' | 'answer' = 'problem';
      let currentLabel = exHeader.title;
      let currentLines: string[] = exHeader.inlineBody ? [exHeader.inlineBody] : [];

      const pushSection = () => {
        const joined = currentLines.join('\n').trim();
        if (!joined) return;
        sections.push({
          kind: currentKind,
          label: currentLabel,
          blocks: parseMarkdownBlocks(joined, false),
          direction: detectTextDirection(joined),
        });
        currentLines = [];
      };

      i++;
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (!curTrim) {
          // Peek ahead to see if Solution / Answer / Math continues this example
          let peek = i + 1;
          while (peek < lines.length && !lines[peek].trim()) peek++;
          if (peek >= lines.length) {
            i++;
            break;
          }
          const peekTrim = lines[peek].trim();
          const isSub = Boolean(matchExampleSubLabel(peekTrim));
          const isMath = peekTrim.startsWith('\\[') || peekTrim.startsWith('$$');
          const needsInitialBody = sections.length === 0 && currentLines.length === 0 && !isStructuralBoundary(lines, peek);
          if (isSub || isMath || needsInitialBody) {
            i++;
            continue;
          }
          i++;
          break;
        }

        const sub = matchExampleSubLabel(curTrim);
        if (sub) {
          pushSection();
          currentKind = sub.kind;
          currentLabel = sub.label;
          if (sub.inlineBody) currentLines.push(sub.inlineBody);
          i++;
          if (sub.kind === 'answer' && sub.inlineBody) {
            pushSection();
            break;
          }
          continue;
        }

        if (isStructuralBoundary(lines, i)) break;

        // Capture multi-line display math inside the example cleanly
        if (curTrim.startsWith('\\[') || curTrim.startsWith('$$')) {
          const closer = curTrim.startsWith('\\[') ? '\\]' : '$$';
          currentLines.push(lines[i]);
          i++;
          if (!(curTrim.length > 4 && curTrim.endsWith(closer))) {
            while (i < lines.length) {
              currentLines.push(lines[i]);
              if (lines[i].trim().endsWith(closer)) {
                i++;
                break;
              }
              i++;
            }
          }
          continue;
        }

        currentLines.push(lines[i]);
        i++;
      }

      pushSection();

      if (sections.length > 0) {
        blocks.push({
          type: 'example',
          title: exHeader.title,
          sections,
          direction: detectTextDirection(
            `${exHeader.title} ${sections[0]?.label ?? ''}`
          ),
        });
        continue;
      }
      // If nothing followed, render title as clean H3 heading
      blocks.push({
        type: 'heading',
        level: 3,
        text: exHeader.title,
        direction: detectTextDirection(exHeader.title),
      });
      continue;
    }

    // 10. Explicit Definition Block (Definition: ... or **Term**\n<Term> is ...)
    if (allowEducationalBlocks) {
      const defLead = matchDefinitionLead(trimmed);
      if (defLead) {
        flushParagraph();
        blocks.push({
          type: 'definition',
          kicker: defLead.kicker,
          term: defLead.term,
          body: defLead.body,
          direction: detectTextDirection(`${defLead.term} ${defLead.body}`),
        });
        i++;
        continue;
      }

      // Pattern: standalone bold term line (**Photosynthesis**) followed by "<Term> is / refers to / means ..."
      const standaloneTerm = trimmed.match(/^\*\*([A-Za-z0-9\u0600-\u06FF\s'-]{2,48})\*\*$/);
      if (standaloneTerm && paragraphBuffer.length === 0) {
        let peek = i + 1;
        while (peek < lines.length && !lines[peek].trim()) peek++;
        if (peek < lines.length) {
          const nextTrim = lines[peek].trim();
          const termText = standaloneTerm[1].trim();
          const escapedTerm = termText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const looksLikeDefBody =
            new RegExp(
              `^(?:\\*\\*)?(?:An?|The)?\\s*${escapedTerm}(?:\\*\\*)?\\s+(?:is|are|refers to|means|can be defined as|represents)\\b`,
              'i'
            ).test(nextTrim) ||
            new RegExp(`^${escapedTerm}\\s+(?:وہ|ایک|سے مراد|هو|هي)`).test(nextTrim);
          if (looksLikeDefBody && !isStructuralBoundary(lines, peek)) {
            flushParagraph();
            blocks.push({
              type: 'definition',
              kicker: detectTextDirection(nextTrim) === 'rtl' ? 'تعریف' : 'Definition',
              term: termText,
              body: nextTrim,
              direction: detectTextDirection(nextTrim),
            });
            i = peek + 1;
            continue;
          }
        }
      }
    }

    // 11. Semantic Educational Callout (Note / Important / Tip / Warning / Common Mistake / Summary)
    if (allowEducationalBlocks) {
      const callout = matchCalloutLead(trimmed);
      if (callout) {
        flushParagraph();
        let body = callout.body;
        let listItems: ListItemNode[] | undefined;
        i++;

        // If Summary/Conclusion/Note has its explanation or revision list immediately below, group it cleanly
        if (!body) {
          while (i < lines.length && !lines[i].trim()) i++;
          if (i < lines.length) {
            const nextRaw = lines[i];
            if (matchUnorderedItem(nextRaw)) {
              const parsed = parseListBlock(lines, i, false);
              listItems = parsed.items;
              i = parsed.nextIdx;
            } else if (matchOrderedItem(nextRaw)) {
              const parsed = parseListBlock(lines, i, true);
              listItems = parsed.items;
              i = parsed.nextIdx;
            } else if (!isStructuralBoundary(lines, i)) {
              const collected: string[] = [];
              while (i < lines.length && lines[i].trim() && !isStructuralBoundary(lines, i)) {
                collected.push(lines[i].trim());
                i++;
              }
              body = collected.join('\n');
            }
          }
        } else if (callout.variant === 'summary') {
          // Optional revision bullet list right below a summary lead line
          let peek = i;
          while (peek < lines.length && !lines[peek].trim()) peek++;
          if (peek < lines.length && matchUnorderedItem(lines[peek])) {
            const parsed = parseListBlock(lines, peek, false);
            if (parsed.items.length >= 2) {
              listItems = parsed.items;
              i = parsed.nextIdx;
            }
          }
        }

        if (body || (listItems && listItems.length > 0)) {
          blocks.push({
            type: 'callout',
            variant: callout.variant,
            label: callout.label,
            body,
            listItems,
            direction: detectTextDirection(
              body || listItems?.map((it) => it.text).join(' ') || callout.label
            ),
          });
          continue;
        }
      }
    }

    // 12. ATX Headings (# to ###### — clamped cleanly to levels 1–4, trailing # stripped)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?$/);
    if (headingMatch) {
      flushParagraph();
      const rawLevel = headingMatch[1].length;
      const level = (rawLevel <= 4 ? rawLevel : 4) as 1 | 2 | 3 | 4;
      const headingText = headingMatch[2].trim();
      blocks.push({
        type: 'heading',
        level,
        text: headingText,
        direction: detectTextDirection(headingText),
      });
      i++;
      continue;
    }

    // 13. Unordered List (normalizes single-item bullet without sub-items to clean paragraph!)
    if (matchUnorderedItem(rawLine)) {
      flushParagraph();
      const parsed = parseListBlock(lines, i, false);
      if (parsed.items.length === 1 && !parsed.items[0].subItems?.length) {
        // Part 5 strict rule: avoid one-item bullet lists
        const only = parsed.items[0];
        blocks.push({
          type: 'paragraph',
          text: only.text,
          direction: only.direction,
        });
      } else if (parsed.items.length > 0) {
        blocks.push({
          type: 'list',
          ordered: false,
          items: parsed.items,
          direction: parsed.items[0].direction,
        });
      }
      i = parsed.nextIdx;
      continue;
    }

    // 14. Ordered List (numbered sequence / steps)
    if (matchOrderedItem(rawLine)) {
      flushParagraph();
      const parsed = parseListBlock(lines, i, true);
      if (parsed.items.length === 1 && !parsed.items[0].subItems?.length) {
        const only = parsed.items[0];
        blocks.push({
          type: 'paragraph',
          text: only.text,
          direction: only.direction,
        });
      } else if (parsed.items.length > 0) {
        blocks.push({
          type: 'list',
          ordered: true,
          items: parsed.items,
          direction: parsed.items[0].direction,
        });
      }
      i = parsed.nextIdx;
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      i++;
      continue;
    }

    paragraphBuffer.push(rawLine);
    i++;
  }

  flushParagraph();
  if (blocks.length === 0) {
    return [{ type: 'paragraph', text: input, direction: detectTextDirection(input) }];
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// Syntax-Highlighted Educational Code Block with Copy Action
// ---------------------------------------------------------------------------

const CODE_TOKEN_CLASS: Record<CodeTokenKind, string> = {
  plain: 'text-[#0F172A] dark:text-[#EDF4F0]',
  keyword: 'text-[#059669] dark:text-[#10B981] font-semibold',
  string: 'text-[#B45309] dark:text-[#FBBF24]',
  comment: 'text-[#475569] dark:text-[#94A8A0] italic',
  number: 'text-[#0284C7] dark:text-[#38BDF8]',
  function: 'text-[#4F46E5] dark:text-[#A5B4FC]',
  type: 'text-[#0E7490] dark:text-[#67E8F9]',
  operator: 'text-[#475569] dark:text-[#94A8A0]',
};

function CodeBlockView({
  language,
  code,
  highlightQuery,
  blockIdx,
}: {
  language: string;
  code: string;
  highlightQuery?: string;
  blockIdx: number;
}) {
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => tokenizeCode(code, language), [code, language]);
  const languageLabel = useMemo(() => formatCodeLanguageLabel(language), [language]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  return (
    <div
      dir="ltr"
      data-edu-block="code"
      className="w-full rounded-xl bg-[#F4FAF7] dark:bg-[#0B1215] border border-[#D5E6DD] dark:border-[#22363D] overflow-hidden text-left my-1"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-1.5 bg-[#E7F4ED]/70 dark:bg-[#192A30]/80 border-b border-[#D5E6DD] dark:border-[#22363D]">
        <span className="text-xs font-medium text-[#475569] dark:text-[#94A8A0] select-none">
          {languageLabel}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          className="inline-flex items-center gap-1.5 min-h-[32px] px-2 py-1 rounded-md text-xs font-medium text-[#475569] dark:text-[#94A8A0] hover:text-[#0F172A] dark:hover:text-[#EDF4F0] hover:bg-white/70 dark:hover:bg-[#121E23] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#059669] dark:text-[#10B981]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 font-mono text-[13px] leading-[1.6] text-[#0F172A] dark:text-[#EDF4F0]">
        <code>
          {tokens.map((tok, tIdx) => (
            <span key={tIdx} className={CODE_TOKEN_CLASS[tok.kind]}>
              {highlightPlainText(tok.value, highlightQuery, false, `code-${blockIdx}-${tIdx}`)}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Table Renderer (matching Android MarkdownTableRenderer + Phase 10 polish)
// ---------------------------------------------------------------------------

function MarkdownTable({
  headers,
  rows,
  alignments,
  isMinimalDataTable,
  highlightQuery,
}: {
  headers: string[];
  rows: string[][];
  alignments: TableColumnAlign[];
  isMinimalDataTable: boolean;
  highlightQuery?: string;
}) {
  const colCount = Math.max(
    headers.length,
    rows.reduce((max, r) => Math.max(max, r.length), 0),
    1
  );

  const colMinWidth =
    colCount <= 2 ? 'min-w-[132px]' : colCount === 3 ? 'min-w-[120px]' : 'min-w-[116px]';

  const headerBg = isMinimalDataTable
    ? 'bg-[#E7F4ED] dark:bg-[#192A30] text-[#0F172A] dark:text-[#EDF4F0]'
    : 'bg-[#059669] dark:bg-[#10B981] text-white dark:text-[#042F21]';

  const resolveAlignClass = (colIdx: number, dir: TextDirection) => {
    const a = alignments[colIdx] ?? 'auto';
    if (a === 'center') return 'text-center';
    if (a === 'right') return 'text-right';
    if (a === 'left') return 'text-left';
    return dir === 'rtl' ? 'text-right' : 'text-left';
  };

  return (
    <div
      data-table-style={isMinimalDataTable ? 'minimal' : 'educational'}
      className="w-full rounded-xl border border-[#D5E6DD] dark:border-[#22363D] bg-white dark:bg-[#121E23] overflow-hidden my-1"
    >
      <div className="w-full overflow-x-auto">
        <table className="w-full border-collapse text-[0.92em] tabular-nums">
          {headers.length > 0 && (
            <thead>
              <tr className={headerBg}>
                {Array.from({ length: colCount }).map((_, c) => {
                  const cellText = headers[c] ?? '';
                  const dir = detectTextDirection(cellText);
                  return (
                    <th
                      key={c}
                      dir={dir}
                      className={`${colMinWidth} px-3.5 py-2.5 font-semibold align-top border-b border-[#D5E6DD] dark:border-[#22363D] ${resolveAlignClass(
                        c,
                        dir
                      )}`}
                    >
                      {renderInline(cellText, highlightQuery, !isMinimalDataTable)}
                    </th>
                  );
                })}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className={
                  rIdx % 2 === 1
                    ? 'bg-[#E7F4ED]/35 dark:bg-[#192A30]/45'
                    : 'bg-white dark:bg-[#121E23]'
                }
              >
                {Array.from({ length: colCount }).map((_, c) => {
                  const cellText = row[c] ?? '';
                  const dir = detectTextDirection(cellText);
                  return (
                    <td
                      key={c}
                      dir={dir}
                      className={`${colMinWidth} px-3.5 py-2.5 align-top border-t border-[#D5E6DD] dark:border-[#22363D] text-[#0F172A] dark:text-[#EDF4F0] ${resolveAlignClass(
                        c,
                        dir
                      )} ${dir === 'rtl' ? 'leading-[1.75]' : 'leading-[1.6]'}`}
                    >
                      {renderInline(cellText, highlightQuery)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Semantic Callout Styling Map (Distinct by Meaning, Zero Thick Left Bars)
// ---------------------------------------------------------------------------

const CALLOUT_STYLES: Record<
  CalloutVariant,
  {
    container: string;
    label: string;
    Icon: typeof BookOpen;
  }
> = {
  important: {
    container:
      'bg-[#E7F4ED]/55 dark:bg-[#10372B]/55 border-[#059669]/25 dark:border-[#10B981]/30',
    label: 'text-[#064E3B] dark:text-[#A7F3D0]',
    Icon: BookOpen,
  },
  tip: {
    container:
      'bg-[#EFF6FF]/75 dark:bg-[#0F2430]/75 border-[#0284C7]/25 dark:border-[#38BDF8]/30',
    label: 'text-[#0369A1] dark:text-[#7DD3FC]',
    Icon: Lightbulb,
  },
  warning: {
    container:
      'bg-[#FFFBEB]/90 dark:bg-[#2A2112]/75 border-[#D97706]/30 dark:border-[#F59E0B]/35',
    label: 'text-[#B45309] dark:text-[#FCD34D]',
    Icon: AlertTriangle,
  },
  summary: {
    container:
      'bg-[#F4FAF7] dark:bg-[#192A30]/70 border-[#D5E6DD] dark:border-[#22363D]',
    label: 'text-[#064E3B] dark:text-[#A7F3D0]',
    Icon: CheckCircle2,
  },
};

// ---------------------------------------------------------------------------
// Recursive Block List Renderer (Used by Top-Level, Examples, and Steps)
// ---------------------------------------------------------------------------

function renderListItems(
  items: ListItemNode[],
  ordered: boolean,
  highlightQuery: string | undefined,
  keyPrefix: string
) {
  const ListTag = ordered ? 'ol' : 'ul';
  const dir = items[0]?.direction ?? 'ltr';
  return (
    <ListTag
      dir={dir}
      className={`edu-list ${
        ordered ? 'edu-list-ol list-decimal tabular-nums' : 'edu-list-ul list-disc'
      } ps-5 space-y-1.5 ${dir === 'rtl' ? 'text-right' : 'text-left'}`}
    >
      {items.map((item, idx) => (
        <li
          key={`${keyPrefix}-${idx}`}
          dir={item.direction}
          className={`ps-1 break-words ${
            item.direction === 'rtl' ? 'text-right leading-[1.82]' : 'text-left leading-[1.7]'
          }`}
        >
          <span>{renderInline(item.text, highlightQuery)}</span>
          {item.subItems && item.subItems.length > 0 && (
            <div className="mt-1.5">
              {renderListItems(item.subItems, false, highlightQuery, `${keyPrefix}-${idx}-sub`)}
            </div>
          )}
        </li>
      ))}
    </ListTag>
  );
}

function renderBlocks(
  blocks: MarkdownBlock[],
  highlightQuery: string | undefined,
  keyPrefix: string
): ReactNode[] {
  return blocks.map((block, idx) => {
    const k = `${keyPrefix}-${idx}`;
    switch (block.type) {
      case 'heading': {
        const align = block.direction === 'rtl' ? 'text-right' : 'text-left';
        const content = renderInline(block.text, highlightQuery);
        if (block.level === 1) {
          return (
            <h1
              key={k}
              dir={block.direction}
              className={`edu-h1 font-display font-bold tracking-tight text-balance text-[#0F172A] dark:text-[#EDF4F0] pb-2 border-b border-[#D5E6DD]/80 dark:border-[#22363D] mt-5 first:mt-0 mb-1 break-words ${align}`}
            >
              {content}
            </h1>
          );
        }
        if (block.level === 2) {
          return (
            <h2
              key={k}
              dir={block.direction}
              className={`edu-h2 font-display font-bold tracking-tight text-balance text-[#0F172A] dark:text-[#EDF4F0] mt-5 first:mt-0 mb-0.5 break-words ${align}`}
            >
              {content}
            </h2>
          );
        }
        if (block.level === 3) {
          return (
            <h3
              key={k}
              dir={block.direction}
              className={`edu-h3 font-display font-semibold tracking-tight text-[#0F172A] dark:text-[#EDF4F0] mt-4 first:mt-0 break-words ${align}`}
            >
              {content}
            </h3>
          );
        }
        return (
          <h4
            key={k}
            dir={block.direction}
            className={`edu-h4 font-display font-semibold text-[#0F172A] dark:text-[#EDF4F0] mt-3.5 first:mt-0 break-words ${align}`}
          >
            {content}
          </h4>
        );
      }

      case 'paragraph': {
        const isRtl = block.direction === 'rtl';
        return (
          <p
            key={k}
            dir={block.direction}
            className={`edu-p whitespace-pre-wrap break-words ${
              isRtl ? 'text-right leading-[1.85]' : 'text-left leading-[1.72]'
            }`}
          >
            {renderInline(block.text, highlightQuery)}
          </p>
        );
      }

      case 'list':
        return (
          <div key={k} className="my-0.5">
            {renderListItems(block.items, block.ordered, highlightQuery, k)}
          </div>
        );

      case 'definition': {
        const isRtl = block.direction === 'rtl';
        return (
          <section
            key={k}
            dir={block.direction}
            data-edu-block="definition"
            className={`rounded-xl border border-[#D5E6DD] dark:border-[#22363D] bg-[#F4FAF7]/90 dark:bg-[#192A30]/55 px-4 py-3 space-y-1.5 ${
              isRtl ? 'text-right' : 'text-left'
            }`}
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-xs font-semibold text-[#059669] dark:text-[#10B981]">
                {block.kicker}
              </span>
              {block.term && (
                <>
                  <span aria-hidden="true" className="text-xs text-[#475569] dark:text-[#94A8A0]">
                    ·
                  </span>
                  <span className="font-display font-bold text-[1.06em] text-[#0F172A] dark:text-[#EDF4F0]">
                    {renderInline(block.term, highlightQuery)}
                  </span>
                </>
              )}
            </div>
            <p
              className={`edu-p text-[#0F172A] dark:text-[#EDF4F0] break-words ${
                isRtl ? 'leading-[1.85]' : 'leading-[1.7]'
              }`}
            >
              {renderInline(block.body, highlightQuery)}
            </p>
          </section>
        );
      }

      case 'example': {
        const isRtl = block.direction === 'rtl';
        return (
          <section
            key={k}
            dir={block.direction}
            data-edu-block="example"
            className={`rounded-xl border border-[#D5E6DD] dark:border-[#22363D] bg-[#F4FAF7]/75 dark:bg-[#192A30]/45 px-4 py-3.5 space-y-3 ${
              isRtl ? 'text-right' : 'text-left'
            }`}
          >
            {block.sections.map((sec, sIdx) => {
              const secRtl = sec.direction === 'rtl';
              if (sec.kind === 'answer') {
                return (
                  <div
                    key={`${k}-sec-${sIdx}`}
                    dir={sec.direction}
                    className={`pt-2.5 border-t border-[#D5E6DD]/80 dark:border-[#22363D] flex flex-wrap items-baseline gap-2 ${
                      secRtl ? 'text-right' : 'text-left'
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
                      {sec.label}:
                    </span>
                    <div className="font-semibold text-[#0F172A] dark:text-[#EDF4F0] space-y-1.5 min-w-0">
                      {renderBlocks(sec.blocks, highlightQuery, `${k}-ans-${sIdx}`)}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={`${k}-sec-${sIdx}`}
                  dir={sec.direction}
                  className={
                    sIdx > 0
                      ? 'pt-2.5 border-t border-[#D5E6DD]/70 dark:border-[#22363D]/80 space-y-1.5'
                      : 'space-y-1.5'
                  }
                >
                  <div className="text-xs font-semibold text-[#059669] dark:text-[#10B981]">
                    {sec.label}
                  </div>
                  <div className="space-y-2">
                    {renderBlocks(sec.blocks, highlightQuery, `${k}-ex-${sIdx}`)}
                  </div>
                </div>
              );
            })}
          </section>
        );
      }

      case 'steps': {
        const isRtl = block.direction === 'rtl';
        return (
          <ol
            key={k}
            dir={block.direction}
            data-edu-block="steps"
            className={`space-y-3 my-1 ${isRtl ? 'text-right' : 'text-left'}`}
          >
            {block.items.map((step, sIdx) => (
              <li
                key={`${k}-st-${sIdx}`}
                dir={step.direction}
                className="flex items-start gap-3"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex h-6 min-w-[24px] px-1.5 shrink-0 items-center justify-center rounded-md bg-[#E7F4ED] dark:bg-[#10372B] text-xs font-semibold tabular-nums text-[#064E3B] dark:text-[#A7F3D0]"
                >
                  {step.numberLabel}
                </span>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="font-display font-semibold text-[1.02em] text-[#0F172A] dark:text-[#EDF4F0] leading-snug">
                    <span>{step.label}</span>
                    {step.title && (
                      <>
                        <span aria-hidden="true" className="mx-1.5 text-[#475569] dark:text-[#94A8A0] font-normal">
                          ·
                        </span>
                        <span>{renderInline(step.title, highlightQuery)}</span>
                      </>
                    )}
                  </div>
                  {step.bodyBlocks.length > 0 && (
                    <div className="space-y-2 text-[#0F172A] dark:text-[#EDF4F0]">
                      {renderBlocks(step.bodyBlocks, highlightQuery, `${k}-stb-${sIdx}`)}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        );
      }

      case 'callout': {
        const isRtl = block.direction === 'rtl';
        const style = CALLOUT_STYLES[block.variant];
        const IconComp = style.Icon;
        return (
          <aside
            key={k}
            dir={block.direction}
            data-edu-block={`callout-${block.variant}`}
            className={`rounded-xl border px-4 py-3 space-y-1.5 ${style.container} ${
              isRtl ? 'text-right' : 'text-left'
            }`}
          >
            <div className={`flex items-center gap-2 text-xs font-semibold ${style.label}`}>
              <IconComp className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{block.label}</span>
            </div>
            {block.body && (
              <p
                className={`edu-p text-[#0F172A] dark:text-[#EDF4F0] whitespace-pre-wrap break-words ${
                  isRtl ? 'leading-[1.85]' : 'leading-[1.7]'
                }`}
              >
                {renderInline(block.body, highlightQuery)}
              </p>
            )}
            {block.listItems && block.listItems.length > 0 && (
              <div className="pt-0.5">
                {renderListItems(block.listItems, false, highlightQuery, `${k}-cl`)}
              </div>
            )}
          </aside>
        );
      }

      case 'blockquote': {
        const isRtl = block.direction === 'rtl';
        return (
          <blockquote
            key={k}
            dir={block.direction}
            className={`rounded-xl border border-[#D5E6DD] dark:border-[#22363D] bg-[#F4FAF7]/80 dark:bg-[#192A30]/50 px-4 py-3 italic text-[#475569] dark:text-[#EDF4F0]/90 whitespace-pre-wrap break-words ${
              isRtl ? 'text-right leading-[1.82]' : 'text-left leading-[1.7]'
            }`}
          >
            {renderInline(block.text, highlightQuery)}
          </blockquote>
        );
      }

      case 'table':
        return (
          <MarkdownTable
            key={k}
            headers={block.headers}
            rows={block.rows}
            alignments={block.alignments}
            isMinimalDataTable={block.isMinimalDataTable}
            highlightQuery={highlightQuery}
          />
        );

      case 'code':
        return (
          <CodeBlockView
            key={k}
            language={block.language}
            code={block.code}
            highlightQuery={highlightQuery}
            blockIdx={idx}
          />
        );

      case 'math': {
        const formatted = formatLatexMath(block.expression);
        return (
          <div
            key={k}
            dir="ltr"
            className="rounded-xl border border-[#D5E6DD] dark:border-[#22363D] bg-[var(--color-primary-container)]/50 overflow-hidden text-left max-w-full my-1"
          >
            <div className="chatoff-math-block w-full min-w-0 px-4 py-3 text-[#0F172A] dark:text-[#EDF4F0]">
              <MathFormula
                latex={block.expression}
                display={true}
                fallbackText={formatted}
              />
            </div>
          </div>
        );
      }

      case 'streaming-math': {
        const formatted = formatLatexMath(block.rawExpression);
        return (
          <div
            key={k}
            dir="ltr"
            data-mathjax-streaming="true"
            className="rounded-xl border border-[#D5E6DD]/80 dark:border-[#22363D] bg-[var(--color-primary-container)]/35 overflow-hidden text-left max-w-full my-1"
          >
            <div className="chatoff-math-block w-full min-w-0 px-4 py-3 font-serif text-[15px] sm:text-base font-medium text-[#0F172A]/90 dark:text-[#EDF4F0]/90 whitespace-pre-wrap">
              {highlightPlainText(formatted, highlightQuery, false, `smath-${k}`)}
            </div>
          </div>
        );
      }

      case 'visual':
        return <EducationalVisualCard key={k} spec={block.spec} />;

      case 'visual-streaming':
        return <StreamingVisualPlaceholder key={k} titleHint={block.titleHint} />;

      case 'visual-invalid':
        return <InvalidVisualFallback key={k} titleHint={block.titleHint} />;

      case 'hr':
        return (
          <hr
            key={k}
            className="border-0 border-t border-[#D5E6DD] dark:border-[#22363D] my-4"
          />
        );
    }
  });
}

// ---------------------------------------------------------------------------
// Public Components: MarkdownContent & DirectionalPlainText
// ---------------------------------------------------------------------------

export function MarkdownContent({
  text,
  highlightQuery,
  isStreaming = false,
}: {
  text: string;
  highlightQuery?: string;
  isStreaming?: boolean;
}) {
  const blocks = useMemo(() => parseMarkdownBlocks(text, true, isStreaming), [text, isStreaming]);

  return (
    <div
      className="chat-prose edu-prose space-y-3.5 min-w-0 max-w-full"
      data-streaming={isStreaming ? 'true' : undefined}
    >
      {renderBlocks(blocks, highlightQuery, 'b')}
    </div>
  );
}

/**
 * Renders plain user text with automatic per-paragraph Urdu/Arabic RTL and English/Hindi LTR support,
 * matching Android DirectionalPlainMessageText.
 */
export function DirectionalPlainText({
  text,
  highlightQuery,
}: {
  text: string;
  highlightQuery?: string;
}) {
  const segments = useMemo(() => {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    return splitLinesByDirection(lines);
  }, [text]);

  return (
    <div className="chat-prose space-y-1.5">
      {segments.map((seg, idx) => {
        const isRtl = seg.direction === 'rtl';
        return (
          <p
            key={idx}
            dir={seg.direction}
            className={`whitespace-pre-wrap break-words ${
              isRtl ? 'text-right leading-[1.78]' : 'text-left leading-[1.65]'
            }`}
          >
            {highlightPlainText(seg.content, highlightQuery, true, `u-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
