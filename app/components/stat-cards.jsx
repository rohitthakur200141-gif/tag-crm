'use client';
import { useState } from 'react';
import Icon from './icons';
import { Spark } from './charts';

// The number tiles and chart cards of Analytics (app/(app)/analytics) and the admin panel (app/admin).

// Change against the period before. A % means nothing from zero or from a loss, so then it's left out.
export function Change({ now, then, points = false }) {
  if (now === null || then === null || (!points && !(then > 0))) return <span className="growth">No earlier figure</span>;
  const v = points ? now - then : Math.round(((now - then) / then) * 100);
  return <span className={'growth ' + (v === 0 ? '' : v > 0 ? 'up' : 'down')}>{v === 0 ? '±' : v > 0 ? '▲' : '▼'} {Math.abs(v)}{points ? ' points' : '%'}<span className="vs"> vs before</span></span>;
}

export function Kpi({ icon, tone, value, label, children, spark, bad }) {
  return (
    <div className="card kpi">
      <div className="kpi-top"><span className={'ico ico-' + tone}><Icon name={icon} /></span><small>{label}</small></div>
      <b className={bad ? 'loss' : ''}>{value}</b>
      {children}
      {spark && <Spark values={spark} />}
    </div>
  );
}

// A chart card with its table view. table: { head: [...], rows: [[...]] }. empty: what to say when there's nothing to draw.
export function Panel({ icon, title, hint, table, empty, wide, children, tools }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={'card an-panel' + (wide ? ' wide' : '')}>
      <div className="card-head"><div className="head-ico"><Icon name={icon} /></div><div className="grow"><h2>{title}</h2>{hint && <span className="hint">{hint}</span>}</div>
        {!empty && <button className="btn btn-sm btn-ghost" aria-pressed={asTable} onClick={() => setAsTable(x => !x)}><Icon name={asTable ? 'chart' : 'table'} />{asTable ? 'Chart' : 'Table'}</button>}</div>
      <div className="card-pad">
        {empty ? <p className="hint an-none">{empty}</p> : asTable ? (
          <div className="table-wrap"><table className="grid"><thead><tr>{table.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table></div>
        ) : <>{tools}{children}</>}
      </div>
    </section>
  );
}

export function Pick({ value, onChange, options, label }) {
  return <div className="segmented small an-pick" role="group" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{text}</button>)}</div>;
}
