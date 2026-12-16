'use client';
import { useState } from 'react';
import Icon from '../components/icons';
import { api, useSession, useToast } from '../components/ui';
import { setupOf } from '@/lib/industries';

const show = (field, value) => {
  if (!value) return '';
  if (field?.type === 'date') { const d = new Date(value); return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
  return value;
};

function FieldInput({ field, value, onChange, id }) {
  if (field?.type === 'select') {
    return (
      <select id={id} className="select" value={value} onChange={e => onChange(e.target.value)}>
        <option value="">—</option>
        {field.options.map(o => <option key={o} value={o}>{o}</option>)}
        {value && !field.options.includes(value) && <option value={value}>{value}</option>}
      </select>
    );
  }
  const type = field?.type === 'number' ? 'text' : field?.type === 'date' ? 'date' : 'text';
  return <input id={id} className="input" type={type} inputMode={field?.type === 'number' ? 'decimal' : undefined} value={value} maxLength={500} onChange={e => onChange(e.target.value)} />;
}

// The lead's details: the company's own fields first, then any other columns it came with.
export default function LeadFields({ lead, canEdit, onChange }) {
  const user = useSession();
  const toast = useToast();
  const { fields } = setupOf(user);
  const details = lead.details ?? {};
  const extra = Object.keys(details).filter(k => !fields.some(f => f.label === k));
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!fields.length && !extra.length) return null;

  function edit() { setDraft(Object.fromEntries([...fields.map(f => [f.label, details[f.label] ?? '']), ...extra.map(k => [k, details[k]])])); }
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const { lead: updated } = await api(`/api/leads/${lead.id}`, { method: 'PATCH', body: { details: draft } });
      onChange(updated); setDraft(null); toast('Details saved');
    } catch (err) { toast(err.message, true); }
    setBusy(false);
  }

  return (
    <div className="section">
      <div className="section-title"><Icon name="table" size={14} />Lead details
        {canEdit && !draft && <button className="link-btn title-action" onClick={edit}><Icon name="edit" size={12} />Edit</button>}
      </div>
      {draft ? (
        <form method="post" className="field-form" onSubmit={save}>
          <div className="field-grid">
            {Object.keys(draft).map((k, i) => (
              <div className="field" key={k}>
                <label className="label" htmlFor={'lf-' + i}>{k}</label>
                <FieldInput id={'lf-' + i} field={fields.find(f => f.label === k)} value={draft[k]} onChange={v => setDraft(d => ({ ...d, [k]: v }))} />
              </div>
            ))}
          </div>
          <div className="row-gap" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn btn-sm btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
          </div>
        </form>
      ) : (
        <div className="kv">
          {fields.map(f => <div key={f.label}><small>{f.label}</small><span className={details[f.label] ? '' : 'hint'}>{show(f, details[f.label]) || '—'}</span></div>)}
          {extra.map(k => <div key={k}><small>{k}</small><span>{details[k]}</span></div>)}
        </div>
      )}
    </div>
  );
}
