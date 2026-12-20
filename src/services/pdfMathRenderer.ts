import {
  appendBezierCurve,
  closePath,
  concatTransformationMatrix,
  fill,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  setFillingColor,
  setLineWidth,
  setStrokingColor,
  stroke,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
  type RGB,
} from 'pdf-lib';
import {
  renderLatexToSvgAst,
  type MathSvgNode,
  type MathSvgRenderResult,
} from './mathJaxEngine';

/**
 * Native Vector MathJax-to-PDF Renderer for CHATOFF AI.
 *
 * Converts MathJax 3.2.2's locally generated SVG AST directly into crisp vector PDF
 * drawing operations (`pdf-lib` content stream paths, rectangles, and affine transforms).
 *
 * Key properties:
 * - Zero screenshots, zero raster pixelation, infinitely sharp at any print DPI.
 * - Works identically in both browser and Node.js environments.
 * - Matches in-app MathJax preview glyph-for-glyph (fractions, radicals, matrices,
 *   summations, integrals, aligned multi-line equations, Greek, subscripts/superscripts).
 * - Computes exact baseline-aligned metrics (`widthPt`, `heightPt`, `ascentPt`, `descentPt`)
 *   from MathJax's `viewBox` and `vertical-align` so inline math sits naturally on text
 *   baselines and display math centers cleanly with automatic scale-to-fit.
 */

// 1ex in MathJax's TeX font metrics is ~0.442em; calibrated so equations match DejaVuSans x-height
const EX_TO_FONT_RATIO = 0.48;
const DEFAULT_UNITS_PER_EX = 442;

export interface PdfMathMeasurement {
  renderResult: MathSvgRenderResult;
  viewBox: [number, number, number, number]; // [minX, minY, vbW, vbH]
  widthPt: number;
  heightPt: number;
  ascentPt: number; // height above text baseline
  descentPt: number; // depth below text baseline (positive downward)
  scale: number; // PDF points per MathJax SVG unit
}

function parseExValue(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*(ex|em|px)?$/i);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (match[2] ?? 'ex').toLowerCase();
  if (unit === 'em') return num * 2.26;
  if (unit === 'px') return num / 8;
  return num;
}

function parseViewBox(raw: string | undefined): [number, number, number, number] | null {
  if (!raw) return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  if (parts[2] <= 0 || parts[3] <= 0) return null;
  return [parts[0], parts[1], parts[2], parts[3]];
}

/**
 * Measures a LaTeX expression using MathJax 3.2.2 SVG output and computes exact
 * PDF point dimensions and baseline metrics.
 */
export function measureLatexForPdf(
  rawLatex: string,
  fontSizePt: number,
  isDisplay: boolean,
  maxWidthPt?: number
): PdfMathMeasurement | null {
  const renderResult = renderLatexToSvgAst(rawLatex, isDisplay);
  if (!renderResult) return null;

  const viewBox = parseViewBox(renderResult.svg.attrs['viewBox']);
  if (!viewBox) return null;

  const [, vbMinY, vbW, vbH] = viewBox;
  const widthEx = parseExValue(renderResult.width) ?? vbW / DEFAULT_UNITS_PER_EX;
  const heightEx = parseExValue(renderResult.height) ?? vbH / DEFAULT_UNITS_PER_EX;
  const verticalAlignEx = parseExValue(renderResult.verticalAlign);

  const exPt = fontSizePt * EX_TO_FONT_RATIO;
  let widthPt = Math.max(2, widthEx * exPt);
  let heightPt = Math.max(2, heightEx * exPt);

  // Derive PDF points per SVG coordinate unit from viewBox width
  let scale = widthPt / vbW;
  // Reconcile heightPt directly from vbH * scale to preserve exact aspect ratio
  heightPt = vbH * scale;

  // Auto-scale down proportionally if wider than available container width (never clip!)
  if (maxWidthPt && maxWidthPt > 16 && widthPt > maxWidthPt) {
    const shrink = maxWidthPt / widthPt;
    widthPt *= shrink;
    heightPt *= shrink;
    scale *= shrink;
  }

  // MathJax viewBox has y=0 at the math baseline (in SVG coords, minY is negative above baseline,
  // and minY + vbH is positive below baseline!). verticalAlignEx matches -(minY + vbH) / unitsPerEx.
  let descentPt: number;
  if (verticalAlignEx !== null) {
    const rawDescent = Math.max(0, -verticalAlignEx * exPt);
    // Keep proportion if scaled down
    const widthRatio = widthPt / Math.max(2, widthEx * exPt);
    descentPt = rawDescent * widthRatio;
  } else {
    descentPt = Math.max(0, (vbMinY + vbH) * scale);
  }
  const ascentPt = Math.max(fontSizePt * 0.5, heightPt - descentPt);

  return {
    renderResult,
    viewBox,
    widthPt,
    heightPt,
    ascentPt,
    descentPt,
    scale,
  };
}

