'use client';
import { useEffect, useId, useRef, useState } from 'react';

// Small hand-drawn SVG charts (no chart library), sized to their card.
// Colours were checked for colour-blind readers; every chart also has a table view on the page.
// Sapphire, orange, lagoon, violet, coral: in this order they were checked for colour-blind readers, and against the
// soft white page (app/soft.css).
export const SERIES = { blue: '#205fca', orange: '#c65c17', teal: '#0a8791', violet: '#7546c4', red: '#c2374c' };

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

// Light on a coloured bar, so it looks like a glass tube. The colour itself stays the checked one.
const Gloss = ({ id }) => (
  <defs><linearGradient id={id}><stop offset="0" stopColor="#fff" stopOpacity=".12" /><stop offset=".22" stopColor="#fff" stopOpacity=".5" /><stop offset=".48" stopColor="#fff" stopOpacity=".06" /><stop offset="1" stopColor="#000a3c" stopOpacity=".2" /></linearGradient></defs>
);

const monthShort = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'short' });
const monthLong = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

// data: [{ month: 'YYYY-MM', …values }]. series: [{ key, label, color, negColor? }].
// format(value, short) turns a value into text. signed: values can be below zero (profit and loss).
// keyOf / labelOf / titleOf: how to read each item's x value (months by default; pass others for days or hours).
// onPick(item): called when a bar is clicked. least: the axis goes at least this high (4 for counts, so it never shows halves).
export function BarChart({ data, series, format, signed = false, height = 230, label, selected, onPick, least = 0, keyOf = d => d.month, labelOf = d => monthShort(d.month), titleOf = d => monthLong(d.month) }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const gloss = useId();
  const pad = { l: 58, r: 8, t: 10, b: 26 };
  const values = data.flatMap(d => series.map(s => d[s.key] || 0));
  const ticks = ticksFor(signed ? Math.min(0, ...values) : 0, Math.max(least, ...values));
  const lo = ticks[0], hi = ticks.at(-1);
  const plotW = width - pad.l - pad.r, plotH = height - pad.t - pad.b;
  const y = v => pad.t + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const band = plotW / data.length;
  const k = series.length;
  const barW = Math.max(3, Math.min(26, (band * 0.68 - 2 * (k - 1)) / k));
  const groupW = barW * k + 2 * (k - 1);
  // Labels under the bars never run into each other: longer ones (“26 Dec”) skip more bars on a narrow screen.
  const every = Math.max(band < 30 ? 3 : band < 42 ? 2 : 1, Math.ceil((Math.max(...data.map(d => String(labelOf(d)).length), 0) * 6.2 + 6) / band));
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
          <Gloss id={gloss} />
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
                  const shape = barPath(x0 + (band - groupW) / 2 + j * (barW + 2), barW, y(0), y(v));
                  return shape && <g key={s.key}><path d={shape} fill={color} /><path d={shape} fill={`url(#${gloss})`} /></g>;
                })}
                {i % every === (data.length - 1) % every && (
                  <text x={x0 + band / 2} y={height - 8} textAnchor="middle" className={'chart-axis' + (selected === keyOf(d) ? ' on' : '')}>{labelOf(d)}</text>
                )}
                <rect x={x0} y={0} width={band} height={height} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => { setHover(i); onPick?.(d); }} style={onPick && { cursor: 'pointer' }} />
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

// Lines over time. data: one item per point; series: [{ key, label, color }]. Move along it (or use the arrow keys) to
// read every series at that point.
export function LineChart({ data, series, format, height = 250, label, labelOf, titleOf }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { l: 44, r: 14, t: 12, b: 26 };
  const ticks = ticksFor(0, Math.max(4, ...data.flatMap(d => series.map(s => d[s.key] || 0))));
  const hi = ticks.at(-1), plotW = width - pad.l - pad.r, plotH = height - pad.t - pad.b;
  const x = i => pad.l + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
  const y = v => pad.t + plotH - (v / hi) * plotH;
  const path = s => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[s.key] || 0).toFixed(1)}`).join('');
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(plotW / 64))));
  const at = e => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left - pad.l) / plotW) * (data.length - 1))))); };
  const key = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setHover(h => Math.max(0, Math.min(data.length - 1, (h ?? data.length) + (e.key === 'ArrowLeft' ? -1 : 1))));
  };
  const tip = hover === null ? null : data[hover];
  const fill = series[0];
  return (
    <div className="chart" ref={ref}>
      <div className="chart-legend">{series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <div className="chart-plot">
        <svg width={width} height={height} role="img" aria-label={label} tabIndex={0} onKeyDown={key} onBlur={() => setHover(null)} onPointerMove={at} onPointerDown={at} onPointerLeave={() => setHover(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-zero' : 'chart-gridline'} />
              <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-axis">{format(t)}</text>
            </g>
          ))}
          {data.length > 1 && <path d={`${path(fill)}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={fill.color} opacity=".08" />}
          {data.map((d, i) => (i % every === (data.length - 1) % every ? <text key={i} x={x(i)} y={height - 8} textAnchor={i === data.length - 1 && data.length > 1 ? 'end' : 'middle'} className="chart-axis">{labelOf(d)}</text> : null))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + plotH} className="chart-cross" />}
          {series.map(s => <path key={s.key} d={path(s)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
          {series.map(s => (hover !== null ? [hover] : data.length === 1 ? [0] : []).map(i => <circle key={s.key + i} cx={x(i)} cy={y(data[i][s.key] || 0)} r="4.5" fill={s.color} stroke="var(--soft)" strokeWidth="2" />))}
        </svg>
        {tip && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), 90), width - 90) }}>
            <strong>{titleOf(tip)}</strong>
            {series.map(s => <span key={s.key}><i style={{ background: s.color }} />{s.label}<b>{format(tip[s.key] || 0)}</b></span>)}
          </div>
        )}
      </div>
    </div>
  );
}

