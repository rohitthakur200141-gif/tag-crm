'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, useSession, useToast } from '../../components/ui';
import { CHANNELS, PLACEHOLDERS, fillTemplate, usedPlaceholders } from '@/lib/placeholders';
import { STARTER_TEMPLATES } from '@/lib/starter-templates';
import { forgetMessaging } from '../lead-messages';

const SAMPLE = { lead: { name: 'Priya Sharma', phone: '+91 98765 43210', email: 'priya@example.com', status: 'Interested', source: 'Website', details: { Project: 'Sunrise Heights', Budget: '80 lakh', City: 'Pune' } } };

export default function Templates() {
  const user = useSession();
  const toast = useToast();
  const admin = isAdmin(user);
  const canEdit = admin && user.access.active;
  const [list, setList] = useState(null);
  const [editing, setEditing] = useState(null);
  const [tab, setTab] = useState('whatsapp');

  const load = useCallback(() => api('/api/templates').then(d => setList(d.templates)).catch(e => { toast(e.message, true); setList([]); }), [toast]);
  useEffect(() => { load(); }, [load]);
  const shown = (list ?? []).filter(t => t.channel === tab);
  const ideas = canEdit && list ? STARTER_TEMPLATES[tab].filter(s => !shown.some(t => t.name === s.name)) : [];
  const sample = { ...SAMPLE, agent: { name: user.name, phone: user.phone }, company: user.companyName };

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Messaging</div>
          <h1>Templates</h1>
          <p>Ready-made WhatsApp, email and SMS messages. Placeholders like {'{first_name}'} are filled in from each lead. {admin ? '' : 'Your admins manage this list.'}</p>
        </div>
        <div className="row-gap">
          <div className="segmented" role="tablist" aria-label="Channel">
            {Object.entries(CHANNELS).map(([id, c]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                <Icon name={c.icon} size={15} />{c.label}<span className="count">{(list ?? []).filter(t => t.channel === id).length}</span></button>
            ))}
          </div>
          {canEdit && <button className="btn btn-primary" onClick={() => setEditing({ channel: tab })}><Icon name="plus" />Add template</button>}
        </div>
      </div>

      {list === null ? <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>
        : shown.length === 0 ? (
          <div className="card"><Empty icon={CHANNELS[tab].icon} title={`No ${CHANNELS[tab].label} templates yet`}
            action={canEdit && <button className="btn btn-primary" onClick={() => setEditing({ channel: tab })}><Icon name="plus" />Add one</button>}>
            {tab === 'whatsapp' ? 'For example a site-visit reminder or a brochure follow-up.' : tab === 'email' ? 'For example a price sheet or a thank-you after a meeting.' : 'SMS in India needs a DLT-approved template first.'}
          </Empty></div>
        ) : (
          <div className="tpl-grid">
            {shown.map(t => (
              <button key={t.id} className="card tpl-card" onClick={() => canEdit && setEditing(t)} disabled={!canEdit}>
                <span className="tpl-top"><strong>{t.name}</strong>
                  {t.waName && <span className="badge ok">Approved: {t.waName}</span>}{t.dltId && <span className="badge">DLT {t.dltId}</span>}</span>
                {t.subject && <small className="tpl-subject">{fillTemplate(t.subject, sample)}</small>}
                <span className="tpl-body">{fillTemplate(t.body, sample)}</span>
              </button>
            ))}
          </div>
        )}
      {list && shown.length > 0 && <p className="hint" style={{ marginTop: 12 }}>Shown with a sample lead, Priya Sharma.</p>}
      {ideas.length > 0 && (
        <section style={{ marginTop: 22 }} aria-labelledby="ideas-title">
          <h2 id="ideas-title" style={{ fontSize: 18 }}>Ready-made messages</h2>
          <p className="hint" style={{ margin: '4px 0 12px' }}>Click one, change the words if you like, and save it.{tab === 'sms' && ' Register the same text on your DLT portal first.'}</p>
          <div className="tpl-grid">
            {ideas.map(s => (
              <button key={s.name} className="card tpl-card" onClick={() => setEditing({ channel: tab, ...s })}>
                <span className="tpl-top"><strong>{s.name}</strong><span className="badge">Ready-made</span></span>
                {s.subject && <small className="tpl-subject">{fillTemplate(s.subject, sample)}</small>}
                <span className="tpl-body">{fillTemplate(s.body, sample)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {editing && <TemplateForm template={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); forgetMessaging(); load(); }} />}
    </>
  );
}

function TemplateForm({ template, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(template.id);
  const [form, setForm] = useState({
    channel: template.channel, name: template.name ?? '', subject: template.subject ?? '', body: template.body ?? '',
    waName: template.waName ?? '', waLanguage: template.waLanguage ?? 'en', dltId: template.dltId ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const area = useRef();
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  function insert(ph) {
    const el = area.current;
    const at = el?.selectionStart ?? form.body.length;
    set('body', form.body.slice(0, at) + ph + form.body.slice(el?.selectionEnd ?? at));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(at + ph.length, at + ph.length); }, 0);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, params: usedPlaceholders(form.body) };
      if (editing) await api(`/api/templates/${template.id}`, { method: 'PATCH', body });
      else await api('/api/templates', { method: 'POST', body });
      toast(editing ? 'Template saved' : 'Template added');
      onSaved();
    } catch (err) { toast(err.message, true); setBusy(false); }
  }
  async function remove() {
    setBusy(true);
    try { await api(`/api/templates/${template.id}`, { method: 'DELETE' }); toast('Template deleted'); onSaved(); }
    catch (err) { toast(err.message, true); setBusy(false); }
  }

  if (askDelete) return (
    <Modal title={`Delete “${template.name}”?`} onClose={() => setAskDelete(false)}>
      <p className="hint">Automations and drips that send it will show an error until you pick another template.</p>
      <div className="row"><button className="btn" onClick={() => setAskDelete(false)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={remove}><Icon name="trash" />Delete</button></div>
    </Modal>
  );

  const used = usedPlaceholders(form.body);
  return (
    <Modal title={editing ? `Edit ${CHANNELS[form.channel].label} template` : `New ${CHANNELS[form.channel].label} template`} onClose={busy ? undefined : onClose} wide>
      <form method="post" onSubmit={save}>
        <div className="form-grid">
          <div className="full field"><label className="label" htmlFor="tp-name">Name <span className="opt">only your team sees it</span></label>
            <input id="tp-name" className="input" value={form.name} maxLength={80} onChange={e => set('name', e.target.value)} placeholder="e.g. Site visit reminder" required autoFocus /></div>
          {form.channel === 'email' && <div className="full field"><label className="label" htmlFor="tp-sub">Subject</label>
            <input id="tp-sub" className="input" value={form.subject} maxLength={200} onChange={e => set('subject', e.target.value)} placeholder="e.g. Price sheet for {project}" required /></div>}
          <div className="full field"><label className="label" htmlFor="tp-body">Message</label>
            <textarea id="tp-body" ref={area} className="textarea" rows={6} value={form.body} maxLength={4000} onChange={e => set('body', e.target.value)}
              placeholder="Hi {first_name}, this is {agent} from {company}. …" required />
            <div className="chips-row ph-chips">{PLACEHOLDERS.map(([ph, label]) => <button key={ph} type="button" className="chip t-violet" title={label} onClick={() => insert(ph)}>{ph}</button>)}</div>
            <small className="hint">Any lead field works too, like {'{project}'} or {'{budget}'}.</small></div>
          {form.channel === 'whatsapp' && <>
            <div className="field"><label className="label" htmlFor="tp-wa">Meta template name <span className="opt">optional</span></label>
              <input id="tp-wa" className="input" value={form.waName} maxLength={120} onChange={e => set('waName', e.target.value.toLowerCase())} placeholder="e.g. site_visit_reminder" /></div>
            <div className="field"><label className="label" htmlFor="tp-lang">Language code</label>
              <input id="tp-lang" className="input" value={form.waLanguage} maxLength={5} onChange={e => set('waLanguage', e.target.value)} placeholder="en, hi or en_US" /></div>
            <p className="full hint" style={{ margin: 0 }}>To send by itself (automations, drips, or after 24 hours), WhatsApp needs a template <b>approved by Meta</b>. Create it in Meta’s WhatsApp Manager with {'{{1}}'}, {'{{2}}'}… where your placeholders go, then type its name here.
              {used.length > 0 && <> Here {used.map((p, i) => <span key={p}>{i ? ', ' : ''}{`{{${i + 1}}}`} = <b>{p}</b></span>)}.</>}</p>
          </>}
          {form.channel === 'sms' && <>
            <div className="full field"><label className="label" htmlFor="tp-dlt">MSG91 template ID <span className="opt">DLT-approved</span></label>
              <input id="tp-dlt" className="input" value={form.dltId} maxLength={60} onChange={e => set('dltId', e.target.value)} placeholder="From MSG91 → SMS → Templates" /></div>
            <p className="full hint" style={{ margin: 0 }}>India’s DLT rules allow only registered templates. Register this exact text on your DLT portal and in MSG91 first.
              {used.length > 0 && <> Placeholders go as {used.map((p, i) => <span key={p}>{i ? ', ' : ''}VAR{i + 1} = <b>{p}</b></span>)}.</>}</p>
          </>}
          {form.body && <div className="full field"><span className="label">Preview with a sample lead</span>
            <div className="msg-preview">{form.channel === 'email' && <strong>{fillTemplate(form.subject, { ...SAMPLE })}</strong>}{fillTemplate(form.body, SAMPLE)}</div></div>}
        </div>
        <div className="row">
          {editing && <button type="button" className="btn btn-ghost" style={{ marginRight: 'auto' }} onClick={() => setAskDelete(true)}><Icon name="trash" />Delete</button>}
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save template'}</button>
        </div>
      </form>
    </Modal>
  );
}
