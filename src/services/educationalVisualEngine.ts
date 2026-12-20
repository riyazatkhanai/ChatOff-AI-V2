/**
 * CHATOFF AI Web Preview Inline Educational Visual Engine
 *
 * Mirrors Android's EducationalVisualModels + EducationalVisualParser + AiResponseVisualSanitizer:
 * - Parses ```chatoff-visual / ```visual / ```diagram JSON blocks cleanly
 * - Evaluates math expressions safely in pure TypeScript (zero eval / Function)
 * - Intercepts & sanitizes leaked tool-call JSON (dalle.text2im, action_input, tool_code, image_gen)
 *   and fake placeholders ("The graph is generated above."), automatically recovering structured
 *   inline bar/line/pie/function charts when data is present.
 */

import { CHATOFF_ERROR_MESSAGES } from './chatoffBranding.ts';

export type VisualCategory = 'math_graph' | 'geometry' | 'science_diagram' | 'illustration';

export interface PlottedFunction {
  expression: string;
  label: string;
}

export interface PlottedPoint {
  x: number;
  y: number;
  label?: string;
}

export interface BarItem {
  label: string;
  value: number;
}

export interface LineSeries {
  name: string;
  points: PlottedPoint[];
}

export interface PieSlice {
  label: string;
  value: number;
}

export interface NumberLineMarker {
  value: number;
  label?: string;
  filled: boolean;
}

export interface NumberLineInterval {
  start: number;
  end: number;
  startInclusive: boolean;
  endInclusive: boolean;
}

export interface FlowchartNode {
  id: string;
  label: string;
  shape?: 'start_end' | 'process' | 'decision';
}

export interface FlowchartEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ProcessStep {
  title: string;
  detail?: string;
}

export type VisualPayload =
  | {
      kind: 'function_graph';
      xMin: number;
      xMax: number;
      yMin: number;
      yMax: number;
      xLabel: string;
      yLabel: string;
      functions: PlottedFunction[];
      points: PlottedPoint[];
    }
  | {
      kind: 'bar_chart';
      isHistogram: boolean;
      xLabel: string;
      yLabel: string;
      items: BarItem[];
    }
  | {
      kind: 'line_chart';
      xLabel: string;
      yLabel: string;
      series: LineSeries[];
    }
  | {
      kind: 'pie_chart';
      slices: PieSlice[];
    }
  | {
      kind: 'number_line';
      min: number;
      max: number;
      step: number;
      markers: NumberLineMarker[];
      intervals: NumberLineInterval[];
    }
  | {
      kind: 'geometry';
      shapeType: string;
      sideA: number;
      sideB: number;
      sideC: number;
      radius: number;
      width: number;
      height: number;
      angleDegrees: number;
      unit: string;
      vertexLabels: string[];
      showAreaSquares: boolean;
      points: Array<{ name: string; x: number; y: number }>;
      segments: Array<{ from: string; to: string; label?: string }>;
    }
  | {
      kind: 'science_diagram';
      diagramType: string;
      labels: string[];
    }
  | {
      kind: 'flowchart';
      nodes: FlowchartNode[];
      edges: FlowchartEdge[];
    }
  | {
      kind: 'process_cycle';
      isCycle: boolean;
      steps: ProcessStep[];
    };

export interface EducationalVisualSpec {
  visualId: string;
  visualType: string;
  category: VisualCategory;
  categoryLabel: string;
  title: string;
  description: string;
  payload: VisualPayload;
}

export type VisualParseResult =
  | { ok: true; spec: EducationalVisualSpec }
  | { ok: false; titleHint: string; reason: string };

const MAX_JSON_CHARS = 16_000;

export function isVisualFenceLanguage(lang: string): boolean {
  const normalized = lang.trim().toLowerCase();
  return (
    normalized === 'chatoff-visual' ||
    normalized === 'chatoff_visual' ||
    normalized === 'visual' ||
    normalized === 'diagram'
  );
}

export function extractVisualTitleHint(partialJson: string): string {
  const match = /"title"\s*:\s*"([^"\n]{2,64})"/.exec(partialJson);
  return match?.[1]?.trim() || 'Educational Visual';
}

// ---------------------------------------------------------------------------
// Pure-TypeScript Safe Mathematical Expression Evaluator (Zero eval / Function)
// ---------------------------------------------------------------------------

export function normalizeMathExpression(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^(?:[a-zA-Z]\s*\(\s*x\s*\)|y)\s*=\s*/, '');
  s = s
    .replace(/[−–]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/π/g, 'pi')
    .replace(/\s+/g, '');
  return s;
}