// ---------------------------------------------------------------------------
// 2D Affine Matrix Utilities & SVG Transform Parser
// Matrix representation: [a, b, c, d, e, f] corresponding to PDF `cm` operator:
//   x' = a*x + c*y + e
//   y' = b*x + d*y + f
// ---------------------------------------------------------------------------

type Matrix2D = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function parseSvgTransform(raw: string | undefined): Matrix2D | null {
  if (!raw || !raw.trim()) return null;
  let mat: Matrix2D = [1, 0, 0, 1, 0, 0];
  const fnRegex = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  let matchedAny = false;

  while ((match = fnRegex.exec(raw)) !== null) {
    matchedAny = true;
    const fn = match[1].toLowerCase();
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((s) => Number.parseFloat(s));
    if (nums.some((n) => !Number.isFinite(n))) continue;

    if (fn === 'translate') {
      const tx = nums[0] ?? 0;
      const ty = nums[1] ?? 0;
      mat = multiplyMatrix(mat, [1, 0, 0, 1, tx, ty]);
    } else if (fn === 'scale') {
      const sx = nums[0] ?? 1;
      const sy = nums.length >= 2 ? nums[1] : sx;
      mat = multiplyMatrix(mat, [sx, 0, 0, sy, 0, 0]);
    } else if (fn === 'matrix' && nums.length >= 6) {
      mat = multiplyMatrix(mat, [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]]);
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        mat = multiplyMatrix(mat, [1, 0, 0, 1, cx, cy]);
        mat = multiplyMatrix(mat, [cos, sin, -sin, cos, 0, 0]);
        mat = multiplyMatrix(mat, [1, 0, 0, 1, -cx, -cy]);
      } else {
        mat = multiplyMatrix(mat, [cos, sin, -sin, cos, 0, 0]);
      }
    } else if (fn === 'skewx' && nums.length >= 1) {
      const t = Math.tan((nums[0] * Math.PI) / 180);
      mat = multiplyMatrix(mat, [1, 0, t, 1, 0, 0]);
    } else if (fn === 'skewy' && nums.length >= 1) {
      const t = Math.tan((nums[0] * Math.PI) / 180);
      mat = multiplyMatrix(mat, [1, t, 0, 1, 0, 0]);
    }
  }

  return matchedAny ? mat : null;
}

// ---------------------------------------------------------------------------
// Complete SVG Path `d` -> PDF Content Stream Operators Parser
// Supports M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z
// ---------------------------------------------------------------------------

