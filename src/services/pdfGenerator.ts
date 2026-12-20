import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { validateDocumentBytes } from './documentSecurityGuard';

const REGENERATOR_DONE = Symbol('fontkit_regenerator_done');

/**
 * `@pdf-lib/fontkit@1.1.1`'s Indic OpenType syllable state machine (`StateMachine.match`)
 * was compiled with Babel's `regeneratorRuntime.mark` / `wrap`, which is undefined in
 * modern ESM/browser runtimes without a global regenerator runtime. Providing a minimal
 * spec-compliant shim when absent enables native Devanagari GSUB/GPOS shaping with zero
 * extra npm dependencies.
 */
function ensureFontkitRegeneratorRuntime(): void {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.regeneratorRuntime !== 'undefined') return;
  g.regeneratorRuntime = {
    mark<T>(genFun: T): T {
      return genFun;
    },
    wrap(
      innerFn: (ctx: {
        prev: number;
        next: number | string;
        sent?: unknown;
        done: boolean;
        stop: () => symbol;
      }) => unknown
    ) {
      const ctx = {
        prev: 0,
        next: 0 as number | string,
        sent: undefined as unknown,
        done: false,
        stop() {
          this.done = true;
          return REGENERATOR_DONE;
        },
      };
      const iterator: IterableIterator<unknown> = {
        [Symbol.iterator]() {
          return this;
        },
        next(arg?: unknown) {
          if (ctx.done) {
            return { value: undefined, done: true };
          }
          ctx.sent = arg;
          const result = innerFn(ctx);
          if (result === REGENERATOR_DONE || ctx.done) {
            ctx.done = true;
            return { value: undefined, done: true };
          }
          return { value: result, done: false };
        },
      };
      return iterator;
    },
  };
}
import {
  drawMeasuredMathOnPdfPage,
  measureLatexForPdf,
  type PdfMathMeasurement,
} from './pdfMathRenderer';
import {
  DOC_PAGE_SPECS,
  hasRtlCharacters,
  isRtlCodePoint,
  runsToPlainText,
  type CalloutVariant,
  type DocBlock,
  type DocImageData,
  type EducationalDocumentMeta,
  type InlineRun,
  type McqOptionItem,
  type StructuredDocument,
  type TextDirection,
  type TrueFalseItem,
} from './structuredDocument';

/**
 * Premium Paginated Vector PDF Generator for CHATOFF AI Web.
 *
 * Features:
 *  - Native MathJax 3.2.2 SVG-to-PDF vector geometry for BOTH inline and display equations:
 *    stacked/nested fractions, square & nth roots, matrices, summations/integrals with limits,
 *    multi-line aligned equations, Greek symbols, accents, and superscripts/subscripts render
 *    at infinite print sharpness with exact baseline alignment and automatic scale-to-fit.
 *  - Bundled TrueType fonts via @pdf-lib/fontkit:
 *    DejaVuSans / DejaVuSans-Bold, DejaVuSansMono, NotoNaskhArabic-Regular / Bold (Urdu/Arabic RTL),
 *    and NotoSansDevanagari-Regular / Bold (Hindi/Devanagari LTR).
 *  - Module-specific educational layouts for Lesson Plans, Printable Worksheets, Formal
 *    Question Papers, Teaching Notes, Assessment & Evaluation Reports, and Academic Planners.
 *  - Exam Section Banners with right-aligned marks, 2-column MCQ grids, Student Answer Lines,
 *    distinct Definition / Worked Example / Important Note / Instruction callouts,
 *    orphan-heading prevention, repeated multi-page table headers, running headers, and Page X of Y footers.
 */

const MARGIN_LEFT = 46;
const MARGIN_RIGHT = 46;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 54;

const RGB_PRIMARY = rgb(5 / 255, 150 / 255, 105 / 255); // #059669
const RGB_NAVY = rgb(15 / 255, 23 / 255, 42 / 255); // #0F172A
const RGB_MUTED = rgb(71 / 255, 85 / 255, 105 / 255); // #475569
const RGB_BORDER = rgb(203 / 255, 213 / 255, 225 / 255); // #CBD5E1
const RGB_BORDER_DARK = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B
const RGB_MINT_BG = rgb(236 / 255, 247 / 255, 241 / 255); // #ECF7F1
const RGB_MINT_SOFT = rgb(244 / 255, 250 / 255, 247 / 255); // #F4FAF7
const RGB_CODE_BG = rgb(241 / 255, 245 / 255, 249 / 255); // #F1F5F9
const RGB_ROW_ALT = rgb(248 / 255, 250 / 255, 252 / 255); // #F8FAFC
const RGB_WHITE = rgb(1, 1, 1);

const PDF_CALLOUT_THEMES: Record<
  CalloutVariant,
  { fill: RGB; border: RGB; labelColor: RGB; textColor: RGB; italic: boolean }
> = {
  quote: {
    fill: RGB_MINT_BG,
    border: RGB_PRIMARY,
    labelColor: RGB_PRIMARY,
    textColor: RGB_MUTED,
    italic: true,
  },
  definition: {
    fill: rgb(240 / 255, 253 / 255, 249 / 255),
    border: rgb(15 / 255, 118 / 255, 110 / 255),
    labelColor: rgb(15 / 255, 118 / 255, 110 / 255),
    textColor: RGB_NAVY,
    italic: false,
  },
  example: {
    fill: rgb(255 / 255, 251 / 255, 235 / 255),
    border: rgb(180 / 255, 83 / 255, 9 / 255),
    labelColor: rgb(180 / 255, 83 / 255, 9 / 255),
    textColor: RGB_NAVY,
    italic: false,
  },
  note: {
    fill: RGB_ROW_ALT,
    border: rgb(51 / 255, 65 / 255, 85 / 255),
    labelColor: rgb(51 / 255, 65 / 255, 85 / 255),
    textColor: RGB_NAVY,
    italic: false,
  },
  instruction: {
    fill: RGB_ROW_ALT,
    border: RGB_NAVY,
    labelColor: RGB_NAVY,
    textColor: RGB_NAVY,
    italic: false,
  },
  activity: {
    fill: RGB_MINT_BG,
    border: RGB_PRIMARY,
    labelColor: RGB_PRIMARY,
    textColor: RGB_NAVY,
    italic: false,
  },
  answer_key: {
    fill: RGB_CODE_BG,
    border: RGB_MUTED,
    labelColor: rgb(51 / 255, 65 / 255, 85 / 255),
    textColor: RGB_NAVY,
    italic: false,
  },
};

interface FontBundleBytes {
  sansRegular: Uint8Array;
  sansBold: Uint8Array;
  mono: Uint8Array;
  arabicRegular: Uint8Array;
  arabicBold: Uint8Array;
  devanagariRegular: Uint8Array;
  devanagariBold: Uint8Array;
}

interface EmbeddedFonts {
  sansRegular: PDFFont;
  sansBold: PDFFont;
  mono: PDFFont;
  arabicRegular: PDFFont;
  arabicBold: PDFFont;
  devanagariRegular: PDFFont;
  devanagariBold: PDFFont;
  charSets: {
    sansRegular: Set<number>;
    sansBold: Set<number>;
    mono: Set<number>;
    arabicRegular: Set<number>;
    arabicBold: Set<number>;
    devanagariRegular: Set<number>;
    devanagariBold: Set<number>;
  };
}

let cachedFontBytes: FontBundleBytes | null = null;

async function loadSingleFontBytes(fileName: string): Promise<Uint8Array> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    const response = await fetch(`/fonts/${fileName}`);
    if (!response.ok) {
      throw new Error(`Could not load local PDF font /fonts/${fileName} (HTTP ${response.status}).`);
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  const fsModuleId = ['node', 'fs'].join(':');
  const pathModuleId = ['node', 'path'].join(':');
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFileSync: (p: string) => Uint8Array;
  };
  const path = (await import(/* @vite-ignore */ pathModuleId)) as {
    resolve: (...parts: string[]) => string;
  };
  const fontPath = path.resolve(process.cwd(), 'public', 'fonts', fileName);
  return new Uint8Array(fs.readFileSync(fontPath));
}

async function getFontBundleBytes(): Promise<FontBundleBytes> {
  if (cachedFontBytes) return cachedFontBytes;
  const [
    sansRegular,
    sansBold,
    mono,
    arabicRegular,
    arabicBold,
    devanagariRegular,
    devanagariBold,
  ] = await Promise.all([
    loadSingleFontBytes('DejaVuSans.ttf'),
    loadSingleFontBytes('DejaVuSans-Bold.ttf'),
    loadSingleFontBytes('DejaVuSansMono.ttf'),
    loadSingleFontBytes('NotoNaskhArabic-Regular.ttf'),
    loadSingleFontBytes('NotoNaskhArabic-Bold.ttf'),
    loadSingleFontBytes('NotoSansDevanagari-Regular.ttf'),
    loadSingleFontBytes('NotoSansDevanagari-Bold.ttf'),
  ]);
  cachedFontBytes = {
    sansRegular,
    sansBold,
    mono,
    arabicRegular,
    arabicBold,
    devanagariRegular,
    devanagariBold,
  };
  return cachedFontBytes;
}

// ---------------------------------------------------------------------------
// Arabic & Urdu Contextual Shaping + BiDi Visual Ordering for PDF Streams
// ---------------------------------------------------------------------------

