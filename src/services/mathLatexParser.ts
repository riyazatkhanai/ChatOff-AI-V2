/**
 * Pure TypeScript LaTeX delimiter parser, streaming-safe splitter, RTL BiDi helper,
 * and input sanitizer for CHATOFF AI Web Preview (parity with Android MathLatexParser.kt).
 */

export type InlineMathSegment =
  | { type: 'text'; value: string }
  | { type: 'math'; latex: string; isDisplay: boolean };

export const MAX_LATEX_LENGTH = 4096;
export const MAX_BRACE_DEPTH = 48;

const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// Block HTML/JS/extension macros that must never execute in MathJax
const DANGEROUS_MACRO_REGEX =
  /\\(?:href|url|class|style|cssId|require|unicode|mmlToken)\b/i;

const DANGEROUS_SCHEME_REGEX = /(?:javascript|vbscript|data)\s*:/i;

const HTML_TAG_INJECTION_REGEX =
  /<\s*\/?\s*(?:script|iframe|object|embed|svg|img|style|link|meta)\b/i;

const STRIP_MATH_FOR_BIDI_REGEX =
  /\\\(.+?\\\)|\\\[.+?\\\]|\$\$.+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$/gs;

/**
 * Checks that `{ ... }` braces and `\begin{env} ... \end{env}` pairs are balanced
 * and within safe nesting limits so incomplete streaming chunks or brace bombs
 * never reach MathJax.
 */
export function hasBalancedBracesAndEnvironments(latex: string): boolean {
  let braceDepth = 0;
  for (let i = 0; i < latex.length; i++) {
    const ch = latex[i];
    if (ch === '\\') {
      i++; // Skip escaped char (\{, \}, \\)
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      if (braceDepth > MAX_BRACE_DEPTH) return false;
    } else if (ch === '}') {
      braceDepth--;
      if (braceDepth < 0) return false;
    }
  }
  if (braceDepth !== 0) return false;

  const envStack: string[] = [];
  const envRegex = /\\(begin|end)\{([A-Za-z*]+)\}/g;
  let match: RegExpExecArray | null = envRegex.exec(latex);
  while (match !== null) {
    const kind = match[1];
    const envName = match[2];
    if (kind === 'begin') {
      if (envStack.length >= 16) return false;
      envStack.push(envName);
    } else {
      if (envStack.length === 0 || envStack.pop() !== envName) return false;
    }
    match = envRegex.exec(latex);
  }
  return envStack.length === 0;
}

/**
 * Validates and sanitizes LaTeX before passing to the local MathJax 3 SVG converter.
 * Returns null if empty, oversized, unbalanced, or unsafe so the caller falls back cleanly.
 */
export function sanitizeLatexForMathJax(rawLatex: string): string | null {
  if (!rawLatex || !rawLatex.trim()) return null;
  const stripped = rawLatex.replace(CONTROL_CHAR_REGEX, '').trim();
  if (!stripped || stripped.length > MAX_LATEX_LENGTH) return null;
  if (HTML_TAG_INJECTION_REGEX.test(stripped)) return null;
  if (DANGEROUS_SCHEME_REGEX.test(stripped)) return null;
  if (DANGEROUS_MACRO_REGEX.test(stripped)) return null;
  if (!hasBalancedBracesAndEnvironments(stripped)) return null;
  return stripped;
}

/**
 * Strips completed math expressions before RTL/LTR script detection so Urdu/Arabic
 * paragraphs containing LaTeX commands (`\frac`, `\mathbb`, `\sqrt`, etc.) stay RTL.
 */
export function stripMathForDirectionDetection(text: string): string {
  return text.replace(STRIP_MATH_FOR_BIDI_REGEX, ' ');
}

export function findClosingEscapedDelimiter(
  text: string,
  start: number,
  closingChar: ')' | ']'
): number {
  for (let idx = start; idx + 1 < text.length; idx++) {
    if (text[idx] === '\\' && text[idx + 1] === closingChar) {
      let slashCount = 0;
      let back = idx;
      while (back >= start && text[back] === '\\') {
        slashCount++;
        back--;
      }
      if (slashCount % 2 === 1) {
        return idx;
      }
    }
  }
  return -1;
}

export function findClosingDoubleDollar(text: string, start: number): number {
  for (let idx = start; idx + 1 < text.length; idx++) {
    if (text[idx] === '\\') {
      idx++;
      continue;
    }
    if (text[idx] === '$' && text[idx + 1] === '$') {
      return idx;
    }
  }
  return -1;
}