// A tiny line for a number tile: shape only, the tile carries the number.
export function Spark({ values, color = SERIES.blue }) {
  if (values.length < 2) return null;
  const hi = Math.max(1, ...values), pts = values.map((v, i) => `${((i / (values.length - 1)) * 96 + 2).toFixed(1)},${(26 - (v / hi) * 22).toFixed(1)}`);
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`2,27 ${pts.join(' ')} 98,27`} fill={color} opacity=".1" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Shares of a whole: at most five slices, the biggest first, the rest folded into "Other". rows: [{ label, value }].
const SLICES = [SERIES.blue, SERIES.orange, SERIES.teal, SERIES.violet];
export function Donut({ rows, format, centre, label }) {
  const [hover, setHover] = useState(null);
  const sorted = rows.filter(r => r.value > 0).sort((a, b) => b.value - a.value);
  const rest = sorted.slice(4).reduce((a, r) => a + r.value, 0);
  // A name keeps its colour when the dates or the person change, even if its rank does.
  const kept = useRef(new Map());
  const shownRows = sorted.slice(0, 4), names = new Set(shownRows.map(r => r.label));
  for (const r of shownRows) {
    if (kept.current.has(r.label)) continue;
    const inUse = new Set([...kept.current].filter(([n]) => names.has(n)).map(([, c]) => c));
    kept.current.set(r.label, SLICES.find(c => !inUse.has(c)));
  }
  const parts = [...shownRows.map(r => ({ ...r, color: kept.current.get(r.label) })), ...(rest ? [{ label: 'Other', value: rest, color: '#8b857d' }] : [])];
  const total = parts.reduce((a, p) => a + p.value, 0);
  const R = 62, C = 2 * Math.PI * R;
  let start = 0;
  const shown = hover === null ? null : parts[hover];
  return (
    <div className="donut">
      <svg viewBox="0 0 160 160" role="img" aria-label={label}>
        {parts.map((p, i) => {
          const len = (p.value / total) * C, from = start;
          start += len;
          return <circle key={p.label} cx="80" cy="80" r={R} fill="none" stroke={p.color} strokeWidth={hover === i ? 26 : 22} strokeDasharray={`${Math.max(1, len - (parts.length > 1 ? 2 : 0))} ${C}`} strokeDashoffset={-from}
            transform="rotate(-90 80 80)" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} />;
        })}
        <g fill="none" pointerEvents="none"><circle cx="80" cy="80" r={R + 5} stroke="#fff" strokeOpacity=".34" strokeWidth="5" /><circle cx="80" cy="80" r={R - 8} stroke="#000a3c" strokeOpacity=".16" strokeWidth="6" /></g>
        <text x="80" y="78" textAnchor="middle" className="donut-n">{shown ? Math.round((shown.value / total) * 100) + '%' : format(total)}</text>
        <text x="80" y="96" textAnchor="middle" className="donut-l">{shown ? (shown.label.length > 15 ? shown.label.slice(0, 14) + '…' : shown.label) : centre}</text>
      </svg>
      <ul>{parts.map((p, i) => (
        <li key={p.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}><i style={{ background: p.color }} /><span>{p.label}</span><b>{format(p.value)}</b><small>{Math.round((p.value / total) * 100)}%</small></li>
      ))}</ul>
    </div>
  );
}

// Weekday by hour. value(cell) is 0–1 for the shade; text(cell) is written in the tooltip. One hue, light to dark.
const HEAT = ['#d3dbea', '#b7c9ec', '#8fb0ec', '#628fe6', '#3a6fdb', '#1f55c0', '#153c8c'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourShort = h => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;
export function Heatmap({ cells, value, text, label, low, high, none = 'no calls' }) {
  const [hover, setHover] = useState(null);
  const hours = cells.map(c => c.hour), first = Math.min(9, ...hours), last = Math.max(18, ...hours);
  const cols = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const at = (d, h) => cells.find(c => c.day === d && c.hour === h);
  return (
    <div className="heat" role="img" aria-label={label}>
      <div className="heat-scroll">
        <div className="heat-grid" style={{ gridTemplateColumns: `38px repeat(${cols.length}, minmax(22px, 1fr))` }} onPointerLeave={() => setHover(null)}>
          <span />{cols.map(h => <span key={h} className="heat-h">{hourShort(h)}</span>)}
          {WEEKDAYS.map((name, i) => [
            <span key={name} className="heat-d">{name}</span>,
            ...cols.map(h => {
              const c = at(i + 1, h), v = c ? value(c) : null;
              return <i key={name + h} className={(hover?.key === name + h ? 'on ' : '') + (v === null ? 'none' : '')} style={v === null ? undefined : { background: HEAT[Math.min(6, Math.floor(v * 6.999))] }}
                onPointerEnter={() => setHover({ key: name + h, name, h, c })} onPointerDown={() => setHover({ key: name + h, name, h, c })} />;
            }),
          ])}
        </div>
      </div>
      <div className="heat-foot">
        <span className="hint" aria-live="polite">{hover ? <><b>{hover.name}, {hourShort(hover.h)}m–{hourShort((hover.h + 1) % 24)}m</b> · {hover.c ? text(hover.c) : none}</> : 'Point at a square to read it.'}</span>
        <span className="heat-key">{low}{HEAT.map(c => <i key={c} style={{ background: c }} />)}{high}</span>
      </div>
    </div>
  );
}