export function evaluateMathExpression(rawExpression: string, x: number): number | null {
  const expr = normalizeMathExpression(rawExpression);
  if (!expr || expr.length > 160) return null;
  if (/[^0-9a-zA-Z_+\-*/^().,]/.test(expr)) return null;

  let pos = 0;

  const peek = (): string => expr[pos] ?? '';
  const consume = (): string => expr[pos++] ?? '';

  function parseExpression(): number {
    let value = parseTerm();
    while (pos < expr.length) {
      const ch = peek();
      if (ch === '+') {
        consume();
        value += parseTerm();
      } else if (ch === '-') {
        consume();
        value -= parseTerm();
      } else {
        break;
      }
    }
    return value;
  }

  function parseTerm(): number {
    let value = parsePower();
    while (pos < expr.length) {
      const ch = peek();
      if (ch === '*') {
        consume();
        value *= parsePower();
      } else if (ch === '/') {
        consume();
        const denom = parsePower();
        if (Math.abs(denom) < 1e-12) return Number.NaN;
        value /= denom;
      } else if (ch === '(' || /[a-zA-Z]/.test(ch)) {
        // Implicit multiplication: 2x, 2(x+1), 3sin(x)
        value *= parsePower();
      } else {
        break;
      }
    }
    return value;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const ch = peek();
    if (ch === '(') {
      consume();
      const inner = parseExpression();
      if (peek() !== ')') return Number.NaN;
      consume();
      return inner;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const start = pos;
      while (pos < expr.length && ((expr[pos] >= '0' && expr[pos] <= '9') || expr[pos] === '.')) {
        pos++;
      }
      const parsed = Number.parseFloat(expr.slice(start, pos));
      return Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    if (/[a-zA-Z]/.test(ch)) {
      const start = pos;
      while (pos < expr.length && /[a-zA-Z0-9_]/.test(expr[pos])) {
        pos++;
      }
      const ident = expr.slice(start, pos).toLowerCase();
      if (ident === 'x') return x;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;

      if (peek() === '(') {
        consume();
        const arg = parseExpression();
        if (peek() !== ')') return Number.NaN;
        consume();
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return arg < 0 ? Number.NaN : Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'ln':
            return arg <= 0 ? Number.NaN : Math.log(arg);
          case 'log':
          case 'log10':
            return arg <= 0 ? Number.NaN : Math.log10(arg);
          case 'exp':
            return Math.exp(arg);
          default:
            return Number.NaN;
        }
      }
      return Number.NaN;
    }

    return Number.NaN;
  }

  const result = parseExpression();
  if (pos !== expr.length || !Number.isFinite(result) || Math.abs(result) > 1e9) {
    return null;
  }
  return result;
}

// ---------------------------------------------------------------------------
// EducationalVisualParser
// ---------------------------------------------------------------------------

