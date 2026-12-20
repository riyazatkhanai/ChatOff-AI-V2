import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, BarChart3, Loader2, Maximize2, X } from 'lucide-react';
import { CHATOFF_BRAND, CHATOFF_ERROR_MESSAGES } from '../services/chatoffBranding';
import {
  evaluateMathExpression,
  type EducationalVisualSpec,
  type VisualPayload,
} from '../services/educationalVisualEngine';

const PALETTE = [
  '#059669', // Emerald (Primary)
  '#2563EB', // Royal Blue
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#DC2626', // Crimson
  '#0891B2', // Cyan
  '#EA580C', // Orange
  '#4F46E5', // Indigo
];

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) < 1e-9) return '0';
  if (Math.abs(value - Math.round(value)) < 1e-6) return String(Math.round(value));
  return Number(value.toFixed(2)).toString();
}

function niceTickStep(range: number, targetTicks = 5): number {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const rough = range / Math.max(2, targetTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  let nice = 1;
  if (norm <= 1) nice = 1;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 5) nice = 5;
  else nice = 10;
  return nice * mag;
}

function generateTicks(min: number, max: number, targetTicks = 5): number[] {
  const step = niceTickStep(max - min, targetTicks);
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 0.001 && ticks.length < 24; v += step) {
    ticks.push(Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(6)));
  }
  return ticks;
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(2, maxChars - 1))}…`;
}

// ---------------------------------------------------------------------------
// Bar Chart & Histogram Renderer
// ---------------------------------------------------------------------------

function BarChartSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'bar_chart' }>;
  title: string;
}) {
  const W = 560;
  const H = 320;
  const padL = 62;
  const padR = 24;
  const padT = 30;
  const padB = 58;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const items = payload.items;
  const rawMax = Math.max(1, ...items.map((it) => Math.max(0, it.value)));
  const rawMin = Math.min(0, ...items.map((it) => it.value));
  const step = niceTickStep(rawMax - rawMin, 5);
  const yMax = Math.max(step, Math.ceil((rawMax * 1.12) / step) * step);
  const yMin = rawMin < 0 ? Math.floor((rawMin * 1.1) / step) * step : 0;
  const ticks = generateTicks(yMin, yMax, 5);

  const yToPx = (v: number) => padT + plotH * (1 - (v - yMin) / Math.max(1e-6, yMax - yMin));
  const zeroY = yToPx(0);

  const count = items.length;
  const slotW = plotW / Math.max(1, count);
  const gap = payload.isHistogram ? Math.min(3, slotW * 0.05) : Math.max(10, slotW * 0.28);
  const barW = Math.max(14, Math.min(72, slotW - gap));

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label={title}
    >
      {/* Horizontal gridlines & Y-axis ticks */}
      {ticks.map((tick) => {
        const y = yToPx(tick);
        const isZero = Math.abs(tick) < 1e-9;
        return (
          <g key={`yt-${tick}`}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke="currentColor"
              strokeOpacity={isZero ? 0.35 : 0.12}
              strokeWidth={isZero ? 1.4 : 1}
              strokeDasharray={isZero ? undefined : '4 4'}
            />
            <text
              x={padL - 10}
              y={y + 4}
              textAnchor="end"
              fontSize="11.5"
              fill="currentColor"
              fillOpacity="0.72"
            >
              {formatNum(tick)}
            </text>
          </g>
        );
      })}

      {/* Axes */}
      <line
        x1={padL}
        y1={padT}
        x2={padL}
        y2={padT + plotH}
        stroke="currentColor"
        strokeOpacity="0.48"
        strokeWidth="1.5"
      />
      <line
        x1={padL}
        y1={zeroY}
        x2={W - padR}
        y2={zeroY}
        stroke="currentColor"
        strokeOpacity="0.48"
        strokeWidth="1.5"
      />

      {/* Bars + Value labels + Category labels */}
      {items.map((item, idx) => {
        const cx = padL + slotW * (idx + 0.5);
        const x = cx - barW / 2;
        const valY = yToPx(item.value);
        const topY = Math.min(valY, zeroY);
        const height = Math.max(2, Math.abs(zeroY - valY));
        const fill = payload.isHistogram ? PALETTE[0] : PALETTE[idx % PALETTE.length];
        const valueLabelY = item.value >= 0 ? Math.max(14, topY - 7) : Math.min(padT + plotH + 13, topY + height + 13);

        return (
          <g key={`bar-${idx}`}>
            <rect
              x={x}
              y={topY}
              width={barW}
              height={height}
              rx={payload.isHistogram ? 2 : 6}
              fill={fill}
              fillOpacity="0.9"
            />
            <text
              x={cx}
              y={valueLabelY}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="currentColor"
            >
              {formatNum(item.value)}
            </text>
            <text
              x={cx}
              y={padT + plotH + 20}
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="currentColor"
              fillOpacity="0.88"
            >
              {truncateLabel(item.label, count > 7 ? 7 : 12)}
            </text>
          </g>
        );
      })}

      {/* Axis titles */}
      {payload.xLabel && (
        <text
          x={padL + plotW / 2}
          y={H - 12}
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="currentColor"
          fillOpacity="0.72"
        >
          {payload.xLabel}
        </text>
      )}
      {payload.yLabel && (
        <text
          x={18}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="currentColor"
          fillOpacity="0.72"
          transform={`rotate(-90 18 ${padT + plotH / 2})`}
        >
          {payload.yLabel}
        </text>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Line Chart Renderer
// ---------------------------------------------------------------------------

function LineChartSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'line_chart' }>;
  title: string;
}) {
  const W = 560;
  const H = 320;
  const padL = 62;
  const padR = 24;
  const padT = 28;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allPts = payload.series.flatMap((s) => s.points);
  const xs = allPts.map((p) => p.x);
  const ys = allPts.map((p) => p.y);

  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs) === xMin ? xMin + 1 : Math.max(...xs);
  const rawYMin = Math.min(0, ...ys);
  const rawYMax = Math.max(...ys);
  const ySpan = Math.max(1, rawYMax - rawYMin);
  const yStep = niceTickStep(ySpan, 5);
  const yMin = Math.floor(rawYMin / yStep) * yStep;
  const yMax = Math.ceil((rawYMax + ySpan * 0.1) / yStep) * yStep;

  const xToPx = (x: number) => padL + ((x - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yToPx = (y: number) => padT + (1 - (y - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;
  const yTicks = generateTicks(yMin, yMax, 5);
  const firstSeriesPts = payload.series[0]?.points ?? [];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      {yTicks.map((t) => {
        const y = yToPx(t);
        return (
          <g key={`ly-${t}`}>
            <line
              x1={padL}
              y1={y}
              x2={W - padR}
              y2={y}
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeDasharray="4 4"
            />
            <text x={padL - 10} y={y + 4} textAnchor="end" fontSize="11.5" fill="currentColor" fillOpacity="0.72">
              {formatNum(t)}
            </text>
          </g>
        );
      })}

      {/* Axes */}
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" />

      {/* X labels */}
      {firstSeriesPts.map((pt, idx) => {
        const x = xToPx(pt.x);
        return (
          <g key={`lx-${idx}`}>
            <line x1={x} y1={padT + plotH} x2={x} y2={padT + plotH + 5} stroke="currentColor" strokeOpacity="0.4" />
            <text x={x} y={padT + plotH + 20} textAnchor="middle" fontSize="11.5" fill="currentColor" fillOpacity="0.8">
              {truncateLabel(pt.label || formatNum(pt.x), 10)}
            </text>
          </g>
        );
      })}

      {/* Series polylines and points */}
      {payload.series.map((s, sIdx) => {
        const color = PALETTE[sIdx % PALETTE.length];
        const ptsAttr = s.points.map((p) => `${xToPx(p.x)},${yToPx(p.y)}`).join(' ');
        return (
          <g key={`ls-${sIdx}`}>
            <polyline fill="none" stroke={color} strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" points={ptsAttr} />
            {s.points.map((p, pIdx) => (
              <g key={`lp-${sIdx}-${pIdx}`}>
                <circle cx={xToPx(p.x)} cy={yToPx(p.y)} r="4.5" fill={color} stroke="var(--color-surface)" strokeWidth="2" />
                <text
                  x={xToPx(p.x)}
                  y={Math.max(14, yToPx(p.y) - 9)}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="currentColor"
                >
                  {formatNum(p.y)}
                </text>
              </g>
            ))}
          </g>
        );
      })}

      {payload.xLabel && (
        <text x={padL + plotW / 2} y={H - 10} textAnchor="middle" fontSize="12" fontWeight="600" fill="currentColor" fillOpacity="0.72">
          {payload.xLabel}
        </text>
      )}
      {payload.yLabel && (
        <text
          x={18}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="12"
          fontWeight="600"
          fill="currentColor"
          fillOpacity="0.72"
          transform={`rotate(-90 18 ${padT + plotH / 2})`}
        >
          {payload.yLabel}
        </text>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Pie Chart Renderer
// ---------------------------------------------------------------------------

function PieChartSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'pie_chart' }>;
  title: string;
}) {
  const W = 520;
  const H = 280;
  const cx = 150;
  const cy = 140;
  const r = 104;
  const total = Math.max(
    1e-6,
    payload.slices.reduce((acc, s) => acc + Math.max(0, s.value), 0)
  );

  let angle = -Math.PI / 2;
  const slices = payload.slices.map((s, idx) => {
    const frac = Math.max(0, s.value) / total;
    const sweep = frac * Math.PI * 2;
    const startAngle = angle;
    const endAngle = angle + sweep;
    angle = endAngle;
    return { ...s, frac, startAngle, endAngle, color: PALETTE[idx % PALETTE.length] };
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      {slices.map((s, idx) => {
        if (s.frac >= 0.9999) {
          return <circle key={idx} cx={cx} cy={cy} r={r} fill={s.color} />;
        }
        const x1 = cx + r * Math.cos(s.startAngle);
        const y1 = cy + r * Math.sin(s.startAngle);
        const x2 = cx + r * Math.cos(s.endAngle);
        const y2 = cy + r * Math.sin(s.endAngle);
        const largeArc = s.endAngle - s.startAngle > Math.PI ? 1 : 0;
        const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
        const midAngle = (s.startAngle + s.endAngle) / 2;
        const lx = cx + r * 0.64 * Math.cos(midAngle);
        const ly = cy + r * 0.64 * Math.sin(midAngle);
        return (
          <g key={idx}>
            <path d={d} fill={s.color} stroke="var(--color-surface)" strokeWidth="2" />
            {s.frac >= 0.08 && (
              <text x={lx} y={ly + 4} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#FFFFFF">
                {Math.round(s.frac * 100)}%
              </text>
            )}
          </g>
        );
      })}

      {/* Legend */}
      {slices.map((s, idx) => {
        const ly = 38 + idx * 28;
        return (
          <g key={`leg-${idx}`}>
            <rect x={286} y={ly - 10} width={14} height={14} rx={4} fill={s.color} />
            <text x={308} y={ly + 1} fontSize="12.5" fontWeight="600" fill="currentColor">
              {truncateLabel(s.label, 18)}
            </text>
            <text x={505} y={ly + 1} textAnchor="end" fontSize="12" fill="currentColor" fillOpacity="0.72">
              {formatNum(s.value)} ({Math.round(s.frac * 100)}%)
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Function / Coordinate Graph Renderer
// ---------------------------------------------------------------------------

function FunctionGraphSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'function_graph' }>;
  title: string;
}) {
  const W = 540;
  const H = 340;
  const padL = 52;
  const padR = 24;
  const padT = 24;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const { xMin, xMax, yMin, yMax } = payload;
  const xToPx = (x: number) => padL + ((x - xMin) / Math.max(1e-6, xMax - xMin)) * plotW;
  const yToPx = (y: number) => padT + (1 - (y - yMin) / Math.max(1e-6, yMax - yMin)) * plotH;

  const xTicks = generateTicks(xMin, xMax, 6);
  const yTicks = generateTicks(yMin, yMax, 6);
  const axisX = Math.min(Math.max(xToPx(0), padL), W - padR);
  const axisY = Math.min(Math.max(yToPx(0), padT), padT + plotH);

  const functionPaths = payload.functions.map((fn, fIdx) => {
    const samples = 180;
    const segments: string[] = [];
    let current: string[] = [];
    let prevY: number | null = null;
    for (let s = 0; s <= samples; s++) {
      const x = xMin + ((xMax - xMin) * s) / samples;
      const y = evaluateMathExpression(fn.expression, x);
      const valid =
        y !== null &&
        Number.isFinite(y) &&
        y >= yMin - (yMax - yMin) * 0.4 &&
        y <= yMax + (yMax - yMin) * 0.4 &&
        (prevY === null || Math.abs(y - prevY) < (yMax - yMin) * 0.65);

      if (valid && y !== null) {
        current.push(`${xToPx(x).toFixed(1)},${yToPx(y).toFixed(1)}`);
        prevY = y;
      } else {
        if (current.length > 1) segments.push(`M ${current.join(' L ')}`);
        current = [];
        prevY = null;
      }
    }
    if (current.length > 1) segments.push(`M ${current.join(' L ')}`);
    return { label: fn.label || `y = ${fn.expression}`, color: PALETTE[fIdx % PALETTE.length], segments };
  });

  const clipId = `clip-fn-${Math.abs(title.length * 31 + Math.round(xMin * 7 + yMax * 13))}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      <defs>
        <clipPath id={clipId}>
          <rect x={padL} y={padT} width={plotW} height={plotH} />
        </clipPath>
      </defs>

      {/* Gridlines */}
      {xTicks.map((t) => (
        <g key={`gx-${t}`}>
          <line x1={xToPx(t)} y1={padT} x2={xToPx(t)} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.11" />
          <text x={xToPx(t)} y={padT + plotH + 17} textAnchor="middle" fontSize="11" fill="currentColor" fillOpacity="0.7">
            {formatNum(t)}
          </text>
        </g>
      ))}
      {yTicks.map((t) => (
        <g key={`gy-${t}`}>
          <line x1={padL} y1={yToPx(t)} x2={W - padR} y2={yToPx(t)} stroke="currentColor" strokeOpacity="0.11" />
          <text x={padL - 8} y={yToPx(t) + 4} textAnchor="end" fontSize="11" fill="currentColor" fillOpacity="0.7">
            {formatNum(t)}
          </text>
        </g>
      ))}

      {/* Border frame */}
      <rect x={padL} y={padT} width={plotW} height={plotH} fill="none" stroke="currentColor" strokeOpacity="0.22" />

      {/* Main X/Y Axes */}
      <line x1={padL} y1={axisY} x2={W - padR} y2={axisY} stroke="currentColor" strokeOpacity="0.58" strokeWidth="1.6" />
      <line x1={axisX} y1={padT} x2={axisX} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.58" strokeWidth="1.6" />
      <text x={W - padR - 6} y={axisY - 6} textAnchor="end" fontSize="11.5" fontWeight="700" fill="currentColor" fillOpacity="0.75">
        {payload.xLabel || 'x'}
      </text>
      <text x={axisX + 8} y={padT + 14} fontSize="11.5" fontWeight="700" fill="currentColor" fillOpacity="0.75">
        {payload.yLabel || 'y'}
      </text>

      {/* Plotted curves */}
      <g clipPath={`url(#${clipId})`}>
        {functionPaths.map((fp, idx) =>
          fp.segments.map((d, sIdx) => (
            <path key={`fn-${idx}-${sIdx}`} d={d} fill="none" stroke={fp.color} strokeWidth="2.6" strokeLinecap="round" />
          ))
        )}
      </g>

      {/* Marked points */}
      {payload.points.map((pt, idx) => {
        const px = xToPx(pt.x);
        const py = yToPx(pt.y);
        if (px < padL - 5 || px > W - padR + 5 || py < padT - 5 || py > padT + plotH + 5) return null;
        return (
          <g key={`pt-${idx}`}>
            <circle cx={px} cy={py} r="4.5" fill={PALETTE[3]} stroke="var(--color-surface)" strokeWidth="2" />
            <text x={px + 8} y={py - 7} fontSize="11" fontWeight="700" fill="currentColor">
              {pt.label || `(${formatNum(pt.x)}, ${formatNum(pt.y)})`}
            </text>
          </g>
        );
      })}

      {/* Legend */}
      {functionPaths.length > 0 && (
        <g>
          {functionPaths.map((fp, idx) => (
            <g key={`fl-${idx}`} transform={`translate(${padL + 10 + idx * 140}, ${H - 12})`}>
              <line x1={0} y1={-4} x2={16} y2={-4} stroke={fp.color} strokeWidth="3" />
              <text x={22} y={0} fontSize="11.5" fontWeight="600" fill="currentColor">
                {truncateLabel(fp.label, 18)}
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Number Line Renderer
// ---------------------------------------------------------------------------

function NumberLineSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'number_line' }>;
  title: string;
}) {
  const W = 540;
  const H = 132;
  const padL = 36;
  const padR = 36;
  const y = 70;
  const span = Math.max(1e-6, payload.max - payload.min);
  const xToPx = (v: number) => padL + ((v - payload.min) / span) * (W - padL - padR);
  const ticks = generateTicks(payload.min, payload.max, 10);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      {/* Main line + arrowheads */}
      <line x1={padL - 12} y1={y} x2={W - padR + 12} y2={y} stroke="currentColor" strokeWidth="2" strokeOpacity="0.65" />
      <polygon points={`${padL - 16},${y} ${padL - 7},${y - 5} ${padL - 7},${y + 5}`} fill="currentColor" fillOpacity="0.65" />
      <polygon points={`${W - padR + 16},${y} ${W - padR + 7},${y - 5} ${W - padR + 7},${y + 5}`} fill="currentColor" fillOpacity="0.65" />

      {/* Intervals */}
      {payload.intervals.map((iv, idx) => (
        <g key={`iv-${idx}`}>
          <line
            x1={xToPx(iv.start)}
            y1={y}
            x2={xToPx(iv.end)}
            y2={y}
            stroke={PALETTE[0]}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx={xToPx(iv.start)} cy={y} r="5.5" fill={iv.startInclusive ? PALETTE[0] : 'var(--color-surface)'} stroke={PALETTE[0]} strokeWidth="2.5" />
          <circle cx={xToPx(iv.end)} cy={y} r="5.5" fill={iv.endInclusive ? PALETTE[0] : 'var(--color-surface)'} stroke={PALETTE[0]} strokeWidth="2.5" />
        </g>
      ))}

      {/* Ticks */}
      {ticks.map((t) => {
        const x = xToPx(t);
        return (
          <g key={`nt-${t}`}>
            <line x1={x} y1={y - 7} x2={x} y2={y + 7} stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.5" />
            <text x={x} y={y + 24} textAnchor="middle" fontSize="11.5" fill="currentColor" fillOpacity="0.82">
              {formatNum(t)}
            </text>
          </g>
        );
      })}

      {/* Markers */}
      {payload.markers.map((m, idx) => {
        const x = xToPx(m.value);
        return (
          <g key={`nm-${idx}`}>
            <circle cx={x} cy={y} r="6" fill={m.filled ? PALETTE[1] : 'var(--color-surface)'} stroke={PALETTE[1]} strokeWidth="2.5" />
            <text x={x} y={y - 16} textAnchor="middle" fontSize="12" fontWeight="700" fill={PALETTE[1]}>
              {m.label || formatNum(m.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Geometry Figure Renderer
// ---------------------------------------------------------------------------

function GeometrySvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'geometry' }>;
  title: string;
}) {
  const W = 500;
  const H = 280;
  const u = payload.unit ? ` ${payload.unit}` : '';
  const shape = payload.shapeType.toLowerCase();

  if (shape.includes('circle')) {
    const cx = 250;
    const cy = 142;
    const r = 88;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
        <circle cx={cx} cy={cy} r={r} fill={PALETTE[0]} fillOpacity="0.12" stroke={PALETTE[0]} strokeWidth="2.5" />
        <line x1={cx} y1={cy} x2={cx + r} y2={cy} stroke={PALETTE[1]} strokeWidth="2.2" />
        <circle cx={cx} cy={cy} r="4" fill={PALETTE[1]} />
        <text x={cx - 10} y={cy + 16} fontSize="12" fontWeight="700" fill="currentColor">O</text>
        <text x={cx + r / 2} y={cy - 8} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={PALETTE[1]}>
          r = {formatNum(payload.radius)}{u}
        </text>
        <line x1={cx - r} y1={cy + 1} x2={cx + r} y2={cy + 1} stroke="currentColor" strokeOpacity="0.25" strokeDasharray="4 4" />
        <text x={cx} y={cy + r + 24} textAnchor="middle" fontSize="12" fill="currentColor" fillOpacity="0.78">
          Diameter = {formatNum(payload.radius * 2)}{u}
        </text>
      </svg>
    );
  }

  if (shape.includes('rect') || shape.includes('square')) {
    const rw = shape.includes('square') ? 156 : 230;
    const rh = shape.includes('square') ? 156 : 134;
    const x = (W - rw) / 2;
    const y = (H - rh) / 2;
    const labels = payload.vertexLabels.length >= 4 ? payload.vertexLabels : ['A', 'B', 'C', 'D'];
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
        <rect x={x} y={y} width={rw} height={rh} fill={PALETTE[0]} fillOpacity="0.12" stroke={PALETTE[0]} strokeWidth="2.5" />
        <text x={x - 12} y={y - 6} fontSize="12.5" fontWeight="700" fill="currentColor">{labels[0]}</text>
        <text x={x + rw + 8} y={y - 6} fontSize="12.5" fontWeight="700" fill="currentColor">{labels[1]}</text>
        <text x={x + rw + 8} y={y + rh + 16} fontSize="12.5" fontWeight="700" fill="currentColor">{labels[2]}</text>
        <text x={x - 12} y={y + rh + 16} fontSize="12.5" fontWeight="700" fill="currentColor">{labels[3]}</text>
        <text x={x + rw / 2} y={y + rh + 24} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={PALETTE[0]}>
          {formatNum(payload.width)}{u}
        </text>
        <text x={x + rw + 28} y={y + rh / 2 + 4} fontSize="12.5" fontWeight="700" fill={PALETTE[1]}>
          {formatNum(shape.includes('square') ? payload.width : payload.height)}{u}
        </text>
      </svg>
    );
  }

  if (shape.includes('angle')) {
    const vx = 160;
    const vy = 215;
    const len = 180;
    const rad = (Math.min(175, Math.max(10, payload.angleDegrees)) * Math.PI) / 180;
    const x2 = vx + len * Math.cos(rad);
    const y2 = vy - len * Math.sin(rad);
    const arcR = 46;
    const ax = vx + arcR * Math.cos(rad);
    const ay = vy - arcR * Math.sin(rad);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
        <line x1={vx} y1={vy} x2={vx + len} y2={vy} stroke={PALETTE[0]} strokeWidth="2.6" strokeLinecap="round" />
        <line x1={vx} y1={vy} x2={x2} y2={y2} stroke={PALETTE[0]} strokeWidth="2.6" strokeLinecap="round" />
        <path d={`M ${vx + arcR} ${vy} A ${arcR} ${arcR} 0 0 0 ${ax} ${ay}`} fill="none" stroke={PALETTE[2]} strokeWidth="2.4" />
        <circle cx={vx} cy={vy} r="4" fill={PALETTE[0]} />
        <text x={vx + arcR + 18} y={vy - 18} fontSize="13.5" fontWeight="700" fill={PALETTE[2]}>
          {formatNum(payload.angleDegrees)}°
        </text>
      </svg>
    );
  }

  // Default: Right / General Triangle (covers Pythagoras too)
  const isRight = shape.includes('right') || shape.includes('pythag');
  const ax = 140;
  const ay = 220;
  const bx = 360;
  const by = 220;
  const cx = isRight ? 140 : 230;
  const cy = 62;
  const v = payload.vertexLabels.length >= 3 ? payload.vertexLabels : ['A', 'B', 'C'];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      <polygon points={`${ax},${ay} ${bx},${by} ${cx},${cy}`} fill={PALETTE[0]} fillOpacity="0.12" stroke={PALETTE[0]} strokeWidth="2.5" strokeLinejoin="round" />
      {isRight && (
        <polyline points={`${ax},${ay - 18} ${ax + 18},${ay - 18} ${ax + 18},${ay}`} fill="none" stroke={PALETTE[2]} strokeWidth="2" />
      )}
      <text x={ax - 16} y={ay + 14} fontSize="13" fontWeight="700" fill="currentColor">{v[0]}</text>
      <text x={bx + 10} y={by + 14} fontSize="13" fontWeight="700" fill="currentColor">{v[1]}</text>
      <text x={cx - 4} y={cy - 12} fontSize="13" fontWeight="700" fill="currentColor">{v[2]}</text>
      <text x={(ax + bx) / 2} y={ay + 24} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={PALETTE[0]}>
        {formatNum(payload.sideB)}{u}
      </text>
      <text x={(ax + cx) / 2 - 26} y={(ay + cy) / 2} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={PALETTE[1]}>
        {formatNum(payload.sideA)}{u}
      </text>
      <text x={(bx + cx) / 2 + 24} y={(by + cy) / 2 - 4} textAnchor="middle" fontSize="12.5" fontWeight="700" fill={PALETTE[2]}>
        {formatNum(payload.sideC)}{u}
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Science Diagram, Flowchart & Process/Cycle Renderers
// ---------------------------------------------------------------------------

function FlowchartSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'flowchart' }>;
  title: string;
}) {
  const nodes = payload.nodes;
  const W = 520;
  const rowH = 74;
  const H = Math.max(160, nodes.length * rowH + 24);
  const boxW = 240;
  const boxH = 42;
  const cx = W / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      <defs>
        <marker id="chatoff-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" fillOpacity="0.65" />
        </marker>
      </defs>
      {nodes.map((node, idx) => {
        const y = 20 + idx * rowH;
        const fill = PALETTE[idx % PALETTE.length];
        const rx = node.shape === 'start_end' ? 21 : 10;
        const nextY = y + rowH;
        return (
          <g key={node.id}>
            {idx < nodes.length - 1 && (
              <line
                x1={cx}
                y1={y + boxH}
                x2={cx}
                y2={nextY - 3}
                stroke="currentColor"
                strokeOpacity="0.5"
                strokeWidth="2"
                markerEnd="url(#chatoff-arrow)"
              />
            )}
            <rect
              x={cx - boxW / 2}
              y={y}
              width={boxW}
              height={boxH}
              rx={rx}
              fill={fill}
              fillOpacity="0.14"
              stroke={fill}
              strokeWidth="2"
            />
            <text x={cx} y={y + boxH / 2 + 4.5} textAnchor="middle" fontSize="13" fontWeight="600" fill="currentColor">
              {truncateLabel(node.label, 30)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function ProcessCycleSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'process_cycle' }>;
  title: string;
}) {
  const steps = payload.steps;
  const W = 540;
  const H = payload.isCycle ? 300 : Math.max(150, steps.length * 64 + 28);

  if (payload.isCycle) {
    const cx = W / 2;
    const cy = H / 2;
    const orbitR = 102;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
        <circle cx={cx} cy={cy} r={orbitR} fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.2" strokeDasharray="6 6" />
        {steps.map((step, idx) => {
          const angle = -Math.PI / 2 + (idx / steps.length) * Math.PI * 2;
          const sx = cx + orbitR * Math.cos(angle);
          const sy = cy + orbitR * Math.sin(angle);
          const color = PALETTE[idx % PALETTE.length];
          return (
            <g key={`cyc-${idx}`}>
              <rect x={sx - 66} y={sy - 20} width={132} height={40} rx={12} fill="var(--color-surface)" stroke={color} strokeWidth="2.2" />
              <text x={sx} y={sy + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="currentColor">
                {truncateLabel(`${idx + 1}. ${step.title}`, 18)}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      {steps.map((step, idx) => {
        const y = 16 + idx * 62;
        const color = PALETTE[idx % PALETTE.length];
        return (
          <g key={`st-${idx}`}>
            <rect x={36} y={y} width={W - 72} height={48} rx={12} fill={color} fillOpacity="0.11" stroke={color} strokeWidth="1.8" />
            <circle cx={62} cy={y + 24} r={13} fill={color} />
            <text x={62} y={y + 28} textAnchor="middle" fontSize="12" fontWeight="700" fill="#FFFFFF">
              {idx + 1}
            </text>
            <text x={88} y={y + (step.detail ? 21 : 28)} fontSize="13" fontWeight="700" fill="currentColor">
              {truncateLabel(step.title, 44)}
            </text>
            {step.detail && (
              <text x={88} y={y + 38} fontSize="11.5" fill="currentColor" fillOpacity="0.72">
                {truncateLabel(step.detail, 56)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function ScienceDiagramSvg({
  payload,
  title,
}: {
  payload: Extract<VisualPayload, { kind: 'science_diagram' }>;
  title: string;
}) {
  const labels =
    payload.labels.length > 0
      ? payload.labels
      : ['Key Structure 1', 'Key Structure 2', 'Key Structure 3', 'Key Structure 4'];
  const W = 540;
  const H = 260;
  const cx = W / 2;
  const cy = H / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label={title}>
      {/* Central schematic illustration */}
      <ellipse cx={cx} cy={cy} rx={96} ry={66} fill={PALETTE[0]} fillOpacity="0.13" stroke={PALETTE[0]} strokeWidth="2.4" />
      <circle cx={cx} cy={cy} r={28} fill={PALETTE[1]} fillOpacity="0.2" stroke={PALETTE[1]} strokeWidth="2" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="currentColor">
        {truncateLabel(payload.diagramType.replace(/_/g, ' '), 16)}
      </text>

      {/* Callout labels around the schematic */}
      {labels.slice(0, 6).map((label, idx) => {
        const leftSide = idx % 2 === 0;
        const row = Math.floor(idx / 2);
        const y = 52 + row * 78;
        const lx = leftSide ? 24 : W - 154;
        const anchorX = leftSide ? lx + 130 : lx;
        const targetX = leftSide ? cx - 72 : cx + 72;
        const color = PALETTE[idx % PALETTE.length];
        return (
          <g key={`sd-${idx}`}>
            <line x1={anchorX} y1={y + 15} x2={targetX} y2={cy + (row - 1) * 26} stroke={color} strokeWidth="1.6" strokeDasharray="3 3" />
            <rect x={lx} y={y} width={130} height={30} rx={8} fill={color} fillOpacity="0.14" stroke={color} strokeWidth="1.5" />
            <text x={lx + 65} y={y + 19} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="currentColor">
              {truncateLabel(label, 18)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function renderVisualSvg(spec: EducationalVisualSpec): ReactNode {
  switch (spec.payload.kind) {
    case 'bar_chart':
      return <BarChartSvg payload={spec.payload} title={spec.title} />;
    case 'line_chart':
      return <LineChartSvg payload={spec.payload} title={spec.title} />;
    case 'pie_chart':
      return <PieChartSvg payload={spec.payload} title={spec.title} />;
    case 'function_graph':
      return <FunctionGraphSvg payload={spec.payload} title={spec.title} />;
    case 'number_line':
      return <NumberLineSvg payload={spec.payload} title={spec.title} />;
    case 'geometry':
      return <GeometrySvg payload={spec.payload} title={spec.title} />;
    case 'flowchart':
      return <FlowchartSvg payload={spec.payload} title={spec.title} />;
    case 'process_cycle':
      return <ProcessCycleSvg payload={spec.payload} title={spec.title} />;
    case 'science_diagram':
      return <ScienceDiagramSvg payload={spec.payload} title={spec.title} />;
  }
}

// ---------------------------------------------------------------------------
// Public Visual Cards (Inline Card, Fullscreen Modal, Streaming & Fallback)
// ---------------------------------------------------------------------------

export function EducationalVisualCard({ spec }: { spec: EducationalVisualSpec }) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  const cardBody = (
    <div
      dir="ltr"
      data-chatoff-visual={spec.visualType}
      className="my-2.5 rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface)] overflow-hidden shadow-xs"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--color-outline-variant)]/70 bg-[var(--color-surface-variant)]/45">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[var(--color-primary-container)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary)]">
              {spec.categoryLabel}
            </div>
            <h4 className="text-sm font-bold text-[var(--color-on-surface)] truncate">
              {spec.title}
            </h4>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsFullscreen(true)}
          aria-label="View visual fullscreen"
          title="Expand visual"
          className="p-2 rounded-lg text-[var(--color-on-surface-variant)] hover:text-[var(--color-on-surface)] hover:bg-[var(--color-surface-variant)] transition-colors shrink-0"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Responsive SVG Canvas */}
      <div className="p-3 sm:p-4 text-[var(--color-on-surface)] bg-[var(--color-surface)] overflow-x-auto">
        <div className="w-full min-w-[260px] max-w-full mx-auto">
          {renderVisualSvg(spec)}
        </div>
      </div>

      {spec.description && (
        <div className="px-4 py-2.5 border-t border-[var(--color-outline-variant)]/60 text-xs text-[var(--color-on-surface-variant)] leading-relaxed">
          {spec.description}
        </div>
      )}
    </div>
  );

  return (
    <>
      {cardBody}
      {isFullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setIsFullscreen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={spec.title}
          >
            <div
              className="w-full max-w-3xl max-h-[90vh] rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface)] text-[var(--color-on-surface)] shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--color-outline-variant)]">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary)]">
                    {spec.categoryLabel}
                  </div>
                  <h3 className="text-base font-bold truncate">{spec.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  aria-label="Close fullscreen visual"
                  className="p-2 rounded-xl text-[var(--color-on-surface-variant)] hover:bg-[var(--color-surface-variant)] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-auto flex-1">
                {renderVisualSvg(spec)}
                {spec.description && (
                  <p className="mt-4 text-sm text-[var(--color-on-surface-variant)] leading-relaxed">
                    {spec.description}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

export function StreamingVisualPlaceholder({ titleHint }: { titleHint: string }) {
  return (
    <div
      dir="ltr"
      data-chatoff-visual-streaming="true"
      className="my-2.5 rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface-variant)]/45 px-4 py-3.5 flex items-center gap-3"
    >
      <Loader2 className="w-4 h-4 text-[var(--color-primary)] animate-spin shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[var(--color-on-surface)]">
          {CHATOFF_BRAND.loadingVisual}
        </div>
        {titleHint && (
          <div className="text-xs text-[var(--color-on-surface-variant)] truncate">{titleHint}</div>
        )}
      </div>
    </div>
  );
}

export function InvalidVisualFallback({ titleHint }: { titleHint: string }) {
  return (
    <div
      dir="ltr"
      data-chatoff-visual-fallback="true"
      className="my-2.5 rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface-variant)]/40 px-4 py-3 flex items-start gap-3"
    >
      <AlertCircle className="w-4 h-4 text-[var(--color-error)] mt-0.5 shrink-0" />
      <div className="min-w-0">
        {titleHint && (
          <div className="text-xs font-semibold text-[var(--color-on-surface)] mb-0.5">
            {titleHint}
          </div>
        )}
        <div className="text-sm text-[var(--color-on-surface-variant)]">
          {CHATOFF_ERROR_MESSAGES.visual_generation_failed}
        </div>
      </div>
    </div>
  );
}
