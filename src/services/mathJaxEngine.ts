import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { STATE } from 'mathjax-full/js/core/MathItem.js';
import { sanitizeLatexForMathJax } from './mathLatexParser';

/**
 * Local bundled MathJax 3.2.2 SVG AST converter for CHATOFF AI Web Preview.
 *
 * Design & Security guarantees:
 * - Zero CDN, zero external network calls, zero external webfont loads (`fontCache: 'local'`).
 * - Excludes unsafe TeX packages (`html`, `require`, `autoload`, `tagformat`) and bounds
 *   `maxMacros` (1000) and `maxBuffer` (10240) to prevent macro-expansion bombs.
 * - Converts MathJax's internal LiteElement tree into a strictly allowlisted SVG AST
 *   rendered with pure React SVG elements (NEVER `dangerouslySetInnerHTML` or `innerHTML`).
 * - Also exposes MathJax's parsed Presentation MathML AST (`renderLatexToMathMlAst`)
 *   for native Microsoft Word OMML (`<m:oMath>`) document export.
 * - Bounded LRU cache prevents duplicate typesetting across streaming updates & re-renders.
 * - Any initialization or conversion error degrades cleanly to `null` so the caller renders
 *   the Unicode fallback and ordinary chat messages never break.
 */

export type MathSvgNode =
  | {
      kind: 'element';
      tag: AllowedSvgTag;
      attrs: Record<string, string>;
      style?: Record<string, string>;
      children: MathSvgNode[];
    }
  | {
      kind: 'text';
      value: string;
    };

export interface MathSvgRenderResult {
  svg: Extract<MathSvgNode, { kind: 'element' }>;
  width: string;
  height: string;
  verticalAlign?: string;
}

export interface MathMlNode {
  kind: string;
  attrs: Record<string, string>;
  text?: string;
  children: MathMlNode[];
}

export interface MathJaxEngineStats {
  conversions: number;
  cacheHits: number;
  failures: number;
  cacheSize: number;
  initialized: boolean;
  unavailable: boolean;
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'defs',
  'g',
  'path',
  'use',
  'rect',
  'line',
  'text',
  'tspan',
  'title',
  'polygon',
  'polyline',
  'circle',
  'ellipse',
] as const);

export type AllowedSvgTag =
  | 'svg'
  | 'defs'
  | 'g'
  | 'path'
  | 'use'
  | 'rect'
  | 'line'
  | 'text'
  | 'tspan'
  | 'title'
  | 'polygon'
  | 'polyline'
  | 'circle'
  | 'ellipse';

const ALLOWED_SVG_ATTRS = new Set([
  'viewBox',
  'width',
  'height',
  'role',
  'focusable',
  'id',
  'd',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'points',
  'transform',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'text-anchor',
  'xlink:href',
  'href',
  'data-mml-node',
  'data-mjx-texclass',
  'data-c',
  'data-variant',
]);

const ALLOWED_STYLE_PROPS = new Set([
  'vertical-align',
  'color',
  'fill',
  'stroke',
  'overflow',
]);

const EXCLUDED_PACKAGES = new Set(['html', 'require', 'autoload', 'tagformat']);
const SAFE_TEX_PACKAGES = AllPackages.filter((pkg) => !EXCLUDED_PACKAGES.has(pkg));

const MAX_CACHE_ENTRIES = 500;

interface LiteLikeNode {
  kind?: string;
  value?: string;
  attributes?: Record<string, string>;
  children?: LiteLikeNode[];
}

interface MmlLikeNode {
  kind?: string;
  isKind?: (kind: string) => boolean;
  getText?: () => string;
  attributes?: {
    getAllAttributes?: () => Record<string, unknown>;
  };
  childNodes?: MmlLikeNode[];
}

interface MathJaxDocumentLike {
  convert(math: string, options: { display: boolean; end?: number }): LiteLikeNode;
}

let mathDocument: MathJaxDocumentLike | null = null;
let initAttempted = false;
let engineUnavailable = false;
let simulatedFailure = false;

const formulaCache = new Map<string, MathSvgRenderResult | null>();
const mmlCache = new Map<string, MathMlNode | null>();
const stats = {
  conversions: 0,
  cacheHits: 0,
  failures: 0,
};

