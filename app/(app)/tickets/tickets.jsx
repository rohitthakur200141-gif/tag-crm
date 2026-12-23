'use client';
import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { Empty, api, useToast } from '../../components/ui';
import { TicketDialog, TicketRow } from './ticket-ui';

// All support tickets you can see. New tickets are raised from a deal's Support tab.
export default function Tickets() {
  const toast = useToast();
  const [status, setStatus] = useState('open');
  const [tickets, setTickets] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => api(`/api/tickets?status=${status}`).then(d => setTickets(d.tickets)).catch(e => { toast(e.message, true); setTickets([]); }), [status, toast]);
  useEffect(() => { setTickets(null); load(); }, [load]);
  return (
    <>
      <div className="page-head">
        <div><div className="eyebrow">Manage</div><h1>Support</h1><p>Complaints and service requests from customers, most urgent first. Raise one from a deal’s Support tab.</p></div>
        <div className="segmented" role="tablist" aria-label="Which tickets">
          {[['open', 'Open'], ['closed', 'Closed'], ['all', 'All']].map(([id, l]) => <button key={id} role="tab" aria-selected={status === id} className={status === id ? 'on' : ''} onClick={() => setStatus(id)}>{l}</button>)}
        </div>
      </div>
      <div className="card">
        {tickets === null ? <div className="card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /></div>
          : tickets.length === 0 ? <Empty icon="chat" title={status === 'closed' ? 'No closed tickets' : 'No open tickets'}>Nothing waiting. When a customer reports a problem, open their deal and raise a ticket on the Support tab.</Empty>
            : <ul className="rule-list">{tickets.map(t => <TicketRow key={t.id} t={t} onOpen={() => setOpen(t.id)} />)}</ul>}
      </div>
      {open && <TicketDialog id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
