'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, leadsOthers, useSession } from '../../components/ui';
import { SalesTab } from './reports';
import { CallsTab, LeadsTab, LiveTab, PipelineTab, ProjectsTab, PRESETS } from './tabs';
import { setupOf } from '@/lib/industries';

// Reports: one page, several tabs. Owners and admins pick the whole team or one person; everyone else sees only their own.
export default function Reports() {
  const user = useSession();
  const admin = leadsOthers(user);
  const router = useRouter();
  const params = useSearchParams();
  const tabs = [
    ['sales', 'Sales & profit'], ['calls', 'Calls'], ['leads', 'Leads & sources'], ['pipeline', 'Pipeline'],
    ...(setupOf(user).industry === 'real_estate' ? [['projects', 'Projects']] : []),
    ...(admin && user.access.features.team ? [['live', 'Team now']] : []),
  ];
  const tab = tabs.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'sales';
  const [person, setPerson] = useState('all');
  const [team, setTeam] = useState([]);
  const [range, setRange] = useState(() => { const p = PRESETS[2]; const [from, to] = p[2](); return { preset: p[0], from, to }; });
  useEffect(() => { if (admin) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin]);

  const who = admin && person !== 'all' ? team.find(t => t.id === person)?.name : !admin ? user.name : null;
  const ranged = { range, setRange, person: admin ? person : user.id, who };
  const go = id => router.replace(id === 'sales' ? '/reports' : `/reports?tab=${id}`, { scroll: false });

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Sales</div>
          <h1>Reports</h1>
          <p>{admin ? (tab === 'live' ? 'Your team right now.' : person === 'all' ? (user.role === 'manager' ? 'Your team. Callers see only their own numbers.' : 'The whole team. Teammates see only their own numbers.') : `${who ?? 'One person'}’s numbers.`) : 'Your own numbers. Only you and your admins can see them.'}</p>
        </div>
        {admin && team.length > 1 && tab !== 'live' && (
          <div className="row-gap report-actions">
            <select className="select" value={person} onChange={e => setPerson(e.target.value)} aria-label="Whose report">
              <option value="all">Whole team</option>
              {team.map(t => <option key={t.id} value={t.id}>{t.name}{t.id === user.id ? ' (you)' : ''}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="report-tabs" role="tablist" aria-label="Report">
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => go(id)}>{label}</button>)}
      </div>
      {tab === 'sales' && <SalesTab person={person} setPerson={setPerson} team={team} />}
      {tab === 'calls' && <CallsTab {...ranged} />}
      {tab === 'leads' && <LeadsTab {...ranged} />}
      {tab === 'pipeline' && <PipelineTab {...ranged} />}
      {tab === 'projects' && <ProjectsTab {...ranged} />}
      {tab === 'live' && <LiveTab />}
    </>
  );
}