export function findClosingSingleDollar(text: string, start: number): number {
  if (start >= text.length) return -1;
  if (/\s/.test(text[start]) || text[start] === '$') return -1;

  for (let idx = start; idx < text.length; idx++) {
    const ch = text[idx];
    if (ch === '\n') return -1;
    if (ch === '\\') {
      idx++;
      continue;
    }
    if (ch === '$') {
      if (idx === start) return -1;
      if (idx + 1 < text.length && (text[idx + 1] === '$' || /\d/.test(text[idx + 1]))) {
        return -1;
      }
      if (/\s/.test(text[idx - 1])) {
        // Allow trailing space before closing `$` ONLY when the enclosed text
        // clearly contains LaTeX/math syntax (e.g. fill-in-the-blank `$\sin^2\theta = $ _____`)
        // so currency like "$12 and $15" is never matched.
        const candidate = text.slice(start, idx).trim();
        if (!/[\\^_={}]/.test(candidate)) {
          return -1;
        }
      }
      return idx;
    }
  }
  return -1;
}

export function looksLikeInlineDollarMath(inner: string): boolean {
  const trimmed = inner.trim();
  if (!trimmed) return false;
  // Avoid treating currency prose such as "$5 and $10" as math
  if (/^\d+(?:[.,]\d+)?\s+[A-Za-z]{2,}/.test(trimmed)) return false;
  return true;
}

export function containsPotentialMath(text: string): boolean {
  return (
    text.includes('\\(') ||
    text.includes('\\[') ||
    text.includes('$$') ||
    text.includes('$')
  );
}

/**
 * Splits inline text into literal text segments and completed math segments while
 * preserving backtick inline code spans verbatim and keeping unclosed streaming
 * delimiters safe as plain text.
 */
export function parseInlineMathSegments(text: string): InlineMathSegment[] {
  if (!text || !containsPotentialMath(text)) {
    return [{ type: 'text', value: text }];
  }

  const segments: InlineMathSegment[] = [];
  let textBuf = '';

  const flushText = () => {
    if (!textBuf) return;
    segments.push({ type: 'text', value: textBuf });
    textBuf = '';
  };

  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    // 1. Inline code spans (`...`) stay strictly literal
    if (ch === '`') {
      let tickCount = 1;
      while (i + tickCount < n && text[i + tickCount] === '`') {
        tickCount++;
      }
      const delim = '`'.repeat(tickCount);
      const closeIdx = text.indexOf(delim, i + tickCount);
      if (closeIdx !== -1) {
        textBuf += text.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount;
        continue;
      } else {
        textBuf += text.slice(i);
        break;
      }
    }

    // 2. Escaped dollar sign `\$`
    if (ch === '\\' && i + 1 < n && text[i + 1] === '$') {
      textBuf += '$';
      i += 2;
      continue;
    }

    // 3. Inline LaTeX `\( ... \)`
    if (ch === '\\' && i + 1 < n && text[i + 1] === '(') {
      const closeIdx = findClosingEscapedDelimiter(text, i + 2, ')');
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx).trim();
        if (inner) {
          flushText();
          segments.push({ type: 'math', latex: inner, isDisplay: false });
          i = closeIdx + 2;
          continue;
        }
      }
      textBuf += ch;
      i++;
      continue;
    }

    // 4. Display LaTeX `\[ ... \]`
    if (ch === '\\' && i + 1 < n && text[i + 1] === '[') {
      const closeIdx = findClosingEscapedDelimiter(text, i + 2, ']');
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx).trim();
        if (inner) {
          flushText();
          segments.push({ type: 'math', latex: inner, isDisplay: true });
          i = closeIdx + 2;
          continue;
        }
      }
      textBuf += ch;
      i++;
      continue;
    }

    // 5. Display LaTeX `$$ ... $$`
    if (ch === '$' && i + 1 < n && text[i + 1] === '$') {
      const closeIdx = findClosingDoubleDollar(text, i + 2);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx).trim();
        if (inner) {
          flushText();
          segments.push({ type: 'math', latex: inner, isDisplay: true });
          i = closeIdx + 2;
          continue;
        }
      }
      textBuf += '$$';
      i += 2;
      continue;
    }

    // 6. Unambiguous single-dollar inline math `$ ... $`
    if (ch === '$') {
      const closeIdx = findClosingSingleDollar(text, i + 1);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 1, closeIdx);
        if (looksLikeInlineDollarMath(inner)) {
          flushText();
          segments.push({ type: 'math', latex: inner.trim(), isDisplay: false });
          i = closeIdx + 1;
          continue;
        }
      }
      textBuf += ch;
      i++;
      continue;
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}