function toFiniteNumber(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Number.parseFloat(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function formatFallbackTitle(visualType: string): string {
  if (!visualType) return 'Educational Visual';
  return visualType
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const GEOMETRY_TYPES = new Set([
  'right_triangle', 'pythagoras_theorem', 'equilateral_triangle', 'isosceles_triangle',
  'scalene_triangle', 'triangle', 'square', 'rectangle', 'circle', 'semicircle',
  'circle_chord_tangent', 'parallelogram', 'trapezium', 'rhombus', 'polygon',
  'parallel_transversal', 'perpendicular_lines', 'angle', 'angle_bisector',
  'coordinate_geometry', 'congruent_triangles', 'similar_triangles',
  'cube', 'cuboid', 'cylinder', 'cone', 'sphere', 'prism',
]);

const SCIENCE_TYPES = new Set([
  'electric_circuit', 'reflection_refraction', 'force_diagram', 'motion_diagram',
  'light_rays', 'simple_machine', 'energy_transformation', 'magnetic_field',
  'atomic_structure', 'molecule', 'chemical_bonding', 'chemical_reaction',
  'periodic_excerpt', 'lab_apparatus', 'plant_cell', 'animal_cell', 'human_heart',
  'digestive_system', 'respiratory_system', 'circulatory_system', 'photosynthesis',
  'plant_anatomy', 'food_chain', 'ecosystem',
]);

const ILLUSTRATION_TYPES = new Set([
  'flowchart', 'timeline', 'classification_chart', 'mind_map',
  'process_diagram', 'cycle_diagram',
]);

export function parseEducationalVisual(rawJson: string): VisualParseResult {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return {
      ok: false,
      titleHint: 'Educational Visual',
      reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed,
    };
  }
  if (trimmed.length > MAX_JSON_CHARS) {
    return {
      ok: false,
      titleHint: extractVisualTitleHint(trimmed),
      reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed,
    };
  }

  let root: Record<string, unknown>;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        titleHint: extractVisualTitleHint(trimmed),
        reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed,
      };
    }
    root = parsed as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      titleHint: extractVisualTitleHint(trimmed),
      reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed,
    };
  }

  const rawType = String(root.visualType ?? root.type ?? '')
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, '_');
  const title =
    typeof root.title === 'string' && root.title.trim()
      ? root.title.trim().slice(0, 96)
      : formatFallbackTitle(rawType);
  const description =
    typeof root.description === 'string' && root.description.trim()
      ? root.description.trim().slice(0, 220)
      : typeof root.caption === 'string' && root.caption.trim()
      ? root.caption.trim().slice(0, 220)
      : '';
  const dataObj =
    (root.structuredData && typeof root.structuredData === 'object'
      ? (root.structuredData as Record<string, unknown>)
      : root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root);

  const visualId =
    typeof root.visualId === 'string' && root.visualId.trim()
      ? root.visualId.trim()
      : `vis_${Math.abs(trimmed.length * 31 + title.length * 17)}`;

  // 1. Bar Chart & Histogram
  if (rawType === 'bar_chart' || rawType === 'bar_graph' || rawType === 'histogram') {
    const rawItems = Array.isArray(dataObj.items)
      ? dataObj.items
      : Array.isArray(dataObj.bars)
      ? dataObj.bars
      : Array.isArray(dataObj.data)
      ? dataObj.data
      : [];
    const items: BarItem[] = [];
    for (const entry of rawItems.slice(0, 20)) {
      if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const label = String(rec.label ?? rec.name ?? rec.category ?? '').trim();
        const value = toFiniteNumber(rec.value ?? rec.count ?? rec.y, Number.NaN);
        if (label && Number.isFinite(value)) {
          items.push({ label: label.slice(0, 28), value });
        }
      }
    }
    // Support parallel arrays: labels + values
    if (items.length === 0 && Array.isArray(dataObj.labels) && Array.isArray(dataObj.values)) {
      const len = Math.min(dataObj.labels.length, dataObj.values.length, 20);
      for (let i = 0; i < len; i++) {
        const label = String(dataObj.labels[i] ?? '').trim();
        const value = toFiniteNumber(dataObj.values[i], Number.NaN);
        if (label && Number.isFinite(value)) {
          items.push({ label: label.slice(0, 28), value });
        }
      }
    }
    if (items.length === 0) {
      return { ok: false, titleHint: title, reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed };
    }
    return {
      ok: true,
      spec: {
        visualId,
        visualType: rawType === 'histogram' ? 'histogram' : 'bar_chart',
        category: 'math_graph',
        categoryLabel: 'Math Graph',
        title,
        description,
        payload: {
          kind: 'bar_chart',
          isHistogram: rawType === 'histogram',
          xLabel: String(dataObj.xLabel ?? 'Category'),
          yLabel: String(dataObj.yLabel ?? 'Value'),
          items,
        },
      },
    };
  }

  // 2. Line Chart
  if (rawType === 'line_chart' || rawType === 'line_graph') {
    const series: LineSeries[] = [];
    if (Array.isArray(dataObj.series)) {
      for (const s of dataObj.series.slice(0, 5)) {
        if (!s || typeof s !== 'object') continue;
        const rec = s as Record<string, unknown>;
        const name = String(rec.name ?? rec.label ?? 'Series').trim();
        const pts: PlottedPoint[] = [];
        if (Array.isArray(rec.points)) {
          for (const p of rec.points.slice(0, 40)) {
            if (!p || typeof p !== 'object') continue;
            const pr = p as Record<string, unknown>;
            const x = toFiniteNumber(pr.x, Number.NaN);
            const y = toFiniteNumber(pr.y, Number.NaN);
            if (Number.isFinite(x) && Number.isFinite(y)) {
              pts.push({ x, y, label: typeof pr.label === 'string' ? pr.label : undefined });
            }
          }
        }
        if (pts.length >= 2) series.push({ name, points: pts });
      }
    } else if (Array.isArray(dataObj.points)) {
      const pts: PlottedPoint[] = [];
      for (const p of dataObj.points.slice(0, 40)) {
        if (!p || typeof p !== 'object') continue;
        const pr = p as Record<string, unknown>;
        const x = toFiniteNumber(pr.x, Number.NaN);
        const y = toFiniteNumber(pr.y, Number.NaN);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          pts.push({ x, y, label: typeof pr.label === 'string' ? pr.label : undefined });
        }
      }
      if (pts.length >= 2) series.push({ name: title, points: pts });
    }
    if (series.length === 0) {
      return { ok: false, titleHint: title, reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed };
    }
    return {
      ok: true,
      spec: {
        visualId,
        visualType: 'line_chart',
        category: 'math_graph',
        categoryLabel: 'Math Graph',
        title,
        description,
        payload: {
          kind: 'line_chart',
          xLabel: String(dataObj.xLabel ?? 'X'),
          yLabel: String(dataObj.yLabel ?? 'Y'),
          series,
        },
      },
    };
  }

  // 3. Pie Chart
  if (rawType === 'pie_chart' || rawType === 'pie_graph') {
    const rawSlices = Array.isArray(dataObj.slices)
      ? dataObj.slices
      : Array.isArray(dataObj.items)
      ? dataObj.items
      : [];
    const slices: PieSlice[] = [];
    for (const s of rawSlices.slice(0, 12)) {
      if (!s || typeof s !== 'object') continue;
      const rec = s as Record<string, unknown>;
      const label = String(rec.label ?? rec.name ?? '').trim();
      const value = toFiniteNumber(rec.value, Number.NaN);
      if (label && Number.isFinite(value) && value > 0) {
        slices.push({ label: label.slice(0, 28), value });
      }
    }
    if (slices.length === 0) {
      return { ok: false, titleHint: title, reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed };
    }
    return {
      ok: true,
      spec: {
        visualId,
        visualType: 'pie_chart',
        category: 'math_graph',
        categoryLabel: 'Math Graph',
        title,
        description,
        payload: { kind: 'pie_chart', slices },
      },
    };
  }

  // 4. Number Line
  if (rawType === 'number_line') {
    const min = toFiniteNumber(dataObj.min, -5);
    const max = toFiniteNumber(dataObj.max, 5);
    const step = Math.max(0.25, toFiniteNumber(dataObj.step, 1));
    const markers: NumberLineMarker[] = [];
    if (Array.isArray(dataObj.markers)) {
      for (const m of dataObj.markers.slice(0, 12)) {
        if (!m || typeof m !== 'object') continue;
        const rec = m as Record<string, unknown>;
        const value = toFiniteNumber(rec.value, Number.NaN);
        if (Number.isFinite(value)) {
          markers.push({
            value,
            label: typeof rec.label === 'string' ? rec.label : String(value),
            filled: rec.filled !== false,
          });
        }
      }
    }
    const intervals: NumberLineInterval[] = [];
    if (Array.isArray(dataObj.intervals)) {
      for (const iv of dataObj.intervals.slice(0, 6)) {
        if (!iv || typeof iv !== 'object') continue;
        const rec = iv as Record<string, unknown>;
        const start = toFiniteNumber(rec.start, Number.NaN);
        const end = toFiniteNumber(rec.end, Number.NaN);
        if (Number.isFinite(start) && Number.isFinite(end)) {
          intervals.push({
            start,
            end,
            startInclusive: rec.startInclusive !== false,
            endInclusive: rec.endInclusive !== false,
          });
        }
      }
    }
    return {
      ok: true,
      spec: {
        visualId,
        visualType: 'number_line',
        category: 'math_graph',
        categoryLabel: 'Math Graph',
        title,
        description,
        payload: {
          kind: 'number_line',
          min: Math.min(min, max - 1),
          max: Math.max(max, min + 1),
          step,
          markers,
          intervals,
        },
      },
    };
  }

  // 5. Function / Linear / Quadratic / Coordinate Graph
  if (
    rawType === 'function_graph' ||
    rawType === 'linear_graph' ||
    rawType === 'quadratic_graph' ||
    rawType === 'coordinate_graph'
  ) {
    const functions: PlottedFunction[] = [];
    if (Array.isArray(dataObj.functions)) {
      for (const fn of dataObj.functions.slice(0, 4)) {
        if (!fn || typeof fn !== 'object') continue;
        const rec = fn as Record<string, unknown>;
        const expression = String(rec.expression ?? rec.formula ?? '').trim();
        if (expression) {
          functions.push({
            expression,
            label: String(rec.label ?? `y = ${expression}`),
          });
        }
      }
    } else if (typeof dataObj.expression === 'string' && dataObj.expression.trim()) {
      functions.push({
        expression: dataObj.expression.trim(),
        label: `y = ${dataObj.expression.trim()}`,
      });
    }
    const points: PlottedPoint[] = [];
    if (Array.isArray(dataObj.points)) {
      for (const p of dataObj.points.slice(0, 20)) {
        if (!p || typeof p !== 'object') continue;
        const rec = p as Record<string, unknown>;
        const x = toFiniteNumber(rec.x, Number.NaN);
        const y = toFiniteNumber(rec.y, Number.NaN);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          points.push({ x, y, label: typeof rec.label === 'string' ? rec.label : undefined });
        }
      }
    }
    if (functions.length === 0 && points.length === 0) {
      return { ok: false, titleHint: title, reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed };
    }
    const xMin = toFiniteNumber(dataObj.xMin, -6);
    const xMax = toFiniteNumber(dataObj.xMax, 6);
    const yMin = toFiniteNumber(dataObj.yMin, -6);
    const yMax = toFiniteNumber(dataObj.yMax, 10);
    return {
      ok: true,
      spec: {
        visualId,
        visualType: rawType,
        category: 'math_graph',
        categoryLabel: 'Math Graph',
        title,
        description,
        payload: {
          kind: 'function_graph',
          xMin: Math.min(xMin, xMax - 1),
          xMax: Math.max(xMax, xMin + 1),
          yMin: Math.min(yMin, yMax - 1),
          yMax: Math.max(yMax, yMin + 1),
          xLabel: String(dataObj.xLabel ?? 'x'),
          yLabel: String(dataObj.yLabel ?? 'y'),
          functions,
          points,
        },
      },
    };
  }

  // 6. Geometry Figures
  if (GEOMETRY_TYPES.has(rawType)) {
    const vertexLabels = Array.isArray(dataObj.vertexLabels)
      ? dataObj.vertexLabels.map((v) => String(v)).slice(0, 6)
      : ['A', 'B', 'C'];
    const points: Array<{ name: string; x: number; y: number }> = [];
    if (Array.isArray(dataObj.points)) {
      for (const p of dataObj.points.slice(0, 12)) {
        if (!p || typeof p !== 'object') continue;
        const rec = p as Record<string, unknown>;
        points.push({
          name: String(rec.name ?? rec.label ?? 'P'),
          x: toFiniteNumber(rec.x, 0),
          y: toFiniteNumber(rec.y, 0),
        });
      }
    }
    const segments: Array<{ from: string; to: string; label?: string }> = [];
    if (Array.isArray(dataObj.segments)) {
      for (const s of dataObj.segments.slice(0, 12)) {
        if (!s || typeof s !== 'object') continue;
        const rec = s as Record<string, unknown>;
        segments.push({
          from: String(rec.from ?? ''),
          to: String(rec.to ?? ''),
          label: typeof rec.label === 'string' ? rec.label : undefined,
        });
      }
    }
    return {
      ok: true,
      spec: {
        visualId,
        visualType: rawType,
        category: 'geometry',
        categoryLabel: 'Geometry',
        title,
        description,
        payload: {
          kind: 'geometry',
          shapeType: rawType,
          sideA: toFiniteNumber(dataObj.sideA, 3),
          sideB: toFiniteNumber(dataObj.sideB, 4),
          sideC: toFiniteNumber(dataObj.sideC, 5),
          radius: toFiniteNumber(dataObj.radius, 5),
          width: toFiniteNumber(dataObj.width, 8),
          height: toFiniteNumber(dataObj.height, 5),
          angleDegrees: toFiniteNumber(dataObj.angleDegrees, 60),
          unit: String(dataObj.unit ?? 'cm'),
          vertexLabels,
          showAreaSquares: Boolean(dataObj.showAreaSquares || rawType === 'pythagoras_theorem'),
          points,
          segments,
        },
      },
    };
  }

  // 7. Science Diagrams
  if (SCIENCE_TYPES.has(rawType)) {
    const labels = Array.isArray(root.labels)
      ? root.labels.map((l) => String(l)).slice(0, 10)
      : Array.isArray(dataObj.labels)
      ? dataObj.labels.map((l) => String(l)).slice(0, 10)
      : [];
    return {
      ok: true,
      spec: {
        visualId,
        visualType: rawType,
        category: 'science_diagram',
        categoryLabel: 'Science Diagram',
        title,
        description,
        payload: {
          kind: 'science_diagram',
          diagramType: rawType,
          labels,
        },
      },
    };
  }

  // 8. Educational Illustrations (Flowchart / Timeline / Cycle / Process / Mind-map)
  if (ILLUSTRATION_TYPES.has(rawType)) {
    if (Array.isArray(dataObj.nodes) && dataObj.nodes.length > 0) {
      const nodes: FlowchartNode[] = dataObj.nodes.slice(0, 10).map((n, idx) => {
        const rec = (n && typeof n === 'object' ? n : {}) as Record<string, unknown>;
        return {
          id: String(rec.id ?? idx + 1),
          label: String(rec.label ?? rec.title ?? `Step ${idx + 1}`).slice(0, 40),
          shape:
            rec.shape === 'start_end' || rec.shape === 'decision'
              ? rec.shape
              : 'process',
        };
      });
      const edges: FlowchartEdge[] = Array.isArray(dataObj.edges)
        ? dataObj.edges.slice(0, 14).map((e) => {
            const rec = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
            return {
              from: String(rec.from ?? ''),
              to: String(rec.to ?? ''),
              label: typeof rec.label === 'string' ? rec.label : undefined,
            };
          })
        : [];
      return {
        ok: true,
        spec: {
          visualId,
          visualType: rawType,
          category: 'illustration',
          categoryLabel: 'Illustration',
          title,
          description,
          payload: { kind: 'flowchart', nodes, edges },
        },
      };
    }

    const rawSteps = Array.isArray(dataObj.steps)
      ? dataObj.steps
      : Array.isArray(dataObj.events)
      ? dataObj.events
      : [];
    const steps: ProcessStep[] = rawSteps.slice(0, 8).map((s, idx) => {
      if (typeof s === 'string') return { title: s.slice(0, 40) };
      const rec = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      return {
        title: String(rec.stepTitle ?? rec.title ?? rec.label ?? `Step ${idx + 1}`).slice(0, 40),
        detail: typeof rec.detail === 'string' ? rec.detail.slice(0, 60) : undefined,
      };
    });
    if (steps.length > 0) {
      return {
        ok: true,
        spec: {
          visualId,
          visualType: rawType,
          category: 'illustration',
          categoryLabel: 'Illustration',
          title,
          description,
          payload: {
            kind: 'process_cycle',
            isCycle: rawType === 'cycle_diagram',
            steps,
          },
        },
      };
    }
  }

  return {
    ok: false,
    titleHint: title,
    reason: CHATOFF_ERROR_MESSAGES.visual_generation_failed,
  };
}