const ARABIC_SHAPING_FORMS: Record<number, [number, number, number | null, number | null]> = {
  0x0621: [0xfe80, 0xfe80, null, null],
  0x0622: [0xfe81, 0xfe82, null, null],
  0x0623: [0xfe83, 0xfe84, null, null],
  0x0624: [0xfe85, 0xfe86, null, null],
  0x0625: [0xfe87, 0xfe88, null, null],
  0x0626: [0xfe89, 0xfe8a, 0xfe8b, 0xfe8c],
  0x0627: [0xfe8d, 0xfe8e, null, null],
  0x0628: [0xfe8f, 0xfe90, 0xfe91, 0xfe92],
  0x0629: [0xfe93, 0xfe94, null, null],
  0x062a: [0xfe95, 0xfe96, 0xfe97, 0xfe98],
  0x062b: [0xfe99, 0xfe9a, 0xfe9b, 0xfe9c],
  0x062c: [0xfe9d, 0xfe9e, 0xfe9f, 0xfea0],
  0x062d: [0xfea1, 0xfea2, 0xfea3, 0xfea4],
  0x062e: [0xfea5, 0xfea6, 0xfea7, 0xfea8],
  0x062f: [0xfea9, 0xfeaa, null, null],
  0x0630: [0xfeab, 0xfeac, null, null],
  0x0631: [0xfead, 0xfeae, null, null],
  0x0632: [0xfeaf, 0xfeb0, null, null],
  0x0633: [0xfeb1, 0xfeb2, 0xfeb3, 0xfeb4],
  0x0634: [0xfeb5, 0xfeb6, 0xfeb7, 0xfeb8],
  0x0635: [0xfeb9, 0xfeba, 0xfebb, 0xfebc],
  0x0636: [0xfebd, 0xfebe, 0xfebf, 0xfec0],
  0x0637: [0xfec1, 0xfec2, 0xfec3, 0xfec4],
  0x0638: [0xfec5, 0xfec6, 0xfec7, 0xfec8],
  0x0639: [0xfec9, 0xfeca, 0xfecb, 0xfecc],
  0x063a: [0xfecd, 0xfece, 0xfecf, 0xfed0],
  0x0641: [0xfed1, 0xfed2, 0xfed3, 0xfed4],
  0x0642: [0xfed5, 0xfed6, 0xfed7, 0xfed8],
  0x0643: [0xfed9, 0xfeda, 0xfedb, 0xfedc],
  0x0644: [0xfedd, 0xfede, 0xfedf, 0xfee0],
  0x0645: [0xfee1, 0xfee2, 0xfee3, 0xfee4],
  0x0646: [0xfee5, 0xfee6, 0xfee7, 0xfee8],
  0x0647: [0xfee9, 0xfeea, 0xfeeb, 0xfeec],
  0x0648: [0xfeed, 0xfeee, null, null],
  0x0649: [0xfeef, 0xfef0, null, null],
  0x064a: [0xfef1, 0xfef2, 0xfef3, 0xfef4],
  0x0679: [0xfb66, 0xfb67, 0xfb68, 0xfb69],
  0x067e: [0xfb56, 0xfb57, 0xfb58, 0xfb59],
  0x0686: [0xfb7a, 0xfb7b, 0xfb7c, 0xfb7d],
  0x0688: [0xfb88, 0xfb89, null, null],
  0x0691: [0xfb8c, 0xfb8d, null, null],
  0x0698: [0xfb8a, 0xfb8b, null, null],
  0x06a9: [0xfb8e, 0xfb8f, 0xfb90, 0xfb91],
  0x06af: [0xfb92, 0xfb93, 0xfb94, 0xfb95],
  0x06ba: [0xfb9e, 0xfb9f, null, null],
  0x06be: [0xfbaa, 0xfbab, 0xfbac, 0xfbad],
  0x06c1: [0xfba6, 0xfba7, 0xfba8, 0xfba9],
  0x06cc: [0xfbfc, 0xfbfd, 0xfbfe, 0xfbff],
  0x06d2: [0xfbae, 0xfbaf, null, null],
  0x06d3: [0xfbb0, 0xfbb1, null, null],
};

const LAM_ALEF_LIGATURES: Record<number, [number, number]> = {
  0x0622: [0xfef5, 0xfef6],
  0x0623: [0xfef7, 0xfef8],
  0x0625: [0xfef9, 0xfefa],
  0x0627: [0xfefb, 0xfefc],
};

function isArabicDiacritic(cp: number): boolean {
  return (cp >= 0x064b && cp <= 0x065f) || cp === 0x0670;
}

function canJoinAfter(cp: number): boolean {
  if (cp === 0x0640) return true;
  const forms = ARABIC_SHAPING_FORMS[cp];
  return Boolean(forms && forms[2] !== null);
}

function canJoinBefore(cp: number): boolean {
  if (cp === 0x0640) return true;
  return Boolean(ARABIC_SHAPING_FORMS[cp]);
}

function shapeArabicText(input: string, supportedCharSet: Set<number>): string {
  const chars = Array.from(input);
  const out: number[] = [];

  const prevNonDiacritic = (idx: number): number | null => {
    for (let j = idx - 1; j >= 0; j--) {
      const cp = chars[j].codePointAt(0) ?? 0;
      if (!isArabicDiacritic(cp)) return cp;
    }
    return null;
  };

  const nextNonDiacritic = (idx: number): number | null => {
    for (let j = idx + 1; j < chars.length; j++) {
      const cp = chars[j].codePointAt(0) ?? 0;
      if (!isArabicDiacritic(cp)) return cp;
    }
    return null;
  };

  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0) ?? 0;
    const prev = prevNonDiacritic(i);
    const next = nextNonDiacritic(i);

    if (cp === 0x0644 && next !== null && LAM_ALEF_LIGATURES[next]) {
      const [isoLig, finLig] = LAM_ALEF_LIGATURES[next];
      const joinedBefore = prev !== null && canJoinAfter(prev);
      const targetCp = joinedBefore ? finLig : isoLig;
      if (supportedCharSet.has(targetCp)) {
        out.push(targetCp);
        while (i + 1 < chars.length) {
          i++;
          const nextCp = chars[i].codePointAt(0) ?? 0;
          if (!isArabicDiacritic(nextCp)) break;
        }
        continue;
      }
    }

    const forms = ARABIC_SHAPING_FORMS[cp];
    if (!forms) {
      out.push(cp);
      continue;
    }

    const joinPrev = prev !== null && canJoinAfter(prev);
    const joinNext = next !== null && canJoinBefore(next) && forms[2] !== null;

    let shapedCp: number;
    if (joinPrev && joinNext && forms[3] !== null) {
      shapedCp = forms[3];
    } else if (joinPrev) {
      shapedCp = forms[1];
    } else if (joinNext && forms[2] !== null) {
      shapedCp = forms[2];
    } else {
      shapedCp = forms[0];
    }

    out.push(supportedCharSet.has(shapedCp) ? shapedCp : cp);
  }

  return String.fromCodePoint(...out);
}

const MIRROR_BRACKETS: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '«': '»',
  '»': '«',
};

function reverseForVisualRtl(shaped: string): string {
  const cps = Array.from(shaped);
  const clusters: string[] = [];
  for (const ch of cps) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isArabicDiacritic(cp) && clusters.length > 0) {
      clusters[clusters.length - 1] += ch;
    } else {
      clusters.push(MIRROR_BRACKETS[ch] ?? ch);
    }
  }
  return clusters.reverse().join('');
}

type ScriptKind = 'latin' | 'arabic' | 'devanagari';

function isDevanagariCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff) ||
    (cp >= 0x1cd0 && cp <= 0x1cff)
  );
}

function isDevanagariCombiningMark(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x0903) ||
    (cp >= 0x093a && cp <= 0x094f) ||
    (cp >= 0x0951 && cp <= 0x0957) ||
    (cp >= 0x0962 && cp <= 0x0963) ||
    cp === 0x200c ||
    cp === 0x200d
  );
}

function hasDevanagariCharacters(text: string): boolean {
  return /[\u0900-\u097F\uA8E0-\uA8FF\u1CD0-\u1CFF]/.test(text);
}

interface VisualSpan {
  text: string;
  script: ScriptKind;
  isRtlScript: boolean;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  code: boolean;
  /** Native vector MathJax SVG measurement when this span is an inline formula. */
  math?: PdfMathMeasurement;
}

function splitRunIntoScriptSpans(run: InlineRun): VisualSpan[] {
  const text = run.text;
  if (!text) return [];
  const hasRtl = hasRtlCharacters(text);
  const hasDeva = hasDevanagariCharacters(text);
  if (!hasRtl && !hasDeva) {
    return [
      {
        text,
        script: 'latin',
        isRtlScript: false,
        bold: Boolean(run.bold),
        italic: Boolean(run.italic),
        underline: Boolean(run.underline),
        code: Boolean(run.code),
      },
    ];
  }

  const spans: VisualSpan[] = [];
  let buf = '';
  let currentScript: ScriptKind | null = null;

  const pushBuf = () => {
    if (!buf) return;
    const script: ScriptKind = currentScript ?? 'latin';
    spans.push({
      text: buf,
      script,
      isRtlScript: script === 'arabic',
      bold: Boolean(run.bold),
      italic: Boolean(run.italic),
      underline: Boolean(run.underline),
      code: Boolean(run.code),
    });
    buf = '';
  };

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const isRtlCh = isRtlCodePoint(cp);
    const isDevaCh = isDevanagariCodePoint(cp);
    const isLatinLetter =
      (cp >= 0x41 && cp <= 0x5a) ||
      (cp >= 0x61 && cp <= 0x7a) ||
      (cp >= 0x00c0 && cp <= 0x024f);
    const isAsciiDigit = cp >= 0x30 && cp <= 0x39;
    const isJoiner = cp === 0x200c || cp === 0x200d;
    const isCommonAsciiPunctOrSpace =
      cp === 0x20 ||
      cp === 0x21 ||
      cp === 0x22 ||
      cp === 0x25 ||
      cp === 0x27 ||
      cp === 0x28 ||
      cp === 0x29 ||
      cp === 0x2b ||
      cp === 0x2c ||
      cp === 0x2d ||
      cp === 0x2e ||
      cp === 0x2f ||
      cp === 0x3a ||
      cp === 0x3b ||
      cp === 0x3f;

    if (isRtlCh) {
      if (currentScript !== null && currentScript !== 'arabic') pushBuf();
      currentScript = 'arabic';
      buf += ch;
    } else if (isDevaCh) {
      if (currentScript !== null && currentScript !== 'devanagari') pushBuf();
      currentScript = 'devanagari';
      buf += ch;
    } else if (isJoiner) {
      // Keep ZWJ/ZWNJ inside the active Arabic or Devanagari span for OpenType shaping
      if (currentScript === null) currentScript = 'latin';
      buf += ch;
    } else if (isLatinLetter) {
      if (currentScript !== null && currentScript !== 'latin') pushBuf();
      currentScript = 'latin';
      buf += ch;
    } else if (isAsciiDigit) {
      if (currentScript === 'arabic') {
        pushBuf();
        currentScript = 'latin';
      } else if (currentScript === null) {
        currentScript = 'latin';
      }
      buf += ch;
    } else if (currentScript === 'devanagari' && !isCommonAsciiPunctOrSpace) {
      // Route non-ASCII symbols/dashes/bullets (e.g., —, ·, •, ×, °) to DejaVuSans so they render cleanly
      pushBuf();
      currentScript = 'latin';
      buf += ch;
    } else {
      if (currentScript === null) currentScript = 'latin';
      buf += ch;
    }
  }
  pushBuf();
  return spans;
}

