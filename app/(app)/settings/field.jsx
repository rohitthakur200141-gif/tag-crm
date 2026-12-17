'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast } from '../../components/ui';
import { setupOf } from '@/lib/industries';
import { RADII } from '@/lib/field-kinds';

// GPS check-in for visits and meetings (admins). Location is taken only when someone taps a check-in button.
export default function FieldSettings() {
  const toast = useToast();
  const { terms } = setupOf(useSession());
  const [s, setS] = useState(null);
  useEffect(() => { api('/api/company/field').then(d => setS(d.settings)).catch(() => setS(false)); }, []);
  if (!s) return null;
  async function save(change) {
    try { const d = await api('/api/company/field', { method: 'PATCH', body: change }); setS(d.settings); toast('Saved'); } catch (e) { toast(e.message, true); }
  }
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="pin" /></div><div><h2>GPS check-in</h2>
        <span className="hint">Proof that your team went to each {terms.meeting}: they tap “I’ve arrived” and “Leaving”, and you see the time, the place and how long they stayed.</span></div></div>
      <div className="card-pad stack">
        <label className="perm-row">
          <span className="switch-mini"><input type="checkbox" checked={s.on} onChange={e => save({ on: e.target.checked })} /><span /></span>
          <span className="grow"><strong>Use GPS check-in</strong><small>Shows the check-in buttons on every {terms.meeting}, around its booked time.</small></span>
        </label>
        {s.on && <>
          <label className="perm-row">
            <span className="switch-mini"><input type="checkbox" checked={s.required} onChange={e => save({ required: e.target.checked })} /><span /></span>
            <span className="grow"><strong>Required before marking it done</strong><small>Salespeople must check in before they record the outcome. Owners, admins and managers can still close it.</small></span>
          </label>
          <div className="field"><label className="label" htmlFor="gps-radius">Warn when they check in farther than</label>
            <select id="gps-radius" className="select" style={{ maxWidth: 240 }} value={s.radius} onChange={e => save({ radius: Number(e.target.value) })}>
              {RADII.map(([r, l]) => <option key={r} value={r}>{l} from the map pin</option>)}
            </select></div>
        </>}
        <p className="hint" style={{ margin: 0 }}>Location is taken only at the moment someone taps a check-in button: never in the background, and never outside work. The phone asks their permission the first time.
          {terms.places ? ' Add each project’s map location in Inventory, or a map link on a visit, so the distance can be checked.' : ` Add a map link when booking a ${terms.meeting}, so the distance can be checked.`} Phones are usually accurate to 10–100 m; indoors it can be less.</p>
      </div>
    </section>
  );
}