// ---------------------------------------------------------------------------
// Response Sanitizer & Automatic Chart Recovery (Part 4 Fix)
// ---------------------------------------------------------------------------

const TOOL_LEAK_SIGNATURE =
  /(?:dalle\.text2im|text2im|"action_input"|"action"\s*:\s*"[^"]*(?:dalle|image|chart|graph|plot|draw)[^"]*"|"tool_code"|"tool_name"\s*:\s*"[^"]*(?:dalle|image|graph|chart)|"image_gen"|"chart_gen")/i;

const FAKE_PLACEHOLDER_LINE =
  /^\s*(?:>\s*)?(?:\*{1,2})?(?:the\s+(?:bar\s+|line\s+|pie\s+|coordinate\s+|histogram\s+)?(?:graph|chart|diagram|figure|plot|image|visual)\s+(?:is|has\s+been|was)\s+(?:generated|created|drawn|shown|displayed)\s+(?:above|below)|here\s+is\s+the\s+(?:generated\s+)?(?:graph|chart|image|diagram)\s+above|\[(?:bar\s+|line\s+|pie\s+)?(?:graph|chart|image|diagram)\s+(?:generated|shown|inserted)[^\]]*\]|!\[[^\]]*\]\(\s*(?:sandbox:|attachment:|generated:|about:blank|#)[^)]*\))\.?(?:\*{1,2})?\s*$/i;

const RESERVED_KEYS = new Set([
  'action', 'action_input', 'prompt', 'size', 'width', 'height', 'n',
  'xmin', 'xmax', 'ymin', 'ymax', 'step', 'min', 'max', 'type', 'visualtype',
  'title', 'description', 'caption', 'xlabel', 'ylabel', 'color', 'value', 'label',
  'total', 'sum', 'average', 'mean', 'maximum', 'minimum', 'range', 'scale', 'count',
]);

function looksLikePartialToolLeak(text: string): boolean {
  const tail = text.slice(-500);
  return (
    /\{\s*"(?:action|action_input|tool_name|tool_code)"\s*:/.test(tail) ||
    /dalle\.text2im/i.test(tail)
  );
}

function looksLikeUnlabeledVisualJson(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  return (
    trimmed.includes('"visualType"') ||
    trimmed.includes('"bar_chart"') ||
    trimmed.includes('"line_chart"') ||
    trimmed.includes('"pie_chart"')
  );
}

function findBalancedJsonEnd(src: string, startIndex: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  const limit = Math.min(startIndex + 16_000, src.length);
  for (let i = startIndex; i < limit; i++) {
    const ch = src[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else {
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function unpackToolPrompt(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return raw;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    const actionInput = obj.action_input;
    if (typeof actionInput === 'string') {
      try {
        const inner = JSON.parse(actionInput) as Record<string, unknown>;
        if (typeof inner.prompt === 'string' && inner.prompt.trim()) return inner.prompt;
      } catch {
        // Not nested JSON
      }
      return actionInput;
    }
    if (actionInput && typeof actionInput === 'object') {
      const rec = actionInput as Record<string, unknown>;
      if (typeof rec.prompt === 'string' && rec.prompt.trim()) return rec.prompt;
      return JSON.stringify(actionInput);
    }
    if (typeof obj.prompt === 'string' && obj.prompt.trim()) return obj.prompt;
  } catch {
    // ignore
  }
  return raw;
}

export function extractChartDataPairs(text: string): BarItem[] {
  if (!text.trim()) return [];
  const seen = new Map<string, number>();

  // 1. Markdown table rows: | A | 20 |
  const tableRegex = /^\s*\|\s*([^|\n]+?)\s*\|\s*(-?\d+(?:\.\d+)?)\s*\|?\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = tableRegex.exec(text)) !== null) {
    const label = m[1].trim().replace(/\*\*/g, '');
    const value = Number.parseFloat(m[2]);
    if (
      label &&
      !/^[-:\s]+$/.test(label) &&
      !RESERVED_KEYS.has(label.toLowerCase()) &&
      Number.isFinite(value)
    ) {
      seen.set(label, value);
    }
  }
  if (seen.size >= 2) {
    return Array.from(seen.entries())
      .slice(0, 16)
      .map(([label, value]) => ({ label, value }));
  }

  // 2. Key-value pairs: A = 20, B = 35, C = 25, D = 40, E = 30
  const kvRegex = /(?:^|[\s,;(|•\-*])([A-Za-z][A-Za-z0-9 _/-]{0,22}?)\s*(?:=|:)\s*(-?\d+(?:\.\d+)?)\b/gm;
  while ((m = kvRegex.exec(text)) !== null) {
    const label = m[1].trim().replace(/^[*`"']+|[*`"']+$/g, '');
    const value = Number.parseFloat(m[2]);
    const lower = label.toLowerCase();
    if (!label || label.length > 20 || RESERVED_KEYS.has(lower) || !Number.isFinite(value)) {
      continue;
    }
    if (!seen.has(label)) {
      seen.set(label, value);
    }
  }
  return Array.from(seen.entries())
    .slice(0, 16)
    .map(([label, value]) => ({ label, value }));
}

function inferChartTitle(text: string, fallback: string): string {
  const heading = /^#{1,3}\s+([^\n]{3,60})$/m.exec(text)?.[1]?.trim();
  if (heading) return heading.replace(/\*\*/g, '');
  const phrase =
    /(?:bar graph|bar chart|line graph|pie chart|histogram)\s+(?:of|for|showing)\s+([^.\n"]{3,48})/i.exec(
      text
    )?.[1]?.trim();
  if (phrase) return phrase.charAt(0).toUpperCase() + phrase.slice(1);
  return fallback;
}

function wrapVisualFence(json: string): string {
  return `\`\`\`chatoff-visual\n${json}\n\`\`\``;
}

function tryBuildVisualBlockFromText(primaryText: string, fallbackContext: string): string | null {
  if (primaryText.trim().startsWith('{')) {
    const direct = parseEducationalVisual(primaryText);
    if (direct.ok) return wrapVisualFence(primaryText.trim());
  }

  const unpacked = unpackToolPrompt(primaryText);
  const combinedLower = `${unpacked}\n${primaryText}\n${fallbackContext}`.toLowerCase();
  const pairs = extractChartDataPairs(unpacked);
  const effectivePairs = pairs.length >= 2 ? pairs : extractChartDataPairs(fallbackContext);

  if (effectivePairs.length >= 2) {
    const isPie = combinedLower.includes('pie chart') || combinedLower.includes('pie graph');
    const isLine =
      !isPie && (combinedLower.includes('line graph') || combinedLower.includes('line chart'));
    const isHistogram = !isPie && !isLine && combinedLower.includes('histogram');
    const title = inferChartTitle(
      unpacked || fallbackContext,
      isPie ? 'Pie Chart' : isLine ? 'Line Graph' : isHistogram ? 'Histogram' : 'Bar Graph'
    );

    let spec: Record<string, unknown>;
    if (isPie) {
      spec = {
        visualType: 'pie_chart',
        title,
        data: { slices: effectivePairs },
      };
    } else if (isLine && effectivePairs.every((p) => Number.isFinite(Number(p.label)))) {
      spec = {
        visualType: 'line_chart',
        title,
        data: {
          xLabel: 'X',
          yLabel: 'Value',
          series: [
            {
              name: title,
              points: effectivePairs.map((p) => ({ x: Number(p.label), y: p.value })),
            },
          ],
        },
      };
    } else {
      spec = {
        visualType: isHistogram ? 'histogram' : 'bar_chart',
        title,
        data: {
          xLabel: 'Category',
          yLabel: 'Value',
          items: effectivePairs,
        },
      };
    }

    const serialized = JSON.stringify(spec);
    if (parseEducationalVisual(serialized).ok) {
      return wrapVisualFence(serialized);
    }
  }

  // Equation graph recovery
  const eqMatch = /\by\s*=\s*([0-9xX+\-*/^().\s]{2,36})/i.exec(unpacked || primaryText);
  if (eqMatch) {
    const expr = eqMatch[1].trim().replace(/[.,;]+$/, '');
    if (evaluateMathExpression(expr, 1) !== null) {
      const isQuad = expr.includes('^2') || expr.includes('²');
      const spec = {
        visualType: isQuad ? 'quadratic_graph' : 'function_graph',
        title: `Graph of y = ${expr}`,
        data: {
          xMin: -6,
          xMax: 6,
          yMin: -6,
          yMax: 10,
          functions: [{ expression: expr, label: `y = ${expr}` }],
        },
      };
      const serialized = JSON.stringify(spec);
      if (parseEducationalVisual(serialized).ok) {
        return wrapVisualFence(serialized);
      }
    }
  }

  return null;
}

export function sanitizeVisualResponse(rawMarkdown: string, isStreaming = false): string {
  if (!rawMarkdown.trim()) return rawMarkdown;

  const hasExistingVisual = /```(?:chatoff-visual|chatoff_visual|visual|diagram)\b/i.test(
    rawMarkdown
  );
  const hasToolLeak =
    TOOL_LEAK_SIGNATURE.test(rawMarkdown) || (isStreaming && looksLikePartialToolLeak(rawMarkdown));
  const hasFakePlaceholder = rawMarkdown.split('\n').some((l) => FAKE_PLACEHOLDER_LINE.test(l));

  if (!hasToolLeak && !hasFakePlaceholder) {
    return rawMarkdown;
  }

  let working = rawMarkdown;
  let recoveredBlock: string | null = null;

  // 1. Replace fenced tool-call JSON blocks
  working = working.replace(/```([^\n`]*)\n([\s\S]*?)(?:\n```|$)/g, (full, lang: string, body: string) => {
    if (isVisualFenceLanguage(lang)) return full;
    if (TOOL_LEAK_SIGNATURE.test(body) || looksLikeUnlabeledVisualJson(body)) {
      const recovered = tryBuildVisualBlockFromText(body, rawMarkdown);
      if (recovered) {
        recoveredBlock = recovered;
        return recovered;
      }
      if (isStreaming && !full.endsWith('```')) {
        return '```chatoff-visual\n{"title":"Graph"';
      }
      return '';
    }
    return full;
  });

  // 2. Replace unfenced top-level tool-call JSON objects
  let rebuilt = '';
  let i = 0;
  while (i < working.length) {
    if (working.startsWith('```', i)) {
      const close = working.indexOf('```', i + 3);
      if (close !== -1) {
        rebuilt += working.slice(i, close + 3);
        i = close + 3;
        continue;
      }
    }
    if (working[i] === '{') {
      const endIdx = findBalancedJsonEnd(working, i);
      if (endIdx !== -1) {
        const candidate = working.slice(i, endIdx + 1);
        if (TOOL_LEAK_SIGNATURE.test(candidate) || looksLikeUnlabeledVisualJson(candidate)) {
          const recovered = tryBuildVisualBlockFromText(candidate, rawMarkdown);
          if (recovered) {
            if (!recoveredBlock) recoveredBlock = recovered;
            if (rebuilt && !rebuilt.endsWith('\n\n')) rebuilt += '\n\n';
            rebuilt += `${recovered}\n\n`;
          }
          i = endIdx + 1;
          continue;
        }
      } else if (isStreaming && looksLikePartialToolLeak(working.slice(i))) {
        if (rebuilt && !rebuilt.endsWith('\n\n')) rebuilt += '\n\n';
        rebuilt += '```chatoff-visual\n{"title":"Graph"';
        break;
      }
    }
    rebuilt += working[i];
    i++;
  }
  working = rebuilt;

  // 3. Remove standalone function-call style tool leaks
  working = working.replace(/^\s*(?:dalle\.text2im|tool_code|image_gen)\s*[:(][^\n]*\)?\s*$/gim, '');

  // 4. Handle fake placeholders ("The graph is generated above.")
  const nowHasVisual =
    hasExistingVisual ||
    recoveredBlock !== null ||
    /```(?:chatoff-visual|chatoff_visual|visual|diagram)\b/i.test(working);

  if (working.split('\n').some((l) => FAKE_PLACEHOLDER_LINE.test(l))) {
    let visualInjected = nowHasVisual;
    const outLines: string[] = [];
    for (const line of working.split('\n')) {
      if (FAKE_PLACEHOLDER_LINE.test(line)) {
        if (!visualInjected) {
          const recovered = tryBuildVisualBlockFromText(rawMarkdown, rawMarkdown);
          if (recovered) {
            outLines.push(recovered);
            visualInjected = true;
          } else if (!isStreaming) {
            outLines.push(`> **Note:** ${CHATOFF_ERROR_MESSAGES.visual_generation_failed}`);
          }
        }
      } else {
        outLines.push(line);
      }
    }
    working = outLines.join('\n');
  }

  return working.replace(/\n{3,}/g, '\n\n').trim();
}