function sanitizeForFont(text: string, charSet: Set<number>): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0x09) {
      out += '  ';
    } else if (cp === 0x0d || cp === 0x0a) {
      out += ' ';
    } else if (charSet.has(cp)) {
      out += ch;
    } else if (cp === 0x200c || cp === 0x200d || cp === 0x200e || cp === 0x200f) {
      // Zero-width directional/join controls — skip safely in PDF stream
    } else if (cp >= 0x20) {
      out += ' ';
    }
  }
  return out;
}

function selectFontAndSet(
  fonts: EmbeddedFonts,
  span: Pick<VisualSpan, 'script' | 'isRtlScript' | 'bold' | 'code'>
): { font: PDFFont; charSet: Set<number> } {
  if (span.code && span.script === 'latin') {
    return { font: fonts.mono, charSet: fonts.charSets.mono };
  }
  if (span.script === 'arabic' || span.isRtlScript) {
    return span.bold
      ? { font: fonts.arabicBold, charSet: fonts.charSets.arabicBold }
      : { font: fonts.arabicRegular, charSet: fonts.charSets.arabicRegular };
  }
  if (span.script === 'devanagari') {
    return span.bold
      ? { font: fonts.devanagariBold, charSet: fonts.charSets.devanagariBold }
      : { font: fonts.devanagariRegular, charSet: fonts.charSets.devanagariRegular };
  }
  return span.bold
    ? { font: fonts.sansBold, charSet: fonts.charSets.sansBold }
    : { font: fonts.sansRegular, charSet: fonts.charSets.sansRegular };
}

function prepareDrawableText(span: VisualSpan, charSet: Set<number>): string {
  // @pdf-lib/fontkit natively executes OpenType GSUB/GPOS contextual shaping
  // for Noto Naskh Arabic (RTL) and Noto Sans Devanagari (Indic conjuncts/matras).
  return sanitizeForFont(span.text, charSet);
}

const MATH_INLINE_PAD_X = 1.5;

function measureVisualSpanWidth(
  span: VisualSpan,
  fontSize: number,
  fonts: EmbeddedFonts
): number {
  if (span.math) {
    return span.math.widthPt + MATH_INLINE_PAD_X * 2;
  }
  const { font, charSet } = selectFontAndSet(fonts, span);
  const drawText = prepareDrawableText(span, charSet);
  if (!drawText) return 0;
  return font.widthOfTextAtSize(drawText, span.code ? fontSize * 0.9 : fontSize);
}

// ---------------------------------------------------------------------------
// Rich Inline Word Wrapping (Supports Vector MathJax Spans + Bold/Italic/RTL)
// ---------------------------------------------------------------------------

interface WrappedLine {
  spans: VisualSpan[];
  width: number;
  ascent: number;
  descent: number;
  lineHeight: number;
}

function coalesceLineSpans(spans: VisualSpan[]): VisualSpan[] {
  if (spans.length <= 1) return spans;
  const merged: VisualSpan[] = [{ ...spans[0] }];
  for (let i = 1; i < spans.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = spans[i];
    if (
      !prev.math &&
      !cur.math &&
      prev.script === cur.script &&
      prev.isRtlScript === cur.isRtlScript &&
      prev.bold === cur.bold &&
      prev.italic === cur.italic &&
      prev.underline === cur.underline &&
      prev.code === cur.code
    ) {
      prev.text += cur.text;
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

function computeLineMetrics(
  spans: VisualSpan[],
  fontSize: number,
  baseLineHeight: number
): { ascent: number; descent: number; lineHeight: number } {
  let maxAscent = fontSize * 0.92;
  let maxDescent = fontSize * 0.28;
  for (const sp of spans) {
    if (sp.math) {
      maxAscent = Math.max(maxAscent, sp.math.ascentPt + 1.5);
      maxDescent = Math.max(maxDescent, sp.math.descentPt + 1.5);
    }
  }
  const needed = maxAscent + maxDescent + 2.5;
  return {
    ascent: maxAscent,
    descent: maxDescent,
    lineHeight: Math.max(baseLineHeight, needed),
  };
}

function wrapRunsToLines(
  runs: ReadonlyArray<InlineRun>,
  maxWidth: number,
  fontSize: number,
  fonts: EmbeddedFonts,
  options: { forceBold?: boolean; forceItalic?: boolean; baseLineHeight?: number } = {}
): WrappedLine[] {
  const baseLineHeight = options.baseLineHeight ?? fontSize * 1.45;
  const normalizedRuns: InlineRun[] = runs.map((r) => ({
    ...r,
    bold: Boolean(r.bold || options.forceBold),
    italic: Boolean(r.italic || options.forceItalic),
  }));

  // Split by explicit newlines first (keep math runs atomic)
  const paragraphSegments: InlineRun[][] = [[]];
  for (const run of normalizedRuns) {
    if (run.latex && run.latex.trim()) {
      paragraphSegments[paragraphSegments.length - 1].push(run);
      continue;
    }
    const parts = run.text.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) paragraphSegments.push([]);
      if (part.length > 0) {
        paragraphSegments[paragraphSegments.length - 1].push({ ...run, text: part });
      }
    });
  }

  const allLines: WrappedLine[] = [];

  for (const segRuns of paragraphSegments) {
    if (segRuns.length === 0) {
      allLines.push({
        spans: [],
        width: 0,
        ascent: fontSize * 0.92,
        descent: fontSize * 0.28,
        lineHeight: baseLineHeight,
      });
      continue;
    }

    const tokens: VisualSpan[] = [];
    for (const run of segRuns) {
      if (run.latex && run.latex.trim()) {
        const measured = measureLatexForPdf(
          run.latex,
          fontSize,
          Boolean(run.isDisplayMath),
          Math.max(40, maxWidth - 4)
        );
        if (measured) {
          tokens.push({
            text: run.text,
            script: 'latin',
            isRtlScript: false,
            bold: Boolean(run.bold),
            italic: Boolean(run.italic),
            underline: Boolean(run.underline),
            code: false,
            math: measured,
          });
          continue;
        }
      }
      const words = run.text.match(/\S+|\s+/g) ?? [];
      for (const word of words) {
        tokens.push(...splitRunIntoScriptSpans({ ...run, text: word }));
      }
    }

    let currentSpans: VisualSpan[] = [];
    let currentWidth = 0;

    const pushLine = () => {
      while (
        currentSpans.length > 0 &&
        !currentSpans[currentSpans.length - 1].math &&
        currentSpans[currentSpans.length - 1].text.trim() === ''
      ) {
        const removed = currentSpans.pop()!;
        currentWidth -= measureVisualSpanWidth(removed, fontSize, fonts);
      }
      const coalesced = coalesceLineSpans(currentSpans);
      const exactWidth = coalesced.reduce(
        (acc, sp) => acc + measureVisualSpanWidth(sp, fontSize, fonts),
        0
      );
      const metrics = computeLineMetrics(coalesced, fontSize, baseLineHeight);
      allLines.push({
        spans: coalesced,
        width: Math.max(0, exactWidth),
        ...metrics,
      });
      currentSpans = [];
      currentWidth = 0;
    };

    for (const tok of tokens) {
      const tokWidth = measureVisualSpanWidth(tok, fontSize, fonts);
      const isSpace = !tok.math && tok.text.trim() === '';

      if (currentSpans.length === 0 && isSpace) {
        continue;
      }

      if (currentSpans.length > 0 && currentWidth + tokWidth > maxWidth) {
        pushLine();
        if (isSpace) continue;
      }

      // Hard-break an oversized plain text token (never break a vector math span or
      // split a Devanagari combining matra/halant away from its base consonant)
      if (!tok.math && tokWidth > maxWidth && !isSpace && tok.text.length > 1) {
        const clusters: string[] = [];
        for (const ch of tok.text) {
          const cp = ch.codePointAt(0) ?? 0;
          if (
            clusters.length > 0 &&
            (isDevanagariCombiningMark(cp) || isArabicDiacritic(cp))
          ) {
            clusters[clusters.length - 1] += ch;
          } else {
            clusters.push(ch);
          }
        }
        let piece = '';
        for (const cluster of clusters) {
          const candidate: VisualSpan = { ...tok, text: piece + cluster };
          if (
            piece.length > 0 &&
            measureVisualSpanWidth(candidate, fontSize, fonts) > maxWidth
          ) {
            const finalized: VisualSpan = { ...tok, text: piece };
            currentSpans.push(finalized);
            currentWidth += measureVisualSpanWidth(finalized, fontSize, fonts);
            pushLine();
            piece = cluster;
          } else {
            piece += cluster;
          }
        }
        if (piece) {
          const tail: VisualSpan = { ...tok, text: piece };
          currentSpans.push(tail);
          currentWidth += measureVisualSpanWidth(tail, fontSize, fonts);
        }
      } else {
        currentSpans.push(tok);
        currentWidth += tokWidth;
      }
    }

    if (currentSpans.length > 0 || allLines.length === 0) {
      pushLine();
    }
  }

  return allLines;
}

