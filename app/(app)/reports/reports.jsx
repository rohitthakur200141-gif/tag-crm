'use client';
import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { Avatar, Empty, Modal, api, isAdmin, leadsOthers, useSession, useToast } from '../../components/ui';
import { BarChart, SERIES } from '../../components/charts';
import { money, parseMoney } from '@/lib/deals';
import { EXPENSE_CATEGORIES } from '@/lib/expense-categories';
import { todayISO, dateText } from '../deal-editor';

const monthKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthName = key => new Date(key + '-01T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const shiftMonth = (key, n) => { const d = new Date(key + '-01T00:00'); d.setMonth(d.getMonth() + n); return monthKey(d); };
const rs = (v, short) => (v < 0 ? '−' : '') + money(Math.abs(v), short);
const count = v => Number(v).toLocaleString('en-IN');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const talk = s => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.round(s / 60)} min`);

// The "Sales & profit" tab: one month at a time. `person` and `team` come from the Reports page.
export function SalesTab({ person, setPerson, team }) {
  const user = useSession();
  const toast = useToast();
  const admin = leadsOthers(user);
  const fullAdmin = isAdmin(user);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    setError('');
    const who = admin ? `&person=${person}` : '';
    api(`/api/reports?month=${month}${who}`).then(setData).catch(e => { setError(e.message); setData(d => d ?? false); });
  }, [month, person, admin]);
  useEffect(() => { load(); }, [load]);

  async function removeExpense(e) {
    try { await api(`/api/expenses/${e.id}`, { method: 'DELETE' }); toast('Expense deleted'); load(); }
    catch (err) { toast(err.message, true); }
  }

  async function download() {
    if (!data) return;
    const XLSX = await import('xlsx');
    const who = data.scope.everyone ? user.companyName : data.scope.personName;
    const s = data.summary;
    const book = XLSX.utils.book_new();
    const sheet = rows => XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(book, sheet([
      { Item: 'Report for', Value: who }, { Item: 'Month', Value: monthName(month) },
      { Item: 'Sales (₹)', Value: s.revenue }, { Item: 'Deals won', Value: s.won }, { Item: 'Deals lost', Value: s.lost },
      { Item: 'Deal costs (₹)', Value: s.dealCost }, { Item: 'Expenses (₹)', Value: s.expenses }, { Item: 'Profit / loss (₹)', Value: s.profit },
      { Item: 'New leads', Value: s.newLeads }, { Item: 'Leads converted', Value: s.converted }, { Item: 'Calls', Value: s.calls }, { Item: 'Target (₹)', Value: s.target },
    ]), 'Summary');
    XLSX.utils.book_append_sheet(book, sheet(data.series.map(m => ({
      Month: monthName(m.month), 'Sales (₹)': m.revenue, 'Deals won': m.won, 'Deal costs (₹)': m.dealCost, 'Expenses (₹)': m.expenses,
      'Profit / loss (₹)': m.profit, 'New leads': m.newLeads, 'Leads converted': m.converted }))), 'Last 12 months');
    if (data.people.length) XLSX.utils.book_append_sheet(book, sheet(data.people.map(p => ({
      Name: p.name, 'Sales (₹)': p.revenue, 'Deals won': p.won, 'Deal costs (₹)': p.dealCost, 'Expenses (₹)': p.expenses,
      'Profit / loss (₹)': p.profit, 'Leads converted': p.converted, 'New leads': p.newLeads, Calls: p.calls, 'Target (₹)': p.target }))), 'By person');
    XLSX.utils.book_append_sheet(book, sheet(data.expenses.map(e => ({
      Date: e.spentOn, For: e.userName ?? 'Whole company', Category: e.category, 'Amount (₹)': e.amount, Note: e.note }))), 'Expenses');
    XLSX.writeFile(book, `TAG report ${month}${data.scope.everyone ? '' : ' ' + who}.xlsx`);
  }

  return (
    <>
      <div className="card card-pad report-bar">
        <div className="month-nav">
          <button className="icon-btn" onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label="Previous month">‹</button>
          <strong>{monthName(month)}</strong>
          <button className="icon-btn" onClick={() => setMonth(m => shiftMonth(m, 1))} aria-label="Next month" disabled={month >= monthKey(new Date())}>›</button>
          {month !== monthKey(new Date()) && <button className="link-btn" onClick={() => setMonth(monthKey(new Date()))}>This month</button>}
        </div>
        {user.perms?.export && <button className="btn btn-sm" onClick={download} disabled={!data}><Icon name="download" />Excel</button>}
      </div>

      {error && <div className="notice danger" style={{ marginBottom: 14 }}><Icon name="alert" /><div className="grow">{error}</div></div>}
      {data === null ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Loading report…</div>
        : data && <Body data={data} month={month} admin={admin} canWork={user.access.active} userId={user.id}
          onPerson={setPerson} onMonth={setMonth} onAdd={() => setAdding(true)} onRemove={removeExpense} />}

      {adding && <ExpenseForm admin={fullAdmin} team={team} month={month} defaultFor={fullAdmin && person !== 'all' ? person : fullAdmin ? '' : user.id}
        onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </>
  );
}

export function Growth({ value, invert = false }) {
  if (value === null || value === undefined) return null;
  const up = value >= 0;
  const good = invert ? !up : up;
  return <span className={'growth ' + (value === 0 ? '' : good ? 'up' : 'down')}>{value === 0 ? '±' : up ? '▲' : '▼'} {Math.abs(value)}%<span className="vs"> vs last month</span></span>;
}

export function Tile({ icon, tone, value, label, extra, valueClass = '' }) {
  return (
    <div className="card stat report-stat">
      <span className={'ico ico-' + tone}><Icon name={icon} /></span>
      <span className="grow"><b className={valueClass}>{value}</b><small>{label}</small>{extra}</span>
    </div>
  );
}

function Body({ data, month, admin, canWork, userId, onPerson, onMonth, onAdd, onRemove }) {
  const s = data.summary;
  const [view, setView] = useState('chart');
  const costs = s.dealCost + s.expenses;
  const loss = s.profit < 0;
  const series = data.series.map(m => ({ ...m, costs: m.dealCost + m.expenses }));
  const empty = data.series.every(m => !m.revenue && !m.expenses && !m.newLeads && !m.converted && !m.dealCost);

  return (
    <div className="stack report">
      <div className="stats report-stats">
        <Tile icon="target" tone="brand" value={money(s.revenue, true)} label={`Sales · ${plural(s.won, 'deal')} won`} extra={<Growth value={s.growth.revenue} />} />
        <Tile icon={loss ? 'alert' : 'check'} tone={loss ? 'rose' : 'green'} valueClass={loss ? 'loss-text' : 'won-text'}
          value={rs(s.profit, true)} label={loss ? 'Loss this month' : 'Profit this month'} extra={<Growth value={s.growth.profit} />} />
        <Tile icon="users" tone="violet" value={count(s.converted)} label={`Leads converted${s.conversionRate !== null ? ` · ${s.conversionRate}% of closed leads` : ''}`} extra={<Growth value={s.growth.converted} />} />
        <Tile icon="flame" tone="amber" value={s.winRate === null ? '–' : s.winRate + '%'} label={s.won + s.lost ? `Win rate · ${s.won} won, ${s.lost} lost` : 'Win rate: no deals closed'}
          extra={s.won ? <span className="growth">Average deal {money(s.averageDeal, true)}</span> : null} />
        <Tile icon="card" tone="rose" value={money(costs, true)} label={`Costs · deals ${money(s.dealCost, true)} + spent ${money(s.expenses, true)}`} />
        <Tile icon="star" tone="brand" value={s.target ? Math.round((s.revenue / s.target) * 100) + '%' : '–'} label={s.target ? `of ${money(s.target, true)} target` : admin ? 'No target set (Deals → Forecast)' : 'No target set yet'} />
        <Tile icon="phone" tone="blue" value={count(s.calls)} label={`Calls · ${s.connected} connected${s.talkSeconds ? ` · ${talk(s.talkSeconds)}` : ''}`} />
        <Tile icon="card" tone="green" value={money(s.collected ?? 0, true)} label="Money collected this month" />
      </div>

      {empty && (
        <div className="notice info"><Icon name="info" /><div className="grow">
          Nothing to show yet for this period. Numbers appear as deals are <b>won</b> on the Deals page, leads move to a won stage, and expenses are added below.
          Add a <b>cost</b> to each deal to see true profit.
        </div></div>
      )}

      <div className="card">
        <div className="card-head">
          <div className="head-ico"><Icon name="chart" /></div>
          <div className="grow"><h2>Growth: sales and costs</h2><span className="hint">Last 12 months. Costs = deal costs + expenses. Tap a bar for details.</span></div>
          <div className="segmented small" role="tablist" aria-label="Chart or table">
            {[['chart', 'Chart'], ['table', 'Table']].map(([id, l]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>{l}</button>)}
          </div>
        </div>
        {view === 'chart' ? (
          <div className="card-pad chart-grid">
            <BarChart label="Sales and costs by month" data={series} selected={month} format={(v, short) => money(v, short)}
              series={[{ key: 'revenue', label: 'Sales', color: SERIES.blue }, { key: 'costs', label: 'Costs', color: SERIES.orange }]} />
            <div>
              <h3 className="chart-title">Profit or loss</h3>
              <BarChart label="Profit or loss by month" data={series} selected={month} signed height={180} format={(v, short) => rs(v, short)}
                series={[{ key: 'profit', label: 'Profit', color: SERIES.blue, negColor: SERIES.red, signedLabel: v => (v < 0 ? 'Loss' : 'Profit') }]} />
            </div>
            <div>
              <h3 className="chart-title">Leads: new and converted</h3>
              <BarChart label="New and converted leads by month" data={series} selected={month} height={180} format={v => count(v)}
                series={[{ key: 'newLeads', label: 'New leads', color: SERIES.blue }, { key: 'converted', label: 'Converted', color: SERIES.orange }]} />
            </div>
          </div>
        ) : (
          <div className="table-wrap flat">
            <table className="grid report-table">
              <thead><tr><th>Month</th><th className="num">Sales</th><th className="num">Won</th><th className="num">Costs</th><th className="num">Profit / loss</th><th className="num">New leads</th><th className="num">Converted</th></tr></thead>
              <tbody>
                {[...series].reverse().map(m => (
                  <tr key={m.month} className={m.month === month ? 'on' : ''} onClick={() => onMonth(m.month)}>
                    <td>{monthName(m.month)}</td><td className="num">{money(m.revenue)}</td><td className="num">{m.won}</td><td className="num">{money(m.costs)}</td>
                    <td className={'num ' + (m.profit < 0 ? 'loss-text' : m.profit > 0 ? 'won-text' : '')}>{rs(m.profit)}</td><td className="num">{m.newLeads}</td><td className="num">{m.converted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data.scope.everyone && data.people.length > 0 && (
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>Each person, {monthName(month)}</h2>
            <span className="hint">Only owners and admins see this table. Tap a name to see that person’s report.</span></div></div>
          <div className="table-wrap flat">
            <table className="grid report-table">
              <thead><tr><th>Person</th><th className="num">Sales</th><th className="num">Won</th><th className="num">Costs</th><th className="num">Profit / loss</th><th className="num">Converted</th><th className="num">Calls</th><th className="num">Target</th></tr></thead>
              <tbody>
                {[...data.people].sort((a, b) => b.revenue - a.revenue || b.converted - a.converted).map(p => (
                  <tr key={p.id} onClick={() => onPerson(p.id)}>
                    <td><span className="person-cell"><Avatar name={p.name} size="xs" /><span>{p.name}{p.id === userId ? ' (you)' : ''}</span></span></td>
                    <td className="num">{money(p.revenue, true)}</td><td className="num">{p.won}</td><td className="num">{money(p.dealCost + p.expenses, true)}</td>
                    <td className={'num ' + (p.profit < 0 ? 'loss-text' : p.profit > 0 ? 'won-text' : '')}>{rs(p.profit, true)}</td>
                    <td className="num">{p.converted}</td><td className="num">{p.calls}</td>
                    <td className="num">{p.target ? `${Math.round((p.revenue / p.target) * 100)}%` : <span className="hint">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="report-two">
        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="check" /></div><div className="grow"><h2>Deals won</h2><span className="hint">Biggest first, {monthName(month)}</span></div></div>
          {data.topDeals.length === 0 ? <Empty icon="target" title="No deals won this month">Mark deals as won on the Deals page and they show up here.</Empty> : (
            <ul className="report-list">
              {data.topDeals.map(d => (
                <li key={d.id}>
                  <span className="grow"><strong>{d.title}</strong><small>{[d.leadName, d.ownerName, dateText(d.closedAt)].filter(Boolean).join(' · ')}</small></span>
                  <span className="amount"><b>{money(d.value, true)}</b>{d.cost > 0 && <small>profit {rs(d.value - d.cost, true)}</small>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="card-head"><div className="head-ico"><Icon name="card" /></div><div className="grow"><h2>Expenses</h2><span className="hint">Money spent in {monthName(month)}</span></div>
            {canWork && <button className="btn btn-sm btn-primary" onClick={onAdd}><Icon name="plus" />Add</button>}</div>
          {data.expenses.length === 0 ? <Empty icon="card" title="No expenses yet">Add salaries, ads, travel and other costs to see real profit and loss.</Empty> : (
            <ul className="report-list">
              {data.expenses.map(e => (
                <li key={e.id}>
                  <span className="grow"><strong>{e.category}</strong><small>{[dateText(e.spentOn), e.userName ?? 'Whole company', e.note].filter(Boolean).join(' · ')}</small></span>
                  <span className="amount"><b>{money(e.amount, true)}</b></span>
                  {canWork && (admin || e.createdBy === userId) && <button className="icon-btn del-btn" onClick={() => onRemove(e)} aria-label={`Delete ${e.category} expense`}><Icon name="trash" /></button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function ExpenseForm({ admin, team, month, defaultFor, onClose, onSaved }) {
  const toast = useToast();
  const thisMonth = monthKey(new Date());
  const [form, setForm] = useState({ category: EXPENSE_CATEGORIES[0], amount: '', spentOn: month === thisMonth ? todayISO() : month + '-01', note: '', userId: defaultFor });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const parsed = parseMoney(form.amount);

  async function save(e) {
    e.preventDefault();
    if (!parsed) { toast('Enter the amount in rupees, like 15000 or 1.5 lakh.', true); return; }
    setBusy(true);
    try {
      await api('/api/expenses', { method: 'POST', body: { category: form.category, amount: parsed, spentOn: form.spentOn, note: form.note, ...(admin ? { userId: form.userId || null } : {}) } });
      toast('Expense added');
      onSaved();
    } catch (err) { toast(err.message, true); setBusy(false); }
  }

  return (
    <Modal title="Add an expense" onClose={busy ? undefined : onClose}>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="field"><label className="label" htmlFor="ex-cat">Spent on</label>
            <select id="ex-cat" className="select" value={form.category} onChange={e => set('category', e.target.value)}>
              {EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select></div>
          <div className="field"><label className="label" htmlFor="ex-amt">Amount (₹)</label>
            <input id="ex-amt" className="input" inputMode="decimal" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="e.g. 15000 or 1.5 lakh" autoFocus required />
            <small className={'hint' + (form.amount && !parsed ? ' bad' : '')}>{form.amount ? (parsed ? money(parsed) : 'Use a number, like 15000') : ' '}</small></div>
          <div className="field"><label className="label" htmlFor="ex-date">Date</label>
            <input id="ex-date" className="input" type="date" value={form.spentOn} max={todayISO()} onChange={e => set('spentOn', e.target.value)} required /></div>
          {admin ? (
            <div className="field"><label className="label" htmlFor="ex-for">For</label>
              <select id="ex-for" className="select" value={form.userId} onChange={e => set('userId', e.target.value)}>
                <option value="">Whole company</option>
                {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select></div>
          ) : <div className="field"><span className="label">For</span><p className="hint" style={{ margin: '8px 0 0' }}>You. Your admins can see it.</p></div>}
          <div className="full field"><label className="label" htmlFor="ex-note">Note <span className="opt">optional</span></label>
            <input id="ex-note" className="input" maxLength={200} value={form.note} onChange={e => set('note', e.target.value)} placeholder="e.g. Facebook ads for Baner project" /></div>
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add expense'}</button>
        </div>
      </form>
    </Modal>
  );
}