const PATH_TOKEN_REGEX = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function svgPathToPdfOperators(d: string): PDFOperator[] {
  const tokens = d.match(PATH_TOKEN_REGEX);
  if (!tokens || tokens.length === 0) return [];

  const ops: PDFOperator[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let lastCmd = '';

  const isCommand = (tok: string) => /^[a-zA-Z]$/.test(tok);
  const nextNum = (): number => {
    const n = Number.parseFloat(tokens[i++] ?? '0');
    return Number.isFinite(n) ? n : 0;
  };
  const hasMoreNumbers = (): boolean => i < tokens.length && !isCommand(tokens[i]);

  while (i < tokens.length) {
    if (isCommand(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      break;
    }

    switch (cmd) {
      case 'M':
      case 'm': {
        let first = true;
        while (hasMoreNumbers()) {
          const x = nextNum();
          const y = nextNum();
          const absX = cmd === 'm' ? curX + x : x;
          const absY = cmd === 'm' ? curY + y : y;
          if (first) {
            ops.push(moveTo(absX, absY));
            startX = absX;
            startY = absY;
            first = false;
          } else {
            ops.push(lineTo(absX, absY));
          }
          curX = absX;
          curY = absY;
          lastCtrlX = curX;
          lastCtrlY = curY;
          lastCmd = cmd;
        }
        break;
      }

      case 'L':
      case 'l': {
        while (hasMoreNumbers()) {
          const x = nextNum();
          const y = nextNum();
          const absX = cmd === 'l' ? curX + x : x;
          const absY = cmd === 'l' ? curY + y : y;
          ops.push(lineTo(absX, absY));
          curX = absX;
          curY = absY;
          lastCtrlX = curX;
          lastCtrlY = curY;
          lastCmd = cmd;
        }
        break;
      }

      case 'H':
      case 'h': {
        while (hasMoreNumbers()) {
          const x = nextNum();
          const absX = cmd === 'h' ? curX + x : x;
          ops.push(lineTo(absX, curY));
          curX = absX;
          lastCtrlX = curX;
          lastCtrlY = curY;
          lastCmd = cmd;
        }
        break;
      }

      case 'V':
      case 'v': {
        while (hasMoreNumbers()) {
          const y = nextNum();
          const absY = cmd === 'v' ? curY + y : y;
          ops.push(lineTo(curX, absY));
          curY = absY;
          lastCtrlX = curX;
          lastCtrlY = curY;
          lastCmd = cmd;
        }
        break;
      }

      case 'C':
      case 'c': {
        while (hasMoreNumbers()) {
          const x1 = nextNum();
          const y1 = nextNum();
          const x2 = nextNum();
          const y2 = nextNum();
          const x = nextNum();
          const y = nextNum();
          const rel = cmd === 'c';
          const cx1 = rel ? curX + x1 : x1;
          const cy1 = rel ? curY + y1 : y1;
          const cx2 = rel ? curX + x2 : x2;
          const cy2 = rel ? curY + y2 : y2;
          const ax = rel ? curX + x : x;
          const ay = rel ? curY + y : y;
          ops.push(appendBezierCurve(cx1, cy1, cx2, cy2, ax, ay));
          lastCtrlX = cx2;
          lastCtrlY = cy2;
          curX = ax;
          curY = ay;
          lastCmd = cmd;
        }
        break;
      }

      case 'S':
      case 's': {
        while (hasMoreNumbers()) {
          const x2 = nextNum();
          const y2 = nextNum();
          const x = nextNum();
          const y = nextNum();
          const rel = cmd === 's';
          const cx1 =
            lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's'
              ? 2 * curX - lastCtrlX
              : curX;
          const cy1 =
            lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's'
              ? 2 * curY - lastCtrlY
              : curY;
          const cx2 = rel ? curX + x2 : x2;
          const cy2 = rel ? curY + y2 : y2;
          const ax = rel ? curX + x : x;
          const ay = rel ? curY + y : y;
          ops.push(appendBezierCurve(cx1, cy1, cx2, cy2, ax, ay));
          lastCtrlX = cx2;
          lastCtrlY = cy2;
          curX = ax;
          curY = ay;
          lastCmd = cmd;
        }
        break;
      }

      case 'Q':
      case 'q': {
        while (hasMoreNumbers()) {
          const qx = nextNum();
          const qy = nextNum();
          const x = nextNum();
          const y = nextNum();
          const rel = cmd === 'q';
          const aqx = rel ? curX + qx : qx;
          const aqy = rel ? curY + qy : qy;
          const ax = rel ? curX + x : x;
          const ay = rel ? curY + y : y;
          // Elevate quadratic Bezier (cur, q, end) to exact cubic Bezier
          const cx1 = curX + (2 / 3) * (aqx - curX);
          const cy1 = curY + (2 / 3) * (aqy - curY);
          const cx2 = ax + (2 / 3) * (aqx - ax);
          const cy2 = ay + (2 / 3) * (aqy - ay);
          ops.push(appendBezierCurve(cx1, cy1, cx2, cy2, ax, ay));
          lastCtrlX = aqx;
          lastCtrlY = aqy;
          curX = ax;
          curY = ay;
          lastCmd = cmd;
        }
        break;
      }

      case 'T':
      case 't': {
        while (hasMoreNumbers()) {
          const x = nextNum();
          const y = nextNum();
          const rel = cmd === 't';
          const aqx =
            lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't'
              ? 2 * curX - lastCtrlX
              : curX;
          const aqy =
            lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't'
              ? 2 * curY - lastCtrlY
              : curY;
          const ax = rel ? curX + x : x;
          const ay = rel ? curY + y : y;
          const cx1 = curX + (2 / 3) * (aqx - curX);
          const cy1 = curY + (2 / 3) * (aqy - curY);
          const cx2 = ax + (2 / 3) * (aqx - ax);
          const cy2 = ay + (2 / 3) * (aqy - ay);
          ops.push(appendBezierCurve(cx1, cy1, cx2, cy2, ax, ay));
          lastCtrlX = aqx;
          lastCtrlY = aqy;
          curX = ax;
          curY = ay;
          lastCmd = cmd;
        }
        break;
      }

      case 'A':
      case 'a': {
        // Approximate elliptical arc with straight segment fallback if encountered
        while (hasMoreNumbers()) {
          nextNum(); // rx
          nextNum(); // ry
          nextNum(); // xAxisRotation
          nextNum(); // largeArcFlag
          nextNum(); // sweepFlag
          const x = nextNum();
          const y = nextNum();
          const ax = cmd === 'a' ? curX + x : x;
          const ay = cmd === 'a' ? curY + y : y;
          ops.push(lineTo(ax, ay));
          curX = ax;
          curY = ay;
          lastCtrlX = curX;
          lastCtrlY = curY;
          lastCmd = cmd;
        }
        break;
      }

      case 'Z':
      case 'z': {
        ops.push(closePath());
        curX = startX;
        curY = startY;
        lastCtrlX = curX;
        lastCtrlY = curY;
        lastCmd = cmd;
        cmd = '';
        break;
      }

      default: {
        // Skip unknown command arguments safely
        while (hasMoreNumbers()) nextNum();
        cmd = '';
        break;
      }
    }
  }

  return ops;
}

function collectDefs(
  node: MathSvgNode,
  defs: Map<string, Extract<MathSvgNode, { kind: 'element' }>>
): void {
  if (node.kind !== 'element') return;
  if (node.tag === 'defs') {
    for (const child of node.children) {
      if (child.kind === 'element' && child.attrs['id']) {
        defs.set(child.attrs['id'], child);
      }
    }
    return;
  }
  for (const child of node.children) {
    collectDefs(child, defs);
  }
}

interface DrawStyleState {
  fillNone: boolean;
  strokeActive: boolean;
  strokeWidth: number;
}

/**
 * Draws a measured MathJax SVG equation onto a `pdf-lib` `PDFPage` using native vector paths.
 *
 * Coordinate convention:
 * - `x`: left edge of the equation in PDF coordinates (left-to-right).
 * - `baselinePdfY`: PDF Y coordinate (bottom-up) of the surrounding text baseline.
 *   The equation's bottom sits at `baselinePdfY - measurement.descentPt` and top at
 *   `baselinePdfY + measurement.ascentPt`.
 */
export function drawMeasuredMathOnPdfPage(
  page: PDFPage,
  measurement: PdfMathMeasurement,
  options: {
    x: number;
    baselinePdfY: number;
    color: RGB;
    fallbackFont?: PDFFont;
    fallbackFontCharSet?: Set<number>;
  }
): void {
  const { renderResult, viewBox, scale, heightPt, descentPt } = measurement;
  const [vbMinX, vbMinY] = viewBox;

  const defs = new Map<string, Extract<MathSvgNode, { kind: 'element' }>>();
  collectDefs(renderResult.svg, defs);

  // Map SVG coordinate (sx, sy) to PDF coordinate (px, py):
  //   px = x + (sx - vbMinX) * scale
  //   topPdfY = baselinePdfY - descentPt + heightPt
  //   py = topPdfY - (sy - vbMinY) * scale
  // In affine matrix [a, b, c, d, e, f]:
  //   a = scale, b = 0, c = 0, d = -scale,
  //   e = x - vbMinX * scale,
  //   f = topPdfY + vbMinY * scale
  const topPdfY = options.baselinePdfY - descentPt + heightPt;
  const rootMatrix: Matrix2D = [
    scale,
    0,
    0,
    -scale,
    options.x - vbMinX * scale,
    topPdfY + vbMinY * scale,
  ];

  const ops: PDFOperator[] = [];
  const textFallbacks: Array<{
    text: string;
    pdfX: number;
    pdfY: number;
    fontSize: number;
  }> = [];

  ops.push(
    pushGraphicsState(),
    concatTransformationMatrix(...rootMatrix),
    setFillingColor(options.color),
    setStrokingColor(options.color),
    setLineWidth(40) // Default MathJax stroke width in SVG units (~0.04em)
  );

  const walkNode = (
    node: MathSvgNode,
    parentStyle: DrawStyleState,
    currentMatrix: Matrix2D,
    depth: number
  ) => {
    if (node.kind !== 'element' || depth > 40) return;
    if (node.tag === 'defs' || node.tag === 'title') return;

    const attrs = node.attrs;
    const fillAttr = (attrs['fill'] ?? '').trim().toLowerCase();
    const strokeAttr = (attrs['stroke'] ?? '').trim().toLowerCase();
    const strokeWidthAttr = attrs['stroke-width']
      ? Number.parseFloat(attrs['stroke-width'])
      : Number.NaN;

    const nextStyle: DrawStyleState = {
      fillNone: fillAttr === 'none' ? true : fillAttr ? false : parentStyle.fillNone,
      strokeActive:
        strokeAttr === 'none'
          ? false
          : strokeAttr
          ? true
          : parentStyle.strokeActive,
      strokeWidth:
        Number.isFinite(strokeWidthAttr) && strokeWidthAttr >= 0
          ? strokeWidthAttr
          : parentStyle.strokeWidth,
    };

    const transformMat = parseSvgTransform(attrs['transform']);
    const needsStatePush =
      transformMat !== null ||
      (Number.isFinite(strokeWidthAttr) && strokeWidthAttr !== parentStyle.strokeWidth);

    let activeMatrix = currentMatrix;
    if (needsStatePush) {
      ops.push(pushGraphicsState());
      if (transformMat) {
        ops.push(concatTransformationMatrix(...transformMat));
        activeMatrix = multiplyMatrix(currentMatrix, transformMat);
      }
      if (Number.isFinite(strokeWidthAttr) && strokeWidthAttr >= 0) {
        ops.push(setLineWidth(strokeWidthAttr));
      }
    }

    if (node.tag === 'path') {
      const d = attrs['d'];
      if (d) {
        const pathOps = svgPathToPdfOperators(d);
        if (pathOps.length > 0) {
          if (!nextStyle.fillNone) {
            ops.push(...pathOps, fill());
          }
          if (nextStyle.strokeActive && nextStyle.strokeWidth > 0) {
            ops.push(...pathOps, stroke());
          }
        }
      }
    } else if (node.tag === 'use') {
      const href = attrs['href'] ?? attrs['xlink:href'] ?? '';
      const id = href.startsWith('#') ? href.slice(1) : href;
      const target = defs.get(id);
      if (target) {
        const ux = attrs['x'] ? Number.parseFloat(attrs['x']) : 0;
        const uy = attrs['y'] ? Number.parseFloat(attrs['y']) : 0;
        const hasOffset = (Number.isFinite(ux) && ux !== 0) || (Number.isFinite(uy) && uy !== 0);
        if (hasOffset) {
          const offsetMat: Matrix2D = [
            1,
            0,
            0,
            1,
            Number.isFinite(ux) ? ux : 0,
            Number.isFinite(uy) ? uy : 0,
          ];
          ops.push(pushGraphicsState(), concatTransformationMatrix(...offsetMat));
          walkNode(target, nextStyle, multiplyMatrix(activeMatrix, offsetMat), depth + 1);
          ops.push(popGraphicsState());
        } else {
          walkNode(target, nextStyle, activeMatrix, depth + 1);
        }
      }
    } else if (node.tag === 'rect') {
      const rx = Number.parseFloat(attrs['x'] ?? '0');
      const ry = Number.parseFloat(attrs['y'] ?? '0');
      const rw = Number.parseFloat(attrs['width'] ?? '0');
      const rh = Number.parseFloat(attrs['height'] ?? '0');
      if (
        Number.isFinite(rx) &&
        Number.isFinite(ry) &&
        Number.isFinite(rw) &&
        Number.isFinite(rh) &&
        rw > 0 &&
        rh > 0
      ) {
        if (!nextStyle.fillNone) {
          ops.push(rectangle(rx, ry, rw, rh), fill());
        }
        if (nextStyle.strokeActive && nextStyle.strokeWidth > 0) {
          ops.push(rectangle(rx, ry, rw, rh), stroke());
        }
      }
    } else if (node.tag === 'line') {
      const x1 = Number.parseFloat(attrs['x1'] ?? '0');
      const y1 = Number.parseFloat(attrs['y1'] ?? '0');
      const x2 = Number.parseFloat(attrs['x2'] ?? '0');
      const y2 = Number.parseFloat(attrs['y2'] ?? '0');
      if (
        Number.isFinite(x1) &&
        Number.isFinite(y1) &&
        Number.isFinite(x2) &&
        Number.isFinite(y2)
      ) {
        ops.push(moveTo(x1, y1), lineTo(x2, y2), stroke());
      }
    } else if (node.tag === 'polygon' || node.tag === 'polyline') {
      const nums = (attrs['points'] ?? '')
        .trim()
        .split(/[\s,]+/)
        .map((n) => Number.parseFloat(n))
        .filter(Number.isFinite);
      if (nums.length >= 4) {
        const polyOps: PDFOperator[] = [moveTo(nums[0], nums[1])];
        for (let k = 2; k + 1 < nums.length; k += 2) {
          polyOps.push(lineTo(nums[k], nums[k + 1]));
        }
        if (node.tag === 'polygon') polyOps.push(closePath());
        if (!nextStyle.fillNone && node.tag === 'polygon') {
          ops.push(...polyOps, fill());
        }
        if (nextStyle.strokeActive && nextStyle.strokeWidth > 0) {
          ops.push(...polyOps, stroke());
        }
      }
    } else if (node.tag === 'text' && options.fallbackFont) {
      // Fallback for rare Unicode characters MathJax emits as SVG <text> (e.g., Urdu inside \text{})
      const rawTxt = node.children
        .map((c) => (c.kind === 'text' ? c.value : ''))
        .join('')
        .trim();
      if (rawTxt) {
        const tx = Number.parseFloat(attrs['x'] ?? '0') || 0;
        const ty = Number.parseFloat(attrs['y'] ?? '0') || 0;
        const [a, b, c, d, e, f] = activeMatrix;
        const pdfX = a * tx + c * ty + e;
        const pdfY = b * tx + d * ty + f;
        const rawSize = Number.parseFloat(attrs['font-size'] ?? '884') || 884;
        const effFontSize = Math.max(5, Math.abs(rawSize * Math.hypot(a, b)));
        textFallbacks.push({ text: rawTxt, pdfX, pdfY, fontSize: effFontSize });
      }
    } else {
      for (const child of node.children) {
        walkNode(child, nextStyle, activeMatrix, depth + 1);
      }
    }

    if (needsStatePush) {
      ops.push(popGraphicsState());
    }
  };

  for (const child of renderResult.svg.children) {
    walkNode(
      child,
      { fillNone: false, strokeActive: false, strokeWidth: 0 },
      rootMatrix,
      0
    );
  }

  ops.push(popGraphicsState());
  page.pushOperators(...ops);

  // Draw any rare fallback <text> nodes safely using the embedded PDF font
  if (textFallbacks.length > 0 && options.fallbackFont) {
    for (const tf of textFallbacks) {
      let clean = tf.text;
      if (options.fallbackFontCharSet) {
        clean = Array.from(tf.text)
          .filter((ch) => options.fallbackFontCharSet!.has(ch.codePointAt(0) ?? 0))
          .join('');
      }
      if (clean.trim()) {
        page.drawText(clean, {
          x: tf.pdfX,
          y: tf.pdfY,
          size: tf.fontSize,
          font: options.fallbackFont,
          color: options.color,
        });
      }
    }
  }
}
