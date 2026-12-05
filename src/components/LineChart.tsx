import { useState } from 'react';
import { formatDateShort } from '../lib/dates';

export interface ChartPoint {
  date: string;
  value: number;
}

/** Small responsive SVG line chart; tap a point to see its value. */
export function LineChart({ points, format }: { points: ChartPoint[]; format: (v: number) => string }) {
  const [sel, setSel] = useState<number | null>(null);
  if (points.length === 0) return <div className="chart-empty muted">No data yet.</div>;

  const W = 340;
  const H = 170;
  const pad = { l: 8, r: 8, t: 16, b: 22 };
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const x = (i: number) => (points.length === 1 ? W / 2 : pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1).toFixed(1)},${H - pad.b} L${x(0).toFixed(1)},${H - pad.b} Z`;
  const shown = sel ?? points.length - 1;
  const best = Math.max(...vals);

  return (
    <div className="chart">
      <div className="chart-readout">
        <strong>{format(points[shown].value)}</strong>
        <span className="muted"> · {formatDateShort(points[shown].date)}</span>
        {points[shown].value === best && points.length > 1 && <span className="pr-chip">Best</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Progress chart">
        <line className="chart-axis" x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} />
        <path className="chart-area" d={area} />
        <path className="chart-line" d={path} />
        {points.map((p, i) => (
          <g key={i} onClick={() => setSel(i)}>
            <circle cx={x(i)} cy={y(p.value)} r={14} fill="transparent" />
            <circle className={'chart-dot' + (i === shown ? ' on' : '')} cx={x(i)} cy={y(p.value)} r={i === shown ? 5 : 3} />
          </g>
        ))}
        <text className="chart-label" x={pad.l} y={H - 6} textAnchor="start">
          {formatDateShort(points[0].date)}
        </text>
        {points.length > 1 && (
          <text className="chart-label" x={W - pad.r} y={H - 6} textAnchor="end">
            {formatDateShort(points[points.length - 1].date)}
          </text>
        )}
      </svg>
    </div>
  );
}
