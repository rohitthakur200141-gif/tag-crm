'use client';
import { useEffect, useRef, useState } from 'react';

// Small hand-drawn SVG charts (no chart library), sized to their card.
// Colours were checked for colour-blind readers; every chart also has a table view on the page.
export const SERIES = { blue: '#7a1630', orange: '#c9a04e', red: '#3b3340' }; // burgundy, gold, charcoal (Burgundy · Gold · Pearl theme)

function useWidth(fallback = 600) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// Round numbers for the y axis: 0, 25k, 50k…
function ticksFor(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step || step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

// A bar with a 4px rounded end at the data value, square at the baseline.
function barPath(x, w, yBase, yVal) {
  const up = yVal <= yBase;
  const h = Math.abs(yBase - yVal);
  if (h < 0.5) return '';
  const r = Math.min(4, w / 2, h);
  if (up) return `M${x},${yBase}V${yVal + r}Q${x},${yVal} ${x + r},${yVal}H${x + w - r}Q${x + w},${yVal} ${x + w},${yVal + r}V${yBase}Z`;
  return `M${x},${yBase}V${yVal - r}Q${x},${yVal} ${x + r},${yVal}H${x + w - r}Q${x + w},${yVal} ${x + w},${yVal - r}V${yBase}Z`;
}

const monthShort = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'short' });
const monthLong = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

// data: [{ month: 'YYYY-MM', …values }]. series: [{ key, label, color, negColor? }].
// format(value, short) turns a value into text. signed: values can be below zero (profit and loss).
// keyOf / labelOf / titleOf: how to read each item's x value (months by default; pass others for days or hours).
export function BarChart({ data, series, format, signed = false, height = 230, label, selected, keyOf = d => d.month, labelOf = d => monthShort(d.month), titleOf = d => monthLong(d.month) }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { l: 58, r: 8, t: 10, b: 26 };
  const values = data.flatMap(d => series.map(s => d[s.key] || 0));
  const ticks = ticksFor(signed ? Math.min(0, ...values) : 0, Math.max(0, ...values));
  const lo = ticks[0], hi = ticks.at(-1);
  const plotW = width - pad.l - pad.r, plotH = height - pad.t - pad.b;
  const y = v => pad.t + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const band = plotW / data.length;
  const k = series.length;
  const barW = Math.max(3, Math.min(26, (band * 0.68 - 2 * (k - 1)) / k));
  const groupW = barW * k + 2 * (k - 1);
  const every = band < 30 ? 3 : band < 42 ? 2 : 1;
  const tip = hover === null ? null : data[hover];

  return (
    <div className="chart" ref={ref}>
      {k > 1 && (
        <div className="chart-legend">
          {series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}
        </div>
      )}
      <div className="chart-plot" onMouseLeave={() => setHover(null)}>
        <svg width={width} height={height} role="img" aria-label={label}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-zero' : 'chart-gridline'} />
              <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-axis">{format(t, true)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x0 = pad.l + band * i;
            return (
              <g key={keyOf(d)}>
                {(hover === i || selected === keyOf(d)) && <rect x={x0 + 1} y={pad.t} width={band - 2} height={plotH} rx="6" className={hover === i ? 'chart-hover' : 'chart-selected'} />}
                {series.map((s, j) => {
                  const v = d[s.key] || 0;
                  const color = v < 0 && s.negColor ? s.negColor : s.color;
                  return <path key={s.key} d={barPath(x0 + (band - groupW) / 2 + j * (barW + 2), barW, y(0), y(v))} fill={color} />;
                })}
                {i % every === (data.length - 1) % every && (
                  <text x={x0 + band / 2} y={height - 8} textAnchor="middle" className={'chart-axis' + (selected === keyOf(d) ? ' on' : '')}>{labelOf(d)}</text>
                )}
                <rect x={x0} y={0} width={band} height={height} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
        {tip && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(pad.l + band * hover + band / 2, 90), width - 90) }}>
            <strong>{titleOf(tip)}</strong>
            {series.map(s => {
              const v = tip[s.key] || 0;
              return <span key={s.key}><i style={{ background: v < 0 && s.negColor ? s.negColor : s.color }} />{s.signedLabel ? s.signedLabel(v) : s.label}<b>{format(signed ? Math.abs(v) : v)}</b></span>;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
