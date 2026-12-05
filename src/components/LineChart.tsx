import { formatDateShort } from '../lib/dates';

export interface ChartPoint {
  date: string;
  value: number;
}

/** Hand-made SVG line chart with dashed gridlines; tap a point to select it. */
export function LineChart({
  points,
  selected,
  onSelect,
  axisLabel,
}: {
  points: ChartPoint[];
  selected: number;
  onSelect: (i: number) => void;
  axisLabel: (v: number) => string;
}) {
  if (points.length === 0) return <div className="muted center">No data yet.</div>;
  const W = 320;
  const H = 160;
  const pad = { l: 30, r: 10, t: 12, b: 24 };
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.12;
  max += span * 0.12;
  const x = (i: number) => (points.length === 1 ? (pad.l + W - pad.r) / 2 : pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const base = H - pad.b;
  const area = `M${x(0).toFixed(1)},${base} L${line.replace(/ /g, ' L')} L${x(points.length - 1).toFixed(1)},${base} Z`;
  const grid = [0.1, 0.5, 0.9].map((f) => min + (max - min) * f);
  const mid = Math.floor((points.length - 1) / 2);

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart from ${formatDateShort(points[0].date)} to ${formatDateShort(points[points.length - 1].date)}`}>
        {grid.map((v, i) => (
          <g key={i}>
            <line className="gr" x1={pad.l} x2={W} y1={y(v)} y2={y(v)} />
            <text x={0} y={y(v) + 3}>
              {axisLabel(v)}
            </text>
          </g>
        ))}
        <path className="ar" d={area} />
        <polyline className="ln" points={line} />
        {points.map((p, i) => (
          <g key={i} onClick={() => onSelect(i)} style={{ cursor: 'pointer' }}>
            <circle cx={x(i)} cy={y(p.value)} r={16} fill="transparent" />
            <circle className={'dt' + (i === selected ? ' on' : '')} cx={x(i)} cy={y(p.value)} r={i === selected ? 5 : 4} />
          </g>
        ))}
        <text x={x(0)} y={H - 6} textAnchor="start">
          {formatDateShort(points[0].date)}
        </text>
        {points.length > 2 && (
          <text x={x(mid)} y={H - 6} textAnchor="middle">
            {formatDateShort(points[mid].date)}
          </text>
        )}
        {points.length > 1 && (
          <text x={x(points.length - 1)} y={H - 6} textAnchor="end">
            {formatDateShort(points[points.length - 1].date)}
          </text>
        )}
      </svg>
    </div>
  );
}

/** Tiny trend line for list rows. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <svg className="spark" aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(2 + (i / (values.length - 1)) * 52).toFixed(1)},${(21 - ((v - min) / span) * 18).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 56 24" aria-hidden="true">
      <polyline points={pts} />
    </svg>
  );
}
