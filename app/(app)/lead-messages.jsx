'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../components/icons';
import { Modal, api, relativeTime, useSession, useToast } from '../components/ui';
import { CHANNELS, fillTemplate } from '@/lib/placeholders';
import { contactWarning } from '@/lib/security-rules';

const fullTime = iso => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const STATUS_TEXT = { sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Failed', logged: 'Test only (not sent)', manual: 'Sent from your WhatsApp', received: 'Received' };

// Loaded once per page: which channels work, the templates and the drips.
let cache = null;
export function forgetMessaging() { cache = null; }
export function useMessaging() {
  const [data, setData] = useState(null);
  useEffect(() => {
    cache ??= Promise.all([api('/api/channels'), api('/api/templates'), api('/api/sequences')])
      .then(([c, t, s]) => ({ status: c.status, templates: t.templates, sequences: s.sequences }))
      .catch(e => { cache = null; throw e; });
    cache.then(setData).catch(() => setData({ status: {}, templates: [], sequences: [] }));
  }, []);
  return data;
}

// The lead screen's messages: send by WhatsApp / email / SMS, the conversation both ways, cloud calls and drips.
export default function LeadMessages({ lead, canWork }) {
  const toast = useToast();
  const m = useMessaging();
  const [timeline, setTimeline] = useState(null);
  const [compose, setCompose] = useState(null); // channel
  const [dripPick, setDripPick] = useState(false);

  const load = useCallback(() => api(`/api/leads/${lead.id}/messages`).then(setTimeline).catch(() => setTimeline({ messages: [], calls: [], drips: [] })), [lead.id]);
  useEffect(() => { load(); }, [load]);

  const items = useMemo(() => {
    if (!timeline) return [];
    return [...timeline.messages.map(x => ({ ...x, type: 'message' })), ...timeline.calls.map(x => ({ ...x, type: 'call' }))]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [timeline]);
  const running = timeline?.drips.filter(d => d.status === 'active') ?? [];

  async function stopDrip(d) {
    try { await api(`/api/leads/${lead.id}/sequences?sequenceId=${d.sequenceId}`, { method: 'DELETE' }); toast(`Stopped “${d.name}”`); load(); }
    catch (e) { toast(e.message, true); }
  }

  return (
    <div className="section">
      <div className="section-title"><Icon name="chat" size={14} />Messages</div>
      <div className="msg-actions">
        {Object.entries(CHANNELS).map(([id, c]) => (
          <button key={id} className="btn btn-sm" disabled={!canWork || (id === 'email' && !lead.email)} title={id === 'email' && !lead.email ? 'This lead has no email address' : ''}
            onClick={() => setCompose(id)}><Icon name={c.icon} />{c.label}</button>
        ))}
        {m?.sequences?.some(s => s.enabled) && <button className="btn btn-sm" disabled={!canWork} onClick={() => setDripPick(true)}><Icon name="bolt" />Start drip</button>}
      </div>
      {running.length > 0 && (
        <ul className="drip-list">
          {running.map(d => (
            <li key={d.sequenceId}><Icon name="bolt" size={14} /><span className="grow"><strong>{d.name}</strong> · message {Math.min(d.step + 1, d.steps)} of {d.steps}{d.nextAt ? `, next ${relativeTime(d.nextAt)}` : ''}</span>
              {canWork && <button className="link-btn" onClick={() => stopDrip(d)}>Stop</button>}</li>
          ))}
        </ul>
      )}
      {timeline === null ? <span className="spinner" style={{ color: 'var(--muted)' }} /> : items.length === 0
        ? <p className="hint">No messages yet. Send a WhatsApp, email or SMS from a template above.</p>
        : (
          <ul className="msg-thread">
            {items.slice(0, 40).map(x => x.type === 'call' ? (
              <li key={'c' + x.id} className="msg call">
                <div className="msg-meta"><Icon name="phone" size={12} />Cloud call · {x.status}{x.durationSec ? ` · ${Math.floor(x.durationSec / 60)}m ${x.durationSec % 60}s` : ''} · {fullTime(x.createdAt)}{x.by ? ` · ${x.by}` : ''}</div>
                {x.hasRecording && <audio controls preload="none" src={`/api/calls/${x.id}/recording`} />}
              </li>
            ) : (
              <li key={x.id} className={'msg ' + x.direction + (x.status === 'failed' ? ' failed' : '')}>
                <div className="msg-meta">
                  <Icon name={CHANNELS[x.channel]?.icon ?? 'chat'} size={12} />{CHANNELS[x.channel]?.label}
                  {' · '}{fullTime(x.createdAt)}
                  {x.direction === 'out' && <> · {x.automation ? `Automation: ${x.automation}` : x.by ?? 'Drip'}</>}
                </div>
                {x.subject && <strong className="msg-subject">{x.subject}</strong>}
                <p>{x.body}</p>
                {x.direction === 'out' && <small className={'msg-status ' + x.status}>{STATUS_TEXT[x.status] ?? x.status}{x.error ? `: ${x.error}` : ''}</small>}
              </li>
            ))}
          </ul>
        )}
      {compose && m && <Composer lead={lead} channel={compose} m={m} onClose={() => setCompose(null)} onSent={() => { setCompose(null); load(); }} />}
      {dripPick && m && <DripPicker lead={lead} sequences={m.sequences.filter(s => s.enabled)} onClose={() => setDripPick(false)} onStarted={() => { setDripPick(false); load(); }} />}
    </div>
  );
}

function Composer({ lead, channel, m, onClose, onSent }) {
  const user = useSession();
  const toast = useToast();
  const templates = m.templates.filter(t => t.channel === channel);
  const connected = channel === 'whatsapp' ? m.status.whatsapp : channel === 'email' ? m.status.email : m.status.sms;
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const template = templates.find(t => t.id === templateId) ?? null;
  const [body, setBody] = useState(template?.body ?? '');
  const [subject, setSubject] = useState(template?.subject ?? '');
  const [busy, setBusy] = useState(false);
  const warning = contactWarning(lead, channel);
  const [asked, setAsked] = useState(false); // DND or opted out: they asked for this message
  const blocked = Boolean(warning) && !asked;
  const vars = { lead, agent: { name: user.name, phone: user.phone }, company: user.companyName };
  // An approved WhatsApp template or a DLT SMS must go exactly as approved; only its placeholders change.
  const locked = Boolean(template && ((channel === 'whatsapp' && template.waName && connected) || channel === 'sms'));

  function pick(id) {
    setTemplateId(id);
    const t = templates.find(x => x.id === id);
    setBody(t?.body ?? ''); setSubject(t?.subject ?? '');
  }

  async function send(manual = false) {
    setBusy(true);
    // Open the WhatsApp window right away (before awaiting), or the browser may block it as a pop-up.
    const win = manual ? window.open('', '_blank') : null;
    try {
      const r = await api(`/api/leads/${lead.id}/messages`, { method: 'POST', body: {
        channel, templateId: templateId || undefined, manual, confirmed: asked || undefined,
        ...(locked ? {} : { body, ...(channel === 'email' ? { subject } : {}) }),
      } });
      if (manual && r.link) { if (win) win.location = r.link; else window.open(r.link, '_blank'); }
      toast(r.message.status === 'logged' ? 'Not connected yet, so it was only written to the server log' : manual ? 'Opening WhatsApp…' : 'Sent');
      onSent();
    } catch (e) { win?.close(); toast(e.message, true); setBusy(false); }
  }

  const preview = fillTemplate(body, vars);
  return (
    <Modal title={`${CHANNELS[channel].label} to ${lead.name}`} onClose={busy ? undefined : onClose} wide>
      {warning && <div className="notice danger" style={{ marginBottom: 12 }}><Icon name="alert" /><div className="grow">{warning}
        <label className="check-row" style={{ marginTop: 8 }}><input type="checkbox" checked={asked} onChange={e => setAsked(e.target.checked)} /><span>They asked me to send this</span></label></div></div>}
      {channel === 'whatsapp' && !connected && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">WhatsApp Business isn’t connected, so this opens <b>your own WhatsApp</b> with the message ready. Tap send there. It’s recorded here either way.</div></div>}
      {channel === 'sms' && !connected && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">SMS isn’t connected yet. On this test server the message is only written to the log.</div></div>}
      {channel === 'email' && m.status.emailTest && <div className="notice info" style={{ marginBottom: 12 }}><Icon name="info" /><div className="grow">Email isn’t connected yet. On this test server the email is only written to the log.</div></div>}
      <div className="form-grid">
        <div className="full field"><label className="label" htmlFor="cm-t">Template</label>
          <select id="cm-t" className="select" value={templateId} onChange={e => pick(e.target.value)}>
            {channel !== 'sms' && <option value="">Write my own</option>}
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}{t.waName ? ' (approved by Meta)' : ''}</option>)}
          </select>
          {channel === 'sms' && !templates.length && <small className="hint bad">SMS in India needs a DLT-approved template. Ask an admin to add one under Templates.</small>}</div>
        {channel === 'email' && <div className="full field"><label className="label" htmlFor="cm-s">Subject</label>
          <input id="cm-s" className="input" value={subject} maxLength={200} disabled={locked} onChange={e => setSubject(e.target.value)} /></div>}
        <div className="full field"><label className="label" htmlFor="cm-b">Message</label>
          <textarea id="cm-b" className="textarea" rows={5} value={body} maxLength={4000} disabled={locked} onChange={e => setBody(e.target.value)} placeholder="Hi {first_name}, …" />
          {locked && <small className="hint">Approved templates go exactly as approved. Placeholders are filled in for this lead.</small>}</div>
        {body && <div className="full field"><span className="label">What {lead.name.split(' ')[0]} will see</span><div className="msg-preview">{channel === 'email' && <strong>{fillTemplate(subject, vars)}</strong>}{preview}</div></div>}
        {channel === 'whatsapp' && connected && !template?.waName && <p className="full hint" style={{ margin: 0 }}>WhatsApp allows typed messages only within 24 hours of the lead’s last reply. Otherwise use a template approved by Meta.</p>}
      </div>
      <div className="row">
        <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
        {channel === 'whatsapp' && <button className={connected ? 'btn' : 'btn btn-wa'} disabled={busy || blocked || !body.trim()} onClick={() => send(true)}><Icon name="whatsapp" />{connected ? 'Send from my WhatsApp' : 'Open WhatsApp'}</button>}
        {(channel !== 'whatsapp' || connected) && <button className="btn btn-primary" disabled={busy || blocked || (!body.trim() && !template) || (channel === 'sms' && !template)} onClick={() => send(false)}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}Send now</button>}
      </div>
    </Modal>
  );
}

function DripPicker({ lead, sequences, onClose, onStarted }) {
  const toast = useToast();
  const [id, setId] = useState(sequences[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try { const r = await api(`/api/leads/${lead.id}/sequences`, { method: 'POST', body: { sequenceId: id } }); toast(`Started “${r.name}”`); onStarted(); }
    catch (e) { toast(e.message, true); setBusy(false); }
  }
  const seq = sequences.find(s => s.id === id);
  return (
    <Modal title={`Start a drip for ${lead.name}`} onClose={onClose}>
      <label className="label" htmlFor="dp">Sequence</label>
      <select id="dp" className="select" value={id} onChange={e => setId(e.target.value)}>{sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {seq && <p className="hint">{seq.steps.length} message{seq.steps.length === 1 ? '' : 's'}, on day {seq.steps.map(s => s.day).join(', ')}. It stops by itself if the lead replies or changes stage.</p>}
      <div className="row"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !id} onClick={start}><Icon name="bolt" />Start drip</button></div>
    </Modal>
  );
}
