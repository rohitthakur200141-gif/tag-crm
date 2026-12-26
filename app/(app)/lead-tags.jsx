'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '../components/icons';
import { api, useToast } from '../components/ui';

// Common places leads come from, offered as suggestions (any text is allowed).
export const SOURCES = ['Facebook ad', 'Instagram', 'Google ad', 'Website', 'WhatsApp', 'Walk-in', 'Referral', 'Cold call',
  '99acres', 'MagicBricks', 'Housing.com', 'JustDial', 'IndiaMART', 'LinkedIn', 'Exhibition', 'Old database'];

// A source that is just the import file's name isn't useful to show as a "source".
export const showSource = s => (s && s !== 'import' && !/\.(xlsx?|csv|pdf|vcf|txt|png|jpe?g)$/i.test(s) ? s : '');

export const TAG_COLORS = ['#205fca', '#5b3d86', '#b03a6a', '#a0761f', '#1f7a6b', '#2f7a52', '#5b6679', '#c2622d'];
export function tagColor(tag) {
  let h = 0;
  for (const c of tag.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length];
}

export function TagChip({ tag, onRemove }) {
  const color = tagColor(tag);
  return (
    <span className="tag-chip" style={{ '--c': color }}>
      {tag}
      {onRemove && <button type="button" onClick={onRemove} aria-label={'Remove tag ' + tag}><Icon name="x" size={11} /></button>}
    </span>
  );
}

// Source and tags on the lead screen. `known` = tags already used in the company, for suggestions.
export function LeadLabels({ lead, known = [], canEdit, onChange }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [editingSource, setEditingSource] = useState(false);
  const [source, setSource] = useState('');
  const tags = lead.tags ?? [];

  async function save(body) {
    try {
      const { lead: updated } = await api(`/api/leads/${lead.id}`, { method: 'PATCH', body });
      onChange(updated);
    } catch (e) { toast(e.message, true); }
  }
  function addTag(e) {
    e?.preventDefault();
    const tag = draft.trim();
    setDraft(''); setAdding(false);
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) save({ tags: [...tags, tag] });
  }

  return (
    <div className="labels-row">
      <span className="labels-k"><Icon name="globe" size={13} />Source</span>
      {editingSource ? (
        <form method="post" className="mini-form" onSubmit={e => { e.preventDefault(); setEditingSource(false); save({ source }); }}>
          <input className="input input-sm" list="lead-sources" value={source} onChange={e => setSource(e.target.value)} autoFocus maxLength={60}
            placeholder="e.g. Facebook ad" onBlur={() => { setEditingSource(false); if (source !== (lead.source ?? '')) save({ source }); }} />
        </form>
      ) : (
        <button type="button" className="source-btn" disabled={!canEdit} onClick={() => { setSource(showSource(lead.source)); setEditingSource(true); }}>
          {showSource(lead.source) || <span className="hint">Add source</span>}{canEdit && <Icon name="edit" size={12} />}
        </button>
      )}
      <span className="labels-k"><Icon name="tag" size={13} />Tags</span>
      <div className="tag-list">
        {tags.map(t => <TagChip key={t} tag={t} onRemove={canEdit ? () => save({ tags: tags.filter(x => x !== t) }) : undefined} />)}
        {canEdit && (adding ? (
          <form method="post" className="mini-form" onSubmit={addTag}>
            <input className="input input-sm" list="lead-tags" value={draft} onChange={e => setDraft(e.target.value)} autoFocus maxLength={30}
              placeholder="e.g. Hot, VIP, Referral" onBlur={addTag} onKeyDown={e => e.key === 'Escape' && (setDraft(''), setAdding(false))} />
          </form>
        ) : (
          <button type="button" className="tag-add" onClick={() => setAdding(true)}><Icon name="plus" size={12} />Tag</button>
        ))}
      </div>
      <span className="labels-k"><Icon name="briefcase" size={13} />Works at</span>
      <WorksAt lead={lead} canEdit={canEdit} save={save} />
      <datalist id="lead-sources">{SOURCES.map(s => <option key={s} value={s} />)}</datalist>
      <datalist id="lead-tags">{known.filter(t => !tags.includes(t)).map(t => <option key={t} value={t} />)}</datalist>
    </div>
  );
}

let accountNames = null;
// The account (company) a lead works at, and their job title.
function WorksAt({ lead, canEdit, save }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [names, setNames] = useState(accountNames ?? []);
  useEffect(() => {
    if (editing && !accountNames) api('/api/accounts').then(d => { accountNames = d.accounts.map(a => a.name); setNames(accountNames); }).catch(() => {});
  }, [editing]);
  if (editing) {
    return (
      <form method="post" className="mini-form works-form" onSubmit={e => { e.preventDefault(); setEditing(false); accountNames = null; save({ accountName: name, jobTitle: title }); }}>
        <input className="input input-sm" list="lead-accounts" value={name} onChange={e => setName(e.target.value)} autoFocus maxLength={120} placeholder="Company name" aria-label="Company" />
        <input className="input input-sm" value={title} onChange={e => setTitle(e.target.value)} maxLength={80} placeholder="Job title (optional)" aria-label="Job title" />
        <button className="btn btn-sm btn-primary">Save</button>
        <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>Cancel</button>
        <datalist id="lead-accounts">{names.map(n => <option key={n} value={n} />)}</datalist>
      </form>
    );
  }
  return (
    <span className="works-at">
      {lead.accountId ? <Link href={`/accounts?open=${lead.accountId}`}>{lead.accountName}</Link> : null}
      {lead.jobTitle && <span className="hint">{lead.accountId ? ' · ' : ''}{lead.jobTitle}</span>}
      {canEdit && (
        <button type="button" className="source-btn" aria-label={lead.accountId || lead.jobTitle ? 'Edit company and job title' : undefined} onClick={() => { setName(lead.accountName ?? ''); setTitle(lead.jobTitle ?? ''); setEditing(true); }}>
          {!lead.accountId && !lead.jobTitle && <span className="hint">Add company</span>}<Icon name="edit" size={12} />
        </button>
      )}
      {!canEdit && !lead.accountId && !lead.jobTitle && <span className="hint">—</span>}
    </span>
  );
}
