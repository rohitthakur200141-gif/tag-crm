'use client';
import { useCallback, useEffect, useState } from 'react';
import Icon from '../../../components/icons';
import { Modal, api, relativeTime, useToast } from '../../../components/ui';

const ACTIONS = { open: 'Opened the page', file: 'Opened a document', receipt: 'Opened a receipt', booking: 'Opened the booking form', request: 'Asked for help', code_sent: 'Asked for a code', code_ok: 'Entered the code' };
const waNumber = phone => { let d = String(phone).replace(/\D/g, ''); if (d.length === 10) d = '91' + d; return d; };

// The customer's private page for this deal: make the link, share it, ask for a code, switch it off, see visits.
export default function PortalDialog({ deal, canWork, onClose }) {
  const toast = useToast();
  const [portal, setPortal] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/api/deals/${deal.id}/portal`).then(d => setPortal(d.portal)).catch(e => { toast(e.message, true); setPortal(null); }), [deal.id, toast]);
  useEffect(() => { load(); }, [load]);
  async function call(method, body, done) {
    setBusy(true);
    try { const d = await api(`/api/deals/${deal.id}/portal`, { method, body }); setPortal(d.portal); if (done) toast(done); } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(portal.url); toast('Link copied'); } catch { toast('Select the link and copy it.', true); }
  }
  const first = (deal.leadName ?? deal.accountName ?? '').split(' ')[0];
  const message = portal ? `Hi${first ? ' ' + first : ''}, here is your private page for ${deal.title}: payment schedule, receipts, documents and support in one place.\n${portal.url}` : '';
  const phone = deal.leadPhone && !/[•*x]/i.test(deal.leadPhone) ? waNumber(deal.leadPhone) : '';

  return (
    <Modal title="Customer page" onClose={busy ? undefined : onClose} wide>
      <p className="hint" style={{ marginTop: 0 }}>One private link for {deal.leadName || deal.accountName || 'the customer'}: their {deal.bookingId ? 'booking, ' : ''}payment schedule and receipts, quotes and invoices, the documents you choose, appointments, and a button to ask for help. No password needed.</p>
      {portal === undefined ? <span className="spinner" style={{ color: 'var(--brand)' }} /> : !portal ? (
        <div className="row-gap">{canWork ? <button className="btn btn-primary" disabled={busy} onClick={() => call('POST', {}, 'Customer page ready')}><Icon name="share" />Make the link</button> : <span className="hint">Your plan has ended, so new links can’t be made.</span>}</div>
      ) : (
        <div className="stack">
          {!portal.active && <div className="notice"><Icon name="alert" /><span>This link is switched off. The customer sees “This link isn’t active”.</span></div>}
          <div className="field"><label className="label" htmlFor="pt-url">Link</label>
            <input id="pt-url" className="input" readOnly value={portal.url} onFocus={e => e.target.select()} /></div>
          {portal.active && <div className="row-gap">
            <button className="btn btn-sm" onClick={copy}><Icon name="copy" />Copy</button>
            <a className="btn btn-sm btn-wa" href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" />Send on WhatsApp</a>
            <a className="btn btn-sm" href={portal.url} target="_blank" rel="noopener noreferrer"><Icon name="eye" />Open</a>
          </div>}
          <div className="perm-list" style={{ marginTop: 0 }}>
            <label className="perm-row">
              <span className="switch-mini"><input type="checkbox" checked={portal.requireCode} disabled={!canWork || busy} onChange={e => call('PATCH', { requireCode: e.target.checked }, e.target.checked ? 'They’ll need a code from their email' : 'No code needed')} /><span /></span>
              <span className="grow"><strong>Ask for a code from their email</strong><small>Extra safety if the link is forwarded. Uses the email on the lead.</small></span>
            </label>
            <label className="perm-row">
              <span className="switch-mini"><input type="checkbox" checked={portal.active} disabled={!canWork || busy} onChange={e => call('PATCH', { active: e.target.checked }, e.target.checked ? 'Link switched on' : 'Link switched off')} /><span /></span>
              <span className="grow"><strong>Link is on</strong><small>Switch it off at any time. Switching it back on uses the same link.</small></span>
            </label>
          </div>
          <p className="hint" style={{ margin: 0 }}>Documents show only when you tick “On customer page” next to them in the After sale tab. Internal notes, costs and commission never show.</p>
          <div>
            <span className="label">Activity</span>
            <p className="hint" style={{ margin: '0 0 6px' }}>{portal.opens ? `Opened ${portal.opens} time${portal.opens === 1 ? '' : 's'}, last ${relativeTime(portal.openedAt)}.` : 'Not opened yet.'} Visits by your own team aren’t counted.</p>
            {portal.views.length > 0 && <ul className="session-list">{portal.views.map((v, i) => (
              <li key={i}><Icon name="eye" size={14} /><span className="grow"><strong>{ACTIONS[v.action] ?? v.action}</strong><small>{[v.detail, relativeTime(v.createdAt)].filter(Boolean).join(' · ')}</small></span></li>
            ))}</ul>}
          </div>
          {canWork && <div><button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => window.confirm('Make a new link? The old link stops working at once.') && call('POST', { renew: true }, 'New link made. The old one no longer works.')}><Icon name="key" />Make a new link</button></div>}
        </div>
      )}
      <div className="row"><button className="btn" onClick={onClose} disabled={busy}>Close</button></div>
    </Modal>
  );
}