function isFailureSimulated(): boolean {
  if (simulatedFailure) return true;
  if (
    typeof globalThis !== 'undefined' &&
    (globalThis as Record<string, unknown>).__chatoffSimulateMathJaxFailure === true
  ) {
    return true;
  }
  return false;
}

function ensureMathJaxDocument(): MathJaxDocumentLike | null {
  if (isFailureSimulated() || engineUnavailable) return null;
  if (mathDocument) return mathDocument;
  if (initAttempted) return null;

  initAttempted = true;
  try {
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const tex = new TeX({
      packages: SAFE_TEX_PACKAGES,
      maxMacros: 1000,
      maxBuffer: 10240,
      formatError: (_jax: unknown, err: Error) => {
        throw err;
      },
    });
    const svg = new SVG({
      fontCache: 'local',
    });
    mathDocument = mathjax.document('', {
      InputJax: tex,
      OutputJax: svg,
    }) as unknown as MathJaxDocumentLike;
    return mathDocument;
  } catch {
    engineUnavailable = true;
    stats.failures++;
    return null;
  }
}

function parseSafeStyle(rawStyle: string | undefined): Record<string, string> | undefined {
  if (!rawStyle) return undefined;
  const out: Record<string, string> = {};
  for (const decl of rawStyle.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    // Block url(...) or expression(...) in CSS values
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;
    if (val) {
      out[prop] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function toSafeSvgAst(node: LiteLikeNode): MathSvgNode | null {
  if (!node || !node.kind) return null;
  if (node.kind === '#text') {
    return { kind: 'text', value: node.value ?? '' };
  }

  const tag = node.kind.toLowerCase();
  if (!ALLOWED_SVG_TAGS.has(tag as AllowedSvgTag)) {
    return null;
  }

  const rawAttrs = node.attributes ?? {};
  // Reject MathJax merror nodes so broken TeX gracefully falls back to readable text
  if (rawAttrs['data-mml-node'] === 'merror') {
    throw new Error('MathJax merror node detected');
  }

  const safeAttrs: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawAttrs)) {
    if (!ALLOWED_SVG_ATTRS.has(key) || typeof val !== 'string') continue;
    // Only allow fragment-local `#...` references on href / xlink:href
    if (key === 'href' || key === 'xlink:href') {
      if (!val.startsWith('#')) continue;
      safeAttrs['href'] = val;
      continue;
    }
    safeAttrs[key] = val;
  }

  const safeStyle = parseSafeStyle(rawAttrs['style']);
  const children: MathSvgNode[] = [];
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      const converted = toSafeSvgAst(child);
      if (converted) children.push(converted);
    }
  }

  return {
    kind: 'element',
    tag: tag as AllowedSvgTag,
    attrs: safeAttrs,
    style: safeStyle,
    children,
  };
}

function setCached(key: string, value: MathSvgRenderResult | null): void {
  if (formulaCache.has(key)) {
    formulaCache.delete(key);
  } else if (formulaCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = formulaCache.keys().next().value;
    if (oldestKey !== undefined) {
      formulaCache.delete(oldestKey);
    }
  }
  formulaCache.set(key, value);
}

/**
 * Converts a LaTeX expression into a sanitized, cached MathJax 3 SVG AST.
 * Returns `null` if input is invalid/incomplete or MathJax is unavailable so callers
 * cleanly fall back to readable Unicode notation without breaking chat messages.
 */
export function renderLatexToSvgAst(
  rawLatex: string,
  isDisplay: boolean
): MathSvgRenderResult | null {
  if (isFailureSimulated() || engineUnavailable) {
    return null;
  }

  const sanitized = sanitizeLatexForMathJax(rawLatex);
  if (!sanitized) return null;

  const cacheKey = `${isDisplay ? 'D' : 'I'}|${sanitized}`;
  if (formulaCache.has(cacheKey)) {
    stats.cacheHits++;
    const hit = formulaCache.get(cacheKey) ?? null;
    // Refresh LRU order
    formulaCache.delete(cacheKey);
    formulaCache.set(cacheKey, hit);
    return hit;
  }

  const doc = ensureMathJaxDocument();
  if (!doc) return null;

  try {
    const mjxContainer = doc.convert(sanitized, { display: isDisplay });
    const rawSvg = mjxContainer?.children?.find((c) => c?.kind === 'svg');
    if (!rawSvg) {
      stats.failures++;
      setCached(cacheKey, null);
      return null;
    }

    const svgAst = toSafeSvgAst(rawSvg);
    if (!svgAst || svgAst.kind !== 'element' || svgAst.tag !== 'svg') {
      stats.failures++;
      setCached(cacheKey, null);
      return null;
    }

    const result: MathSvgRenderResult = {
      svg: svgAst,
      width: svgAst.attrs['width'] ?? 'auto',
      height: svgAst.attrs['height'] ?? 'auto',
      verticalAlign: svgAst.style?.['vertical-align'],
    };

    stats.conversions++;
    setCached(cacheKey, result);
    return result;
  } catch {
    stats.failures++;
    setCached(cacheKey, null);
    return null;
  }
}

