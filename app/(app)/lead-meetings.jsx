'use client';
import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/icons';
import { useSession, api } from '../components/ui';
import { OutcomeForm, VisitForm, VisitRow } from './visits/visit-ui';
import { setupOf } from '@/lib/industries';

// On the lead screen for businesses other than real estate: this lead's appointments, demos, test drives…
// (whatever the business calls a meeting), with a button to book one. Real estate shows these in its Property section.
export default function LeadMeetings({ lead, canWork, team }) {
  const { terms } = setupOf(useSession());
  const [visits, setVisits] = useState(null);
  const [dialog, setDialog] = useState(null);
  const load = useCallback(() => {
    api(`/api/visits?leadId=${lead.id}`).then(d => setVisits(d.visits)).catch(() => setVisits([]));
  }, [lead.id]);
  useEffect(() => { load(); }, [load]);
  const done = () => { setDialog(null); load(); window.dispatchEvent(new Event('tag:changed')); };
  if (!visits) return null;
  const upcoming = visits.filter(v => v.status === 'scheduled');
  const past = visits.filter(v => v.status !== 'scheduled').slice(0, 3);
  return (
    <div className="section">
      <div className="section-title"><Icon name="calendar" size={14} />{terms.Meetings}</div>
      {upcoming.length + past.length > 0 ? (
        <ul className="visit-list compact">
          {upcoming.map(v => <VisitRow key={v.id} visit={v} showLead={false} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} onEdit={x => setDialog({ type: 'edit', visit: x })} />)}
          {past.map(v => <VisitRow key={v.id} visit={v} showLead={false} onChanged={load} onOutcome={x => setDialog({ type: 'outcome', visit: x })} />)}
        </ul>
      ) : <p className="hint" style={{ margin: '0 0 8px' }}>No {terms.meetings} yet.</p>}
      {canWork && <div className="row-gap"><button className="btn btn-sm" onClick={() => setDialog({ type: 'new' })}><Icon name="calendar" />Book {terms.meeting}</button></div>}
      {dialog?.type === 'new' && <VisitForm visit={{ lead }} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'edit' && <VisitForm visit={dialog.visit} team={team} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.type === 'outcome' && <OutcomeForm visit={dialog.visit} onClose={() => setDialog(null)} onSaved={done} />}
    </div>
  );
}