function drawWrappedLine(
  page: PDFPage,
  line: WrappedLine,
  xLeft: number,
  xRight: number,
  baselineY: number,
  fontSize: number,
  color: RGB,
  direction: TextDirection,
  fonts: EmbeddedFonts,
  align: 'start' | 'center' | 'right' = 'start'
): void {
  if (line.spans.length === 0) return;

  const visualSpans = direction === 'rtl' ? [...line.spans].reverse() : line.spans;
  let cursorX: number;
  if (align === 'center') {
    cursorX = Math.max(xLeft, xLeft + (xRight - xLeft - line.width) / 2);
  } else if (align === 'right' || direction === 'rtl') {
    cursorX = Math.max(xLeft, xRight - line.width);
  } else {
    cursorX = xLeft;
  }

  for (const span of visualSpans) {
    if (span.math) {
      drawMeasuredMathOnPdfPage(page, span.math, {
        x: cursorX + MATH_INLINE_PAD_X,
        baselinePdfY: baselineY,
        color,
        fallbackFont: fonts.sansRegular,
        fallbackFontCharSet: fonts.charSets.sansRegular,
      });
      cursorX += span.math.widthPt + MATH_INLINE_PAD_X * 2;
      continue;
    }

    const { font, charSet } = selectFontAndSet(fonts, span);
    const drawText = prepareDrawableText(span, charSet);
    if (!drawText) continue;

    const effSize = span.code ? fontSize * 0.9 : fontSize;
    const spanWidth = font.widthOfTextAtSize(drawText, effSize);

    if (span.code && drawText.trim().length > 0) {
      page.drawRectangle({
        x: cursorX - 1.5,
        y: baselineY - 2.5,
        width: spanWidth + 3,
        height: effSize + 3.5,
        color: RGB_MINT_BG,
      });
    }

    page.drawText(drawText, {
      x: cursorX,
      y: baselineY,
      size: effSize,
      font,
      color,
    });

    if (span.underline && drawText.trim().length > 0) {
      page.drawLine({
        start: { x: cursorX, y: baselineY - 1.5 },
        end: { x: cursorX + spanWidth, y: baselineY - 1.5 },
        thickness: 0.7,
        color,
      });
    }

    cursorX += spanWidth;
  }
}

// ---------------------------------------------------------------------------
// Main Paginated PDF Builder
// ---------------------------------------------------------------------------

export interface GeneratedPdfResult {
  bytes: Uint8Array;
  byteLength: number;
  pageCount: number;
  pageWidthPt: number;
  pageHeightPt: number;
  vectorMathCount: number;
}