function toSafeMmlAst(node: MmlLikeNode): MathMlNode | null {
  if (!node) return null;
  if (typeof node.isKind === 'function' && node.isKind('text')) {
    return {
      kind: 'text',
      attrs: {},
      text: typeof node.getText === 'function' ? node.getText() : '',
      children: [],
    };
  }

  const kind = node.kind ?? '';
  if (!kind) return null;
  if (kind === 'merror') {
    throw new Error('MathJax merror node detected');
  }

  const rawAttrs = node.attributes?.getAllAttributes?.() ?? {};
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawAttrs)) {
    if (v !== undefined && v !== null) {
      attrs[k] = String(v);
    }
  }

  const children: MathMlNode[] = [];
  if (Array.isArray(node.childNodes)) {
    for (const child of node.childNodes) {
      const converted = toSafeMmlAst(child);
      if (converted) children.push(converted);
    }
  }

  return { kind, attrs, children };
}

function setMmlCached(key: string, value: MathMlNode | null): void {
  if (mmlCache.has(key)) {
    mmlCache.delete(key);
  } else if (mmlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mmlCache.keys().next().value;
    if (oldestKey !== undefined) {
      mmlCache.delete(oldestKey);
    }
  }
  mmlCache.set(key, value);
}

/**
 * Converts a LaTeX expression into a sanitized, cached MathJax 3 Presentation MathML AST.
 * Used by the Word (.docx) OMML export engine so equations export as native Word math.
 */
export function renderLatexToMathMlAst(
  rawLatex: string,
  isDisplay: boolean
): MathMlNode | null {
  if (isFailureSimulated() || engineUnavailable) {
    return null;
  }

  const sanitized = sanitizeLatexForMathJax(rawLatex);
  if (!sanitized) return null;

  const cacheKey = `${isDisplay ? 'D' : 'I'}|${sanitized}`;
  if (mmlCache.has(cacheKey)) {
    const hit = mmlCache.get(cacheKey) ?? null;
    mmlCache.delete(cacheKey);
    mmlCache.set(cacheKey, hit);
    return hit;
  }

  const doc = ensureMathJaxDocument();
  if (!doc) return null;

  try {
    const rawMml = doc.convert(sanitized, {
      display: isDisplay,
      end: STATE.CONVERT,
    }) as unknown as MmlLikeNode;
    const mmlAst = toSafeMmlAst(rawMml);
    if (!mmlAst) {
      setMmlCached(cacheKey, null);
      return null;
    }
    setMmlCached(cacheKey, mmlAst);
    return mmlAst;
  } catch {
    setMmlCached(cacheKey, null);
    return null;
  }
}

export function getMathJaxRenderStats(): MathJaxEngineStats {
  return {
    conversions: stats.conversions,
    cacheHits: stats.cacheHits,
    failures: stats.failures,
    cacheSize: formulaCache.size,
    initialized: mathDocument !== null,
    unavailable: engineUnavailable || simulatedFailure,
  };
}

export function getSafeMathJaxPackages(): readonly string[] {
  return SAFE_TEX_PACKAGES;
}

export function clearMathJaxCache(): void {
  formulaCache.clear();
  mmlCache.clear();
}

export function setMathJaxFailureSimulationForTest(shouldFail: boolean): void {
  simulatedFailure = shouldFail;
}

export function resetMathJaxEngineStatsForTest(): void {
  formulaCache.clear();
  mmlCache.clear();
  stats.conversions = 0;
  stats.cacheHits = 0;
  stats.failures = 0;
  simulatedFailure = false;
}
