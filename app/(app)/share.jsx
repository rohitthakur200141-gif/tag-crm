'use client';
import { useEffect, useMemo, useState } from 'react';
import { setupOf } from '@/lib/industries';
import Icon from '../components/icons';
import { Avatar, Modal, api, useSession, useToast } from '../components/ui';

// WhatsApp sharing of a property: a greeting message with the highlights and a link to the
// property page (brochure, photos, location). Each share is tied to the lead it went to.

export function waLink(phone, message) {
  const text = encodeURIComponent(message);
  if (!phone) return `https://wa.me/?text=${text}`;
  let digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) digits = '91' + digits; // bare 10-digit numbers are treated as Indian mobiles
  if (digits.length === 11 && digits.startsWith('0')) digits = '91' + digits.slice(1);
  return `https://wa.me/${digits}?text=${text}`;
}

// "+919876543210" → "+91 98765 43210"
export function prettyPhone(phone) {
  const d = String(phone ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  return String(phone ?? '').trim();
}
const listText = items => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} & ${items.at(-1)}`);

export function buildMessage({ property, name, user, phone, url }) {
  const T = setupOf(user).terms;
  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const first = name ? name.trim().split(/\s+/)[0] : '';
  const lines = [
    `${hello}${first ? ' ' + first : ''} 🙏`,
    '',
    `Greetings from *${user.companyName}*!`,
    '',
    `As requested, here are the details of *${property.name}*:`,
    '',
  ];
  if (property.kind) lines.push(`${T.itemIcon} ${property.kind}`);
  if (property.location) lines.push(`📍 ${property.location}`);
  if (property.price) lines.push(`💰 ${property.price}`);
  if (property.features?.length) {
    lines.push('', '✨ *Highlights*', ...property.features.slice(0, 5).map(f => `• ${f}`));
  }
  const what = [property.brochures?.length && 'brochure', property.images?.length && 'photos', (property.location || property.mapUrl) && 'location'].filter(Boolean);
  lines.push('', `📄 ${what.length ? listText(what).replace(/^./, c => c.toUpperCase()) : 'Full details'}:`, url,
    '', `I would be happy to arrange a ${T.meeting} at a time that suits you.`,
    '', 'Warm regards,', `*${user.name}*`, user.companyName);
  if (phone) lines.push(`📞 ${prettyPhone(phone)}`);
  return lines.join('\n');
}

// WhatsApp-style preview: *bold* becomes bold, links are highlighted.
function Bubble({ text }) {
  const parts = text.split(/(\*[^*\n]+\*|https?:\/\/\S+)/g);
  return (
    <div className="wa-bubble" aria-label="Message preview">
      {parts.map((p, i) => (p.startsWith('*') && p.endsWith('*') && p.length > 2 ? <b key={i}>{p.slice(1, -1)}</b>
        : /^https?:\/\//.test(p) ? <span key={i} className="wa-link">{p}</span> : p))}
    </div>
  );
}

export default function ShareDialog({ property: givenProperty, lead: givenLead, onClose, onSent }) {
  const user = useSession();
  const toast = useToast();
  const [property, setProperty] = useState(givenProperty ?? null);
  const [properties, setProperties] = useState(null);
  const [mode, setMode] = useState(givenLead ? 'lead' : 'lead');
  const [lead, setLead] = useState(givenLead ?? null);
  const [leads, setLeads] = useState(null);
  const [search, setSearch] = useState('');
  const [number, setNumber] = useState('');
  const [share, setShare] = useState(null);
  const [message, setMessage] = useState('');
  const [edited, setEdited] = useState(false);
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(prettyPhone(user.phone));
  const [busy, setBusy] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  useEffect(() => {
    if (!givenProperty) api('/api/properties').then(d => setProperties(d.properties.filter(p => !p.expired))).catch(() => setProperties([]));
    if (!givenLead) api('/api/leads').then(d => setLeads(d.leads)).catch(() => setLeads([]));
    try { setCanShareFile(Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }))); } catch { /* no file sharing */ }
  }, [givenProperty, givenLead]);

  const recipientPhone = mode === 'lead' ? lead?.phone : mode === 'number' ? number.trim() : '';
  const ready = property && (mode === 'any' || (mode === 'lead' && lead) || (mode === 'number' && number.replace(/\D/g, '').length >= 7));

  // A share link for this property and recipient (made before sending so the message has the link).
  useEffect(() => {
    if (!ready) { setShare(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      api(`/api/properties/${property.id}/share`, { method: 'POST', body: mode === 'lead' ? { leadId: lead.id } : mode === 'number' ? { phone: number } : {} })
        .then(d => live && setShare(d.share)).catch(e => live && toast(e.message, true));
    }, mode === 'number' ? 500 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [ready, property, mode, lead, number, toast]);

  const name = mode === 'lead' ? lead?.name : '';
  useEffect(() => {
    if (share && property && !edited) setMessage(buildMessage({ property, name, user, phone, url: share.url }));
  }, [share, property, name, user, phone, edited]);

  const matches = useMemo(() => {
    if (!leads) return [];
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (q ? leads.filter(l => l.name.toLowerCase().includes(q) || (digits.length > 2 && l.phone.replace(/\D/g, '').includes(digits))) : leads).slice(0, 6);
  }, [leads, search]);

  async function savePhone() {
    if ((user.phone ?? '').replace(/\D/g, '') === phone.replace(/\D/g, '')) return;
    try { const d = await api('/api/profile', { method: 'PATCH', body: { phone: phone.trim() } }); user.phone = d.phone; setPhone(prettyPhone(d.phone)); }
    catch (e) { toast(e.message, true); }
  }

  function sent() {
    api(`/api/shares/${share.id}`, { method: 'PATCH', body: {} }).catch(() => {});
    toast(`Shared ${property.name}${name ? ' with ' + name : ''}`);
    onSent?.();
    onClose();
  }

  async function sendFile() {
    const brochure = property.brochures[0];
    setBusy(true);
    try {
      const blob = await fetch(`/api/files/${brochure.id}`).then(r => { if (!r.ok) throw new Error('Could not load the brochure.'); return r.blob(); });
      const file = new File([blob], brochure.name.endsWith('.pdf') ? brochure.name : property.name + '.pdf', { type: 'application/pdf' });
      await navigator.share({ files: [file], text: message });
      sent();
    } catch (e) {
      if (e?.name !== 'AbortError') toast(e.message || 'Sharing did not work on this device.', true);
    } finally { setBusy(false); }
  }

  return (
    <Modal title={property ? `Share ${property.name}` : 'Send a brochure'} onClose={onClose} wide>
      {!property ? (
        <div className="share-step">
          <p className="hint">Choose a {setupOf(user).terms.item} to send{givenLead ? ` to ${givenLead.name}` : ''}.</p>
          {properties === null ? <span className="spinner" /> : properties.length === 0 ? (
            <p className="hint">No {setupOf(user).terms.items} yet. Add them on the <a href="/brochures">{setupOf(user).terms.catalog}</a> page first.</p>
          ) : (
            <div className="pick-list">
              {properties.map(p => (
                <button key={p.id} className="pick" onClick={() => setProperty(p)}>
                  {p.coverId ? <img src={`/api/files/${p.coverId}`} alt="" /> : <span className="ph"><Icon name="building" /></span>}
                  <span className="grow"><strong>{p.name}</strong><small>{[p.kind, p.location, p.price].filter(Boolean).join(' · ') || 'No details yet'}</small></span>
                  <Icon name="arrow" size={16} />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="share-grid">
          <div className="share-left">
            {!givenLead && (
              <>
                <div className="segmented small" role="tablist" aria-label="Send to">
                  <button role="tab" aria-selected={mode === 'lead'} className={mode === 'lead' ? 'on' : ''} onClick={() => setMode('lead')}>A lead</button>
                  <button role="tab" aria-selected={mode === 'number'} className={mode === 'number' ? 'on' : ''} onClick={() => setMode('number')}>A number</button>
                  <button role="tab" aria-selected={mode === 'any'} className={mode === 'any' ? 'on' : ''} onClick={() => setMode('any')}>Pick in WhatsApp</button>
                </div>
                {mode === 'lead' && (lead ? (
                  <div className="chosen"><Avatar name={lead.name} /><span className="grow"><strong>{lead.name}</strong><small>{lead.phone}</small></span><button className="btn btn-sm btn-ghost" onClick={() => { setLead(null); setEdited(false); }}>Change</button></div>
                ) : (
                  <>
                    <input className="input" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search a lead by name or number" aria-label="Search leads" autoFocus />
                    <div className="pick-list small">
                      {leads === null ? <span className="spinner" /> : matches.length === 0 ? <p className="hint">No leads found.</p> : matches.map(l => (
                        <button key={l.id} className="pick" onClick={() => { setLead(l); setEdited(false); }}>
                          <Avatar name={l.name} /><span className="grow"><strong>{l.name}</strong><small>{l.phone}</small></span>
                        </button>
                      ))}
                    </div>
                  </>
                ))}
                {mode === 'number' && <input className="input" value={number} onChange={e => setNumber(e.target.value)} placeholder="WhatsApp number, e.g. 98765 43210" inputMode="tel" aria-label="WhatsApp number" autoFocus />}
                {mode === 'any' && <p className="hint">WhatsApp will open and you choose the chat. Use this for groups or contacts not in TAG CRM.</p>}
              </>
            )}
            {givenLead && <div className="chosen"><Avatar name={givenLead.name} /><span className="grow"><strong>{givenLead.name}</strong><small>{givenLead.phone}</small></span>{!givenProperty && <button className="btn btn-sm btn-ghost" onClick={() => { setProperty(null); setShare(null); setEdited(false); }}>Other property</button>}</div>}

            <label className="label" htmlFor="my-phone" style={{ marginTop: 14 }}>Your number on the message</label>
            <input id="my-phone" className="input" value={phone} onChange={e => { setPhone(e.target.value); setEdited(false); }} onBlur={savePhone} placeholder="Optional, e.g. +91 98765 43210" inputMode="tel" />
            <p className="hint" style={{ marginTop: 6 }}>{setupOf(user).terms.Person}s can call or WhatsApp you from the page you share.</p>
          </div>

          <div className="share-right">
            <div className="row-between">
              <span className="label" style={{ margin: 0 }}>Message</span>
              {share && <button className="link-btn" onClick={() => setEditing(e => !e)}>{editing ? 'Preview' : 'Edit message'}</button>}
            </div>
            {!ready ? <div className="wa-empty">Choose who to send it to, and the message appears here.</div>
              : !share ? <div className="wa-empty"><span className="spinner" /></div>
                : editing ? <textarea className="textarea wa-edit" rows={14} value={message} onChange={e => { setMessage(e.target.value); setEdited(true); }} aria-label="Edit message" />
                  : <div className="wa-chat"><Bubble text={message} /></div>}
            <div className="share-actions">
              <a className={'btn btn-wa btn-lg' + (share ? '' : ' disabled')} aria-disabled={!share} href={share ? waLink(recipientPhone, message) : undefined}
                target="_blank" rel="noopener noreferrer" onClick={e => { if (!share) e.preventDefault(); else sent(); }}>
                <Icon name="chat" />Send on WhatsApp
              </a>
              {canShareFile && property.brochures.length > 0 && (
                <button className="btn btn-lg" disabled={!share || busy} onClick={sendFile}>{busy ? <span className="spinner" /> : <Icon name="file" />}Send PDF too</button>
              )}
              <button className="btn btn-lg" disabled={!share} onClick={() => navigator.clipboard?.writeText(message).then(() => toast('Message copied'))}><Icon name="copy" />Copy</button>
              {share && <a className="btn btn-lg btn-ghost" href={share.url} target="_blank" rel="noopener noreferrer"><Icon name="eye" />See page</a>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