export async function generatePdfBytes(
  doc: StructuredDocument
): Promise<GeneratedPdfResult> {
  const pageSpec = DOC_PAGE_SPECS[doc.pageSize];
  const pageWidth = pageSpec.pdfWidthPt;
  const pageHeight = pageSpec.pdfHeightPt;
  const contentWidth = pageWidth - MARGIN_LEFT - MARGIN_RIGHT;
  const maxCursorY = pageHeight - MARGIN_BOTTOM;

  const pdfDoc = await PDFDocument.create();
  ensureFontkitRegeneratorRuntime();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle(doc.title);
  pdfDoc.setCreator('CHATOFF AI');
  pdfDoc.setProducer('CHATOFF AI Document Engine');
  pdfDoc.setCreationDate(new Date(doc.createdAt || Date.now()));

  const fontBytes = await getFontBundleBytes();
  const [
    sansRegular,
    sansBold,
    mono,
    arabicRegular,
    arabicBold,
    devanagariRegular,
    devanagariBold,
  ] = await Promise.all([
    pdfDoc.embedFont(fontBytes.sansRegular, { subset: true }),
    pdfDoc.embedFont(fontBytes.sansBold, { subset: true }),
    pdfDoc.embedFont(fontBytes.mono, { subset: true }),
    pdfDoc.embedFont(fontBytes.arabicRegular, { subset: true }),
    pdfDoc.embedFont(fontBytes.arabicBold, { subset: true }),
    pdfDoc.embedFont(fontBytes.devanagariRegular, { subset: true }),
    pdfDoc.embedFont(fontBytes.devanagariBold, { subset: true }),
  ]);

  const fonts: EmbeddedFonts = {
    sansRegular,
    sansBold,
    mono,
    arabicRegular,
    arabicBold,
    devanagariRegular,
    devanagariBold,
    charSets: {
      sansRegular: new Set(sansRegular.getCharacterSet()),
      sansBold: new Set(sansBold.getCharacterSet()),
      mono: new Set(mono.getCharacterSet()),
      arabicRegular: new Set(arabicRegular.getCharacterSet()),
      arabicBold: new Set(arabicBold.getCharacterSet()),
      devanagariRegular: new Set(devanagariRegular.getCharacterSet()),
      devanagariBold: new Set(devanagariBold.getCharacterSet()),
    },
  };

  const pages: PDFPage[] = [];
  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  pages.push(page);
  let cursorY = MARGIN_TOP;
  let vectorMathCount = 0;

  const toPdfY = (topDownY: number) => pageHeight - topDownY;

  const startNewPage = () => {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    pages.push(page);
    cursorY = MARGIN_TOP;
  };

  const ensureSpace = (neededPt: number) => {
    if (cursorY + neededPt > maxCursorY && cursorY > MARGIN_TOP + 2) {
      startNewPage();
    }
  };

  const countMathInLines = (lines: WrappedLine[]) => {
    for (const ln of lines) {
      for (const sp of ln.spans) {
        if (sp.math) vectorMathCount++;
      }
    }
  };

  const drawRichParagraph = (
    runs: ReadonlyArray<InlineRun>,
    options: {
      fontSize: number;
      lineHeight: number;
      color: RGB;
      direction: TextDirection;
      xLeft?: number;
      xRight?: number;
      forceBold?: boolean;
      forceItalic?: boolean;
      afterSpacing?: number;
      align?: 'start' | 'center' | 'right';
    }
  ) => {
    const xL = options.xLeft ?? MARGIN_LEFT;
    const xR = options.xRight ?? pageWidth - MARGIN_RIGHT;
    const width = Math.max(40, xR - xL);
    const lines = wrapRunsToLines(runs, width, options.fontSize, fonts, {
      forceBold: options.forceBold,
      forceItalic: options.forceItalic,
      baseLineHeight: options.lineHeight,
    });
    countMathInLines(lines);

    for (const line of lines) {
      ensureSpace(line.lineHeight);
      const baselineTopDown = cursorY + line.ascent;
      drawWrappedLine(
        page,
        line,
        xL,
        xR,
        toPdfY(baselineTopDown),
        options.fontSize,
        options.color,
        options.direction,
        fonts,
        options.align ?? 'start'
      );
      cursorY += line.lineHeight;
    }
    cursorY += options.afterSpacing ?? 0;
  };

  // ── Module-Specific Document Header ───────────────────────────────────────
  const drawMetaGrid = (
    rows: Array<Array<{ label: string; value: string }>>,
    options: { borderColor?: RGB; fill?: RGB } = {}
  ) => {
    const colCount = Math.max(1, ...rows.map((r) => r.length));
    const colW = contentWidth / colCount;
    const rowH = 22;
    const totalH = rows.length * rowH;
    ensureSpace(totalH + 10);

    const startY = cursorY;
    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(startY + totalH),
      width: contentWidth,
      height: totalH,
      color: options.fill ?? RGB_ROW_ALT,
      borderColor: options.borderColor ?? RGB_BORDER,
      borderWidth: 0.8,
    });

    rows.forEach((row, rIdx) => {
      const topY = startY + rIdx * rowH;
      if (rIdx > 0) {
        page.drawLine({
          start: { x: MARGIN_LEFT, y: toPdfY(topY) },
          end: { x: pageWidth - MARGIN_RIGHT, y: toPdfY(topY) },
          thickness: 0.6,
          color: RGB_BORDER,
        });
      }
      for (let c = 0; c < colCount; c++) {
        const cellX = MARGIN_LEFT + c * colW;
        if (c > 0) {
          page.drawLine({
            start: { x: cellX, y: toPdfY(topY) },
            end: { x: cellX, y: toPdfY(topY + rowH) },
            thickness: 0.6,
            color: RGB_BORDER,
          });
        }
        const cell = row[c];
        if (!cell || (!cell.label && !cell.value)) continue;
        const runs: InlineRun[] = [];
        if (cell.label) runs.push({ text: `${cell.label}: `, bold: true });
        if (cell.value) runs.push({ text: cell.value });
        const wrapped = wrapRunsToLines(runs, colW - 14, 9, fonts, { baseLineHeight: 13 });
        if (wrapped[0]) {
          drawWrappedLine(
            page,
            wrapped[0],
            cellX + 7,
            cellX + colW - 7,
            toPdfY(topY + 14.5),
            9,
            RGB_NAVY,
            'ltr',
            fonts
          );
        }
      }
    });

    cursorY += totalH + 10;
  };

  const renderDocumentHeader = () => {
    const meta: EducationalDocumentMeta = doc.templateMeta ?? {};
    const titleDir: TextDirection = hasRtlCharacters(doc.title) ? 'rtl' : 'ltr';

    if (doc.documentType === 'question_paper_generator') {
      if (meta.schoolName?.trim()) {
        drawRichParagraph([{ text: meta.schoolName.trim().toUpperCase(), bold: true }], {
          fontSize: 13.5,
          lineHeight: 18,
          color: RGB_NAVY,
          direction: 'ltr',
          forceBold: true,
          align: 'center',
          afterSpacing: 2,
        });
      }
      drawRichParagraph([{ text: doc.title, bold: true }], {
        fontSize: 17,
        lineHeight: 22,
        color: RGB_NAVY,
        direction: titleDir,
        forceBold: true,
        align: 'center',
        afterSpacing: 3,
      });
      if (doc.subtitle.trim()) {
        drawRichParagraph([{ text: doc.subtitle }], {
          fontSize: 9.5,
          lineHeight: 13,
          color: RGB_MUTED,
          direction: hasRtlCharacters(doc.subtitle) ? 'rtl' : 'ltr',
          align: 'center',
          afterSpacing: 8,
        });
      }

      drawMetaGrid(
        [
          [
            { label: 'Class / Grade', value: meta.classGrade || '________________' },
            { label: 'Subject', value: meta.subject || '________________' },
          ],
          [
            { label: 'Time Allowed', value: meta.duration || '________________' },
            { label: 'Maximum Marks', value: meta.maxMarks || '________' },
          ],
        ],
        { borderColor: RGB_BORDER_DARK, fill: RGB_ROW_ALT }
      );

      // Crisp double rule below exam header
      page.drawLine({
        start: { x: MARGIN_LEFT, y: toPdfY(cursorY) },
        end: { x: pageWidth - MARGIN_RIGHT, y: toPdfY(cursorY) },
        thickness: 1.4,
        color: RGB_NAVY,
      });
      page.drawLine({
        start: { x: MARGIN_LEFT, y: toPdfY(cursorY + 3) },
        end: { x: pageWidth - MARGIN_RIGHT, y: toPdfY(cursorY + 3) },
        thickness: 0.6,
        color: RGB_NAVY,
      });
      cursorY += 14;
      return;
    }

    if (doc.documentType === 'worksheet_generator') {
      if (meta.schoolName?.trim()) {
        drawRichParagraph([{ text: meta.schoolName.trim(), bold: true }], {
          fontSize: 10.5,
          lineHeight: 14,
          color: RGB_MUTED,
          direction: 'ltr',
          forceBold: true,
          align: 'center',
          afterSpacing: 2,
        });
      }
      drawRichParagraph([{ text: doc.title, bold: true }], {
        fontSize: 18,
        lineHeight: 23,
        color: RGB_NAVY,
        direction: titleDir,
        forceBold: true,
        afterSpacing: 3,
      });
      if (doc.subtitle.trim()) {
        drawRichParagraph([{ text: doc.subtitle }], {
          fontSize: 9.5,
          lineHeight: 13.5,
          color: RGB_MUTED,
          direction: hasRtlCharacters(doc.subtitle) ? 'rtl' : 'ltr',
          afterSpacing: 8,
        });
      }

      drawMetaGrid(
        [
          [
            { label: 'Student Name', value: '___________________________' },
            { label: 'Roll No.', value: '____________' },
          ],
          [
            {
              label: 'Class / Subject',
              value: [meta.classGrade, meta.subject].filter(Boolean).join(' · ') || '________________',
            },
            {
              label: 'Date / Marks',
              value: `${meta.date || '___/___/20__'}  |  ___ / ${meta.maxMarks || '___'}`,
            },
          ],
        ],
        { borderColor: RGB_PRIMARY, fill: RGB_MINT_SOFT }
      );
      cursorY += 4;
      return;
    }

    if (
      doc.documentType === 'lesson_plan_creator' ||
      doc.documentType === 'teaching_assistant' ||
      doc.documentType === 'assessment_evaluation' ||
      doc.documentType === 'academic_planner'
    ) {
      if (meta.schoolName?.trim()) {
        drawRichParagraph([{ text: meta.schoolName.trim().toUpperCase(), bold: true }], {
          fontSize: 9,
          lineHeight: 12,
          color: RGB_PRIMARY,
          direction: 'ltr',
          forceBold: true,
          afterSpacing: 2,
        });
      }
      drawRichParagraph([{ text: doc.title, bold: true }], {
        fontSize: 19,
        lineHeight: 24,
        color: RGB_NAVY,
        direction: titleDir,
        forceBold: true,
        afterSpacing: 3,
      });
      if (doc.subtitle.trim()) {
        drawRichParagraph([{ text: doc.subtitle }], {
          fontSize: 9.5,
          lineHeight: 13.5,
          color: RGB_MUTED,
          direction: hasRtlCharacters(doc.subtitle) ? 'rtl' : 'ltr',
          afterSpacing: 8,
        });
      }

      const pairs: Array<{ label: string; value: string }> = [];
      if (meta.classGrade) pairs.push({ label: 'Class / Grade', value: meta.classGrade });
      if (meta.subject) pairs.push({ label: 'Subject', value: meta.subject });
      if (meta.topic) pairs.push({ label: 'Topic', value: meta.topic });
      if (meta.duration) pairs.push({ label: 'Duration', value: meta.duration });
      if (meta.maxMarks) pairs.push({ label: 'Max Marks', value: meta.maxMarks });
      if (meta.termOrQuarter) pairs.push({ label: 'Term / Period', value: meta.termOrQuarter });

      if (pairs.length >= 2) {
        const gridRows: Array<Array<{ label: string; value: string }>> = [];
        for (let i = 0; i < pairs.length; i += 2) {
          gridRows.push(
            pairs[i + 1] ? [pairs[i], pairs[i + 1]] : [pairs[i], { label: '', value: '' }]
          );
        }
        drawMetaGrid(gridRows, { borderColor: RGB_BORDER, fill: RGB_MINT_SOFT });
      } else {
        page.drawRectangle({
          x: MARGIN_LEFT,
          y: toPdfY(cursorY + 2),
          width: contentWidth,
          height: 2,
          color: RGB_PRIMARY,
        });
        cursorY += 14;
      }
      return;
    }

    // Default General CHATOFF AI Header
    drawRichParagraph([{ text: doc.title, bold: true }], {
      fontSize: 20,
      lineHeight: 25,
      color: RGB_NAVY,
      direction: titleDir,
      forceBold: true,
      afterSpacing: 4,
    });

    if (doc.subtitle.trim()) {
      const subDir: TextDirection = hasRtlCharacters(doc.subtitle) ? 'rtl' : 'ltr';
      drawRichParagraph([{ text: doc.subtitle }], {
        fontSize: 10,
        lineHeight: 14,
        color: RGB_MUTED,
        direction: subDir,
        afterSpacing: 8,
      });
    }

    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(cursorY + 2),
      width: contentWidth,
      height: 2,
      color: RGB_PRIMARY,
    });
    cursorY += 16;
  };

  renderDocumentHeader();

  // ── Render Blocks ─────────────────────────────────────────────────────────
  const renderTableBlock = (block: Extract<DocBlock, { type: 'table' }>) => {
    const expandMatching = block.isMatchingTable && block.headers.length === 2;
    const effectiveHeaders: InlineRun[][] = expandMatching
      ? [block.headers[0], [{ text: 'Match', bold: true }], block.headers[1]]
      : block.headers;
    const effectiveRows: InlineRun[][][] = expandMatching
      ? block.rows.map((r) => [r[0] ?? [{ text: '' }], [{ text: '(    )' }], r[1] ?? [{ text: '' }]])
      : block.rows;

    const colCount = Math.max(
      effectiveHeaders.length,
      effectiveRows.reduce((max, r) => Math.max(max, r.length), 0),
      1
    );
    const colWidths: number[] = expandMatching
      ? [contentWidth * 0.43, contentWidth * 0.14, contentWidth * 0.43]
      : Array.from({ length: colCount }, () => contentWidth / colCount);
    const colOffsets: number[] = [];
    let accX = 0;
    for (let c = 0; c < colCount; c++) {
      colOffsets.push(accX);
      accX += colWidths[c];
    }

    const cellPadX = 6;
    const cellPadY = 6;
    const fontSize = 9.5;
    const baseLineHeight = 13.5;
    const isRtlTable = block.direction === 'rtl';

    const measureRow = (cells: InlineRun[][], isHeader: boolean) => {
      const wrappedCols: WrappedLine[][] = [];
      let maxColHeight = baseLineHeight;
      for (let c = 0; c < colCount; c++) {
        const cellRuns = cells[c] ?? [{ text: '' }];
        const lines = wrapRunsToLines(
          cellRuns,
          Math.max(24, colWidths[c] - cellPadX * 2),
          fontSize,
          fonts,
          { forceBold: isHeader, baseLineHeight }
        );
        wrappedCols.push(lines);
        const colH = lines.reduce((acc, ln) => acc + ln.lineHeight, 0);
        maxColHeight = Math.max(maxColHeight, colH);
      }
      const height = maxColHeight + cellPadY * 2;
      return { wrappedCols, height };
    };

    const drawRow = (
      cells: InlineRun[][],
      measured: { wrappedCols: WrappedLine[][]; height: number },
      isHeader: boolean,
      rowIndex: number
    ) => {
      const topY = cursorY;
      const bg = isHeader
        ? RGB_PRIMARY
        : rowIndex % 2 === 1
        ? RGB_ROW_ALT
        : RGB_WHITE;
      const textColor = isHeader ? RGB_WHITE : RGB_NAVY;

      page.drawRectangle({
        x: MARGIN_LEFT,
        y: toPdfY(topY + measured.height),
        width: contentWidth,
        height: measured.height,
        color: bg,
        borderColor: RGB_BORDER,
        borderWidth: 0.7,
      });

      for (let c = 0; c < colCount; c++) {
        const visualCol = isRtlTable ? colCount - 1 - c : c;
        const cellLeft = MARGIN_LEFT + colOffsets[visualCol];
        const cellRight = cellLeft + colWidths[visualCol];

        if (visualCol > 0) {
          page.drawLine({
            start: { x: cellLeft, y: toPdfY(topY) },
            end: { x: cellLeft, y: toPdfY(topY + measured.height) },
            thickness: 0.6,
            color: RGB_BORDER,
          });
        }

        const cellPlain = runsToPlainText(cells[c] ?? []);
        const cellDir: TextDirection =
          isRtlTable || hasRtlCharacters(cellPlain) ? 'rtl' : 'ltr';
        const isCenterMatchCol = expandMatching && c === 1;
        const lines = measured.wrappedCols[c];
        countMathInLines(lines);
        let ly = topY + cellPadY;
        for (const line of lines) {
          drawWrappedLine(
            page,
            line,
            cellLeft + cellPadX,
            cellRight - cellPadX,
            toPdfY(ly + line.ascent),
            fontSize,
            isCenterMatchCol && !isHeader ? RGB_MUTED : textColor,
            cellDir,
            fonts,
            isCenterMatchCol ? 'center' : undefined
          );
          ly += line.lineHeight;
        }
      }

      cursorY += measured.height;
    };

    const hasHeaders = effectiveHeaders.length > 0;
    const headerMeasured = hasHeaders ? measureRow(effectiveHeaders, true) : null;

    if (headerMeasured) {
      const firstRowHeight =
        effectiveRows.length > 0 ? measureRow(effectiveRows[0], false).height : 0;
      ensureSpace(headerMeasured.height + Math.min(firstRowHeight, 60));
      drawRow(effectiveHeaders, headerMeasured, true, -1);
    }

    effectiveRows.forEach((row, rIdx) => {
      const measured = measureRow(row, false);
      if (cursorY + measured.height > maxCursorY && cursorY > MARGIN_TOP + 2) {
        startNewPage();
        if (headerMeasured) {
          drawRow(effectiveHeaders, headerMeasured, true, -1);
        }
      }
      drawRow(row, measured, false, rIdx);
    });

    cursorY += 10;
  };

  const renderSectionBanner = (block: Extract<DocBlock, { type: 'sectionBanner' }>) => {
    const bannerH = 26;
    // Orphan prevention: ensure space for the banner + at least ~2 lines below it
    cursorY += 6;
    ensureSpace(bannerH + 46);
    const topY = cursorY;

    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(topY + bannerH),
      width: contentWidth,
      height: bannerH,
      color: RGB_CODE_BG,
      borderColor: RGB_BORDER,
      borderWidth: 0.75,
    });
    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(topY + bannerH),
      width: 4,
      height: bannerH,
      color: RGB_PRIMARY,
    });

    const marksText = block.marksLabel ? `[${block.marksLabel}]` : '';
    const marksLines = marksText
      ? wrapRunsToLines([{ text: marksText, bold: true }], contentWidth * 0.4, 10, fonts, {
          forceBold: true,
        })
      : [];
    const marksW = marksLines[0] ? marksLines[0].width + 12 : 0;

    const titleLines = wrapRunsToLines(
      [{ text: block.title, bold: true }],
      contentWidth - 22 - marksW,
      11.5,
      fonts,
      { forceBold: true, baseLineHeight: 15 }
    );
    if (titleLines[0]) {
      drawWrappedLine(
        page,
        titleLines[0],
        MARGIN_LEFT + 12,
        pageWidth - MARGIN_RIGHT - 10 - marksW,
        toPdfY(topY + 17),
        11.5,
        RGB_NAVY,
        block.direction,
        fonts
      );
    }

    if (marksLines[0]) {
      drawWrappedLine(
        page,
        marksLines[0],
        MARGIN_LEFT + 12,
        pageWidth - MARGIN_RIGHT - 10,
        toPdfY(topY + 16.5),
        10,
        RGB_PRIMARY,
        hasRtlCharacters(marksText) ? 'rtl' : 'ltr',
        fonts,
        'right'
      );
    }

    cursorY += bannerH + 9;
  };

  const renderMcqOptionsBlock = (options: McqOptionItem[]) => {
    const indent = 16;
    const usableW = contentWidth - indent;
    const fontSize = 10.5;
    const baseLineHeight = 15;

    const canUseTwoCol =
      options.length >= 2 &&
      options.length <= 6 &&
      options.every((opt) => runsToPlainText(opt.runs).length <= 36);

    if (!canUseTwoCol) {
      for (const opt of options) {
        const optRuns: InlineRun[] = [{ text: `(${opt.label}) `, bold: true }, ...opt.runs];
        drawRichParagraph(optRuns, {
          fontSize,
          lineHeight: baseLineHeight,
          color: RGB_NAVY,
          direction: opt.direction,
          xLeft: MARGIN_LEFT + indent,
          xRight: pageWidth - MARGIN_RIGHT,
          afterSpacing: 3,
        });
      }
      cursorY += 4;
      return;
    }

    const colGap = 14;
    const colW = (usableW - colGap) / 2;

    for (let i = 0; i < options.length; i += 2) {
      const leftOpt = options[i];
      const rightOpt = options[i + 1];

      const leftLines = wrapRunsToLines(
        [{ text: `(${leftOpt.label}) `, bold: true }, ...leftOpt.runs],
        colW,
        fontSize,
        fonts,
        { baseLineHeight }
      );
      const rightLines = rightOpt
        ? wrapRunsToLines(
            [{ text: `(${rightOpt.label}) `, bold: true }, ...rightOpt.runs],
            colW,
            fontSize,
            fonts,
            { baseLineHeight }
          )
        : [];

      countMathInLines(leftLines);
      countMathInLines(rightLines);

      const leftH = leftLines.reduce((acc, l) => acc + l.lineHeight, 0);
      const rightH = rightLines.reduce((acc, l) => acc + l.lineHeight, 0);
      const rowH = Math.max(leftH, rightH, baseLineHeight);

      ensureSpace(rowH + 4);
      const rowStartY = cursorY;

      let ly = rowStartY;
      for (const ln of leftLines) {
        drawWrappedLine(
          page,
          ln,
          MARGIN_LEFT + indent,
          MARGIN_LEFT + indent + colW,
          toPdfY(ly + ln.ascent),
          fontSize,
          RGB_NAVY,
          leftOpt.direction,
          fonts
        );
        ly += ln.lineHeight;
      }

      if (rightOpt) {
        let ry = rowStartY;
        const rLeft = MARGIN_LEFT + indent + colW + colGap;
        for (const ln of rightLines) {
          drawWrappedLine(
            page,
            ln,
            rLeft,
            rLeft + colW,
            toPdfY(ry + ln.ascent),
            fontSize,
            RGB_NAVY,
            rightOpt.direction,
            fonts
          );
          ry += ln.lineHeight;
        }
      }

      cursorY += rowH + 3;
    }

    cursorY += 5;
  };

  const renderAnswerLinesBlock = (lineCount: number, promptLabel?: string) => {
    const safeCount = Math.min(Math.max(1, lineCount), 10);
    const lineSpacing = 22;
    const labelH = promptLabel ? 15 : 0;
    ensureSpace(labelH + Math.min(safeCount, 3) * lineSpacing + 6);

    if (promptLabel) {
      drawRichParagraph([{ text: promptLabel, bold: true }], {
        fontSize: 9.5,
        lineHeight: 13,
        color: RGB_MUTED,
        direction: 'ltr',
        forceBold: true,
        afterSpacing: 4,
      });
    }

    for (let i = 0; i < safeCount; i++) {
      ensureSpace(lineSpacing);
      cursorY += lineSpacing - 4;
      page.drawLine({
        start: { x: MARGIN_LEFT + 6, y: toPdfY(cursorY) },
        end: { x: pageWidth - MARGIN_RIGHT - 6, y: toPdfY(cursorY) },
        thickness: 0.65,
        color: RGB_BORDER_DARK,
        dashArray: [2, 2],
      });
      cursorY += 4;
    }
    cursorY += 6;
  };

  const renderTrueFalseListBlock = (items: TrueFalseItem[]) => {
    const rightColW = 104;
    const statementW = contentWidth - rightColW - 16;
    const fontSize = 10.4;
    const baseLineHeight = 15;

    items.forEach((item, idx) => {
      const stmtRuns: InlineRun[] = [{ text: `${item.marker} `, bold: true }, ...item.runs];
      const lines = wrapRunsToLines(stmtRuns, statementW, fontSize, fonts, { baseLineHeight });
      countMathInLines(lines);
      const textH = lines.reduce((acc, l) => acc + l.lineHeight, 0);
      const rowH = Math.max(textH + 10, 24);
      ensureSpace(rowH + 2);
      const topY = cursorY;

      if (idx % 2 === 1) {
        page.drawRectangle({
          x: MARGIN_LEFT,
          y: toPdfY(topY + rowH),
          width: contentWidth,
          height: rowH,
          color: RGB_ROW_ALT,
        });
      }
      page.drawLine({
        start: { x: MARGIN_LEFT, y: toPdfY(topY + rowH) },
        end: { x: pageWidth - MARGIN_RIGHT, y: toPdfY(topY + rowH) },
        thickness: 0.45,
        color: RGB_BORDER,
      });

      let ly = topY + 5;
      for (const ln of lines) {
        drawWrappedLine(
          page,
          ln,
          MARGIN_LEFT + 6,
          MARGIN_LEFT + 6 + statementW,
          toPdfY(ly + ln.ascent),
          fontSize,
          RGB_NAVY,
          item.direction,
          fonts
        );
        ly += ln.lineHeight;
      }

      // Draw crisp vector checkboxes: [ ] True   [ ] False
      const cbSize = 8;
      const midY = topY + rowH / 2;
      const boxBottomY = toPdfY(midY + cbSize / 2);
      const labelBaselineY = toPdfY(midY + 3.2);
      const trueX = pageWidth - MARGIN_RIGHT - rightColW + 6;
      const falseX = trueX + 50;

      page.drawRectangle({
        x: trueX,
        y: boxBottomY,
        width: cbSize,
        height: cbSize,
        borderColor: RGB_BORDER_DARK,
        borderWidth: 0.85,
        color: RGB_WHITE,
      });
      page.drawText('True', {
        x: trueX + cbSize + 4,
        y: labelBaselineY,
        size: 9.2,
        font: fonts.sansRegular,
        color: RGB_NAVY,
      });

      page.drawRectangle({
        x: falseX,
        y: boxBottomY,
        width: cbSize,
        height: cbSize,
        borderColor: RGB_BORDER_DARK,
        borderWidth: 0.85,
        color: RGB_WHITE,
      });
      page.drawText('False', {
        x: falseX + cbSize + 4,
        y: labelBaselineY,
        size: 9.2,
        font: fonts.sansRegular,
        color: RGB_NAVY,
      });

      cursorY += rowH;
    });
    cursorY += 8;
  };

  const renderDiagramBoxBlock = (block: Extract<DocBlock, { type: 'diagramBox' }>) => {
    const headerPadX = 10;
    const headerPadY = 6;
    const headerRuns: InlineRun[] = [
      { text: block.title.toUpperCase(), bold: true },
      ...(block.instructions && block.instructions.length > 0
        ? [{ text: '  —  ' }, ...block.instructions]
        : []),
    ];
    const headerLines = wrapRunsToLines(headerRuns, contentWidth - headerPadX * 2, 9.4, fonts, {
      baseLineHeight: 13.5,
    });
    countMathInLines(headerLines);
    const headerH = Math.max(22, headerLines.reduce((acc, l) => acc + l.lineHeight, 0) + headerPadY * 2);
    const sketchH = Math.min(Math.max(block.heightLines, 4), 10) * 18;
    const totalH = headerH + sketchH;

    ensureSpace(totalH + 10);
    const topY = cursorY;

    // Header band
    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(topY + headerH),
      width: contentWidth,
      height: headerH,
      color: RGB_CODE_BG,
      borderColor: RGB_BORDER_DARK,
      borderWidth: 0.8,
    });

    let ly = topY + headerPadY;
    for (const ln of headerLines) {
      drawWrappedLine(
        page,
        ln,
        MARGIN_LEFT + headerPadX,
        pageWidth - MARGIN_RIGHT - headerPadX,
        toPdfY(ly + ln.ascent),
        9.4,
        RGB_NAVY,
        block.direction,
        fonts
      );
      ly += ln.lineHeight;
    }

    // Open white sketch / diagram frame
    page.drawRectangle({
      x: MARGIN_LEFT,
      y: toPdfY(topY + totalH),
      width: contentWidth,
      height: sketchH,
      color: RGB_WHITE,
      borderColor: RGB_BORDER_DARK,
      borderWidth: 0.8,
    });

    cursorY += totalH + 10;
  };

  const renderImageBlock = async (image: DocImageData) => {
    try {
      const embedded =
        image.mimeType === 'image/png'
          ? await pdfDoc.embedPng(image.bytes)
          : await pdfDoc.embedJpg(image.bytes);

      const maxImgW = contentWidth * 0.88;
      const maxImgH = Math.min(280, pageHeight - MARGIN_TOP - MARGIN_BOTTOM - 40);
      const scale = Math.min(
        1,
        maxImgW / Math.max(embedded.width, 1),
        maxImgH / Math.max(embedded.height, 1)
      );
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const captionH = image.caption ? 18 : 0;

      ensureSpace(drawH + captionH + 14);
      const imgX = MARGIN_LEFT + (contentWidth - drawW) / 2;
      const imgBottomY = toPdfY(cursorY + drawH);

      page.drawImage(embedded, {
        x: imgX,
        y: imgBottomY,
        width: drawW,
        height: drawH,
      });
      page.drawRectangle({
        x: imgX,
        y: imgBottomY,
        width: drawW,
        height: drawH,
        borderColor: RGB_BORDER,
        borderWidth: 0.75,
      });
      cursorY += drawH + 5;

      if (image.caption) {
        const capDir: TextDirection = hasRtlCharacters(image.caption) ? 'rtl' : 'ltr';
        drawRichParagraph([{ text: image.caption, italic: true }], {
          fontSize: 9,
          lineHeight: 12,
          color: RGB_MUTED,
          direction: capDir,
          afterSpacing: 8,
        });
      } else {
        cursorY += 8;
      }
    } catch {
      // Skip unsupported image subformat gracefully
    }
  };

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading': {
        const fontSize = block.level === 1 ? 15.5 : block.level === 2 ? 13 : 11.5;
        const lineHeight = fontSize + 5;
        const color =
          block.level === 1 ? RGB_PRIMARY : block.level === 2 ? RGB_NAVY : RGB_MUTED;
        cursorY += block.level === 1 ? 8 : 5;
        // Orphan heading prevention
        ensureSpace(lineHeight * 2 + 22);
        drawRichParagraph(block.runs, {
          fontSize,
          lineHeight,
          color,
          direction: block.direction,
          forceBold: true,
          afterSpacing: 4,
        });
        break;
      }

      case 'sectionBanner': {
        renderSectionBanner(block);
        break;
      }

      case 'paragraph': {
        drawRichParagraph(block.runs, {
          fontSize: 10.8,
          lineHeight: 16,
          color: RGB_NAVY,
          direction: block.direction,
          afterSpacing: 7,
        });
        break;
      }

      case 'bulletList': {
        for (const item of block.items) {
          const isRtl = item.direction === 'rtl';
          const indent = 16;
          ensureSpace(16);
          const markerBaselineY = toPdfY(cursorY + 11);
          const markerX = isRtl ? pageWidth - MARGIN_RIGHT - 10 : MARGIN_LEFT + 4;
          page.drawText('•', {
            x: markerX,
            y: markerBaselineY,
            size: 11,
            font: fonts.sansBold,
            color: RGB_PRIMARY,
          });
          drawRichParagraph(item.runs, {
            fontSize: 10.8,
            lineHeight: 15.5,
            color: RGB_NAVY,
            direction: item.direction,
            xLeft: isRtl ? MARGIN_LEFT : MARGIN_LEFT + indent,
            xRight: isRtl ? pageWidth - MARGIN_RIGHT - indent : pageWidth - MARGIN_RIGHT,
            afterSpacing: 3.5,
          });
        }
        cursorY += 4;
        break;
      }

      case 'numberedList': {
        block.items.forEach((item, idx) => {
          const isRtl = item.direction === 'rtl';
          const marker = item.marker ?? `${idx + 1}.`;
          const isSub = Boolean(item.indentLevel && item.indentLevel > 0);
          const baseOffset = isSub ? 20 : 0;
          const indent = baseOffset + 24;
          const marksLines = item.marksLabel
            ? wrapRunsToLines([{ text: item.marksLabel, bold: true }], 140, 9.5, fonts, {
                forceBold: true,
              })
            : [];
          const marksW = marksLines[0] ? marksLines[0].width + 10 : 0;

          ensureSpace(16);
          const markerBaselineY = toPdfY(cursorY + 11);
          const markerLines = wrapRunsToLines([{ text: marker, bold: true }], 44, 10.5, fonts, {
            forceBold: true,
          });
          const markerLine = markerLines[0];
          const markerW = markerLine ? markerLine.width : 0;
          const markerX = isRtl
            ? pageWidth - MARGIN_RIGHT - baseOffset - markerW - 2
            : MARGIN_LEFT + baseOffset + 2;
          if (markerLine) {
            drawWrappedLine(
              page,
              markerLine,
              markerX,
              markerX + markerW + 2,
              markerBaselineY,
              10.5,
              RGB_PRIMARY,
              hasRtlCharacters(marker) ? 'rtl' : 'ltr',
              fonts,
              'start'
            );
          }

          if (marksLines[0]) {
            const mw = marksLines[0].width;
            const marksX = isRtl ? MARGIN_LEFT + 2 : pageWidth - MARGIN_RIGHT - mw - 2;
            drawWrappedLine(
              page,
              marksLines[0],
              marksX,
              marksX + mw + 2,
              markerBaselineY,
              9.5,
              RGB_PRIMARY,
              hasRtlCharacters(item.marksLabel ?? '') ? 'rtl' : 'ltr',
              fonts,
              'start'
            );
          }

          drawRichParagraph(item.runs, {
            fontSize: 10.8,
            lineHeight: 15.5,
            color: RGB_NAVY,
            direction: item.direction,
            xLeft: isRtl ? MARGIN_LEFT + marksW : MARGIN_LEFT + indent,
            xRight: isRtl
              ? pageWidth - MARGIN_RIGHT - indent
              : pageWidth - MARGIN_RIGHT - marksW,
            afterSpacing: isSub ? 3 : 4.5,
          });
        });
        cursorY += 4;
        break;
      }

      case 'mcqOptions': {
        renderMcqOptionsBlock(block.options);
        break;
      }

      case 'trueFalseList': {
        renderTrueFalseListBlock(block.items);
        break;
      }

      case 'diagramBox': {
        renderDiagramBoxBlock(block);
        break;
      }

      case 'answerLines': {
        renderAnswerLinesBlock(block.lineCount, block.promptLabel);
        break;
      }

      case 'table': {
        renderTableBlock(block);
        break;
      }

      case 'mathBlock': {
        const innerPadX = 16;
        const innerPadY = 11;
        const maxMathW = contentWidth - innerPadX * 2;
        const sourceLatex = (block.latex ?? block.expression).trim();
        const measured = measureLatexForPdf(sourceLatex, 12.5, true, maxMathW);

        if (measured) {
          vectorMathCount++;
          const boxHeight = Math.max(30, measured.heightPt + innerPadY * 2);
          ensureSpace(boxHeight + 10);
          const topY = cursorY;

          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: contentWidth,
            height: boxHeight,
            color: RGB_MINT_SOFT,
            borderColor: RGB_BORDER,
            borderWidth: 0.6,
          });
          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: 3.5,
            height: boxHeight,
            color: RGB_PRIMARY,
          });

          // Center the vector equation horizontally & vertically within the equation frame
          const eqX = MARGIN_LEFT + (contentWidth - measured.widthPt) / 2;
          const topContentY = topY + (boxHeight - measured.heightPt) / 2;
          const baselineTopDown = topContentY + measured.ascentPt;

          drawMeasuredMathOnPdfPage(page, measured, {
            x: eqX,
            baselinePdfY: toPdfY(baselineTopDown),
            color: RGB_NAVY,
            fallbackFont: fonts.sansRegular,
            fallbackFontCharSet: fonts.charSets.sansRegular,
          });

          cursorY += boxHeight + 10;
        } else {
          // Graceful Unicode text fallback if expression is invalid LaTeX
          const mathLines = wrapRunsToLines(
            [{ text: block.expression, bold: true }],
            maxMathW,
            12,
            fonts,
            { forceBold: true, baseLineHeight: 17 }
          );
          const boxHeight =
            mathLines.reduce((acc, l) => acc + l.lineHeight, 0) + innerPadY * 2;
          ensureSpace(boxHeight + 8);
          const topY = cursorY;

          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: contentWidth,
            height: boxHeight,
            color: RGB_MINT_BG,
          });
          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: 4,
            height: boxHeight,
            color: RGB_PRIMARY,
          });

          let ly = topY + innerPadY;
          for (const line of mathLines) {
            drawWrappedLine(
              page,
              line,
              MARGIN_LEFT + innerPadX,
              pageWidth - MARGIN_RIGHT - innerPadX,
              toPdfY(ly + line.ascent),
              12,
              RGB_NAVY,
              'ltr',
              fonts,
              'center'
            );
            ly += line.lineHeight;
          }
          cursorY += boxHeight + 10;
        }
        break;
      }

      case 'codeBlock': {
        const innerPadX = 12;
        const innerPadY = 8;
        const codeFontSize = 9.2;
        const codeLineHeight = 13;
        const maxCodeWidth = contentWidth - innerPadX * 2;
        const rawLines = block.code.split('\n');
        const wrappedCodeStrings: string[] = [];

        for (const rawLine of rawLines) {
          const cleanLine = sanitizeForFont(rawLine, fonts.charSets.mono);
          if (!cleanLine) {
            wrappedCodeStrings.push('');
            continue;
          }
          if (fonts.mono.widthOfTextAtSize(cleanLine, codeFontSize) <= maxCodeWidth) {
            wrappedCodeStrings.push(cleanLine);
          } else {
            let chunk = '';
            for (const ch of cleanLine) {
              if (
                chunk.length > 0 &&
                fonts.mono.widthOfTextAtSize(chunk + ch, codeFontSize) > maxCodeWidth
              ) {
                wrappedCodeStrings.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            if (chunk) wrappedCodeStrings.push(chunk);
          }
        }

        const langLabel = block.language.trim().toUpperCase();
        const langHeaderH = langLabel ? 15 : 0;

        let lineIdx = 0;
        let isFirstChunk = true;
        while (lineIdx < wrappedCodeStrings.length) {
          const headerH = isFirstChunk ? langHeaderH : 0;
          const availHeight = maxCursorY - cursorY - innerPadY * 2 - headerH;
          if (availHeight < codeLineHeight * 2 && cursorY > MARGIN_TOP + 2) {
            startNewPage();
            continue;
          }
          const maxLinesHere = Math.max(
            1,
            Math.floor((maxCursorY - cursorY - innerPadY * 2 - headerH) / codeLineHeight)
          );
          const chunk = wrappedCodeStrings.slice(lineIdx, lineIdx + maxLinesHere);
          const boxHeight = chunk.length * codeLineHeight + innerPadY * 2 + headerH;
          const topY = cursorY;

          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: contentWidth,
            height: boxHeight,
            color: RGB_CODE_BG,
            borderColor: RGB_BORDER,
            borderWidth: 0.75,
          });
          page.drawRectangle({
            x: MARGIN_LEFT,
            y: toPdfY(topY + boxHeight),
            width: 3,
            height: boxHeight,
            color: RGB_PRIMARY,
          });

          let ly = topY + innerPadY;
          if (isFirstChunk && langLabel) {
            page.drawText(sanitizeForFont(langLabel, fonts.charSets.sansBold), {
              x: MARGIN_LEFT + innerPadX,
              y: toPdfY(ly + 8.5),
              size: 8.5,
              font: fonts.sansBold,
              color: RGB_PRIMARY,
            });
            ly += langHeaderH;
          }

          for (const codeLine of chunk) {
            if (codeLine.length > 0) {
              page.drawText(codeLine, {
                x: MARGIN_LEFT + innerPadX,
                y: toPdfY(ly + codeFontSize),
                size: codeFontSize,
                font: fonts.mono,
                color: RGB_NAVY,
              });
            }
            ly += codeLineHeight;
          }

          cursorY += boxHeight + 6;
          lineIdx += chunk.length;
          isFirstChunk = false;
        }
        cursorY += 4;
        break;
      }

      case 'quoteBlock': {
        const variant: CalloutVariant = block.variant ?? 'quote';
        const theme = PDF_CALLOUT_THEMES[variant];
        const innerPadX = 14;
        const innerPadY = 9;
        const isRtl = block.direction === 'rtl';

        const displayRuns: InlineRun[] = block.label
          ? [{ text: `${block.label.toUpperCase()}: `, bold: true }, ...block.runs]
          : block.runs;

        const qLines = wrapRunsToLines(
          displayRuns,
          contentWidth - innerPadX * 2,
          10.2,
          fonts,
          { forceItalic: theme.italic, baseLineHeight: 15 }
        );
        countMathInLines(qLines);
        const contentH = qLines.reduce((acc, ln) => acc + ln.lineHeight, 0);
        const boxHeight = contentH + innerPadY * 2;
        ensureSpace(boxHeight + 8);
        const topY = cursorY;

        page.drawRectangle({
          x: MARGIN_LEFT,
          y: toPdfY(topY + boxHeight),
          width: contentWidth,
          height: boxHeight,
          color: theme.fill,
          borderColor: RGB_BORDER,
          borderWidth: 0.6,
        });
        page.drawRectangle({
          x: isRtl ? pageWidth - MARGIN_RIGHT - 4 : MARGIN_LEFT,
          y: toPdfY(topY + boxHeight),
          width: 4,
          height: boxHeight,
          color: theme.border,
        });

        let ly = topY + innerPadY;
        for (const line of qLines) {
          drawWrappedLine(
            page,
            line,
            MARGIN_LEFT + innerPadX,
            pageWidth - MARGIN_RIGHT - innerPadX,
            toPdfY(ly + line.ascent),
            10.2,
            theme.textColor,
            block.direction,
            fonts
          );
          ly += line.lineHeight;
        }
        cursorY += boxHeight + 9;
        break;
      }

      case 'horizontalRule': {
        ensureSpace(14);
        cursorY += 4;
        page.drawLine({
          start: { x: MARGIN_LEFT, y: toPdfY(cursorY) },
          end: { x: pageWidth - MARGIN_RIGHT, y: toPdfY(cursorY) },
          thickness: 0.9,
          color: RGB_BORDER,
        });
        cursorY += 10;
        break;
      }

      case 'image': {
        await renderImageBlock(block.image);
        break;
      }

      case 'pageBreak': {
        startNewPage();
        break;
      }
    }
  }

  // ── Second Pass: Running Header (Pages 2+) & "Page X of Y" Footer (All Pages) ──
  const totalPages = pages.length;
  const schoolPrefix = doc.templateMeta?.schoolName?.trim();
  const rawHeader = schoolPrefix
    ? `${schoolPrefix.slice(0, 36)}  |  ${doc.title.slice(0, 38)}`
    : `CHATOFF AI  |  ${doc.title.slice(0, 62)}`;
  const headerLines = wrapRunsToLines([{ text: rawHeader }], contentWidth, 8.5, fonts);
  const headerLine = headerLines[0];

  pages.forEach((p, idx) => {
    const pageNum = idx + 1;

    if (pageNum > 1) {
      if (headerLine) {
        drawWrappedLine(
          p,
          headerLine,
          MARGIN_LEFT,
          pageWidth - MARGIN_RIGHT,
          pageHeight - 30,
          8.5,
          RGB_MUTED,
          hasRtlCharacters(rawHeader) ? 'rtl' : 'ltr',
          fonts,
          'right'
        );
      }
      p.drawLine({
        start: { x: MARGIN_LEFT, y: pageHeight - 36 },
        end: { x: pageWidth - MARGIN_RIGHT, y: pageHeight - 36 },
        thickness: 0.6,
        color: RGB_BORDER,
      });
    }

    p.drawLine({
      start: { x: MARGIN_LEFT, y: 38 },
      end: { x: pageWidth - MARGIN_RIGHT, y: 38 },
      thickness: 0.6,
      color: RGB_BORDER,
    });
    const footerLabel = `Page ${pageNum} of ${totalPages}`;
    const footerWidth = fonts.sansRegular.widthOfTextAtSize(footerLabel, 8.5);
    p.drawText(footerLabel, {
      x: (pageWidth - footerWidth) / 2,
      y: 24,
      size: 8.5,
      font: fonts.sansRegular,
      color: RGB_MUTED,
    });
  });

  const pdfBytes = await pdfDoc.save();

  const securityCheck = validateDocumentBytes(pdfBytes, {
    fileName: 'export.pdf',
    declaredMimeType: 'application/pdf',
  });
  if (!securityCheck.ok) {
    throw new Error(`Generated PDF failed integrity validation: ${securityCheck.error}`);
  }

  return {
    bytes: pdfBytes,
    byteLength: pdfBytes.byteLength,
    pageCount: totalPages,
    pageWidthPt: pageWidth,
    pageHeightPt: pageHeight,
    vectorMathCount,
  };
}
