'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useSession, useToast } from '../../components/ui';
import { setupOf } from '@/lib/industries';
import { REMINDER_HOURS } from '@/lib/realty-kinds';

// Site visit messages (real estate): when the reminder goes out, and which templates to use.
export default function SiteVisitSettings() {
  const toast = useToast();
  const { terms } = setupOf(useSession());
  const homes = Boolean(terms.places);
  const [s, setS] = useState(null);
  const [templates, setTemplates] = useState([]);
  useEffect(() => {
    api('/api/company/realty').then(d => setS(d.settings)).catch(() => setS(false));
    api('/api/templates').then(d => setTemplates(d.templates.filter(t => t.channel !== 'sms'))).catch(() => {});
  }, []);
  if (!s) return null;
  async function save(change) {
    try { const d = await api('/api/company/realty', { method: 'PATCH', body: change }); setS(d.settings); toast('Saved'); } catch (e) { toast(e.message, true); }
  }
  const pick = (key, label) => (
    <div className="field"><label className="label" htmlFor={'rt-' + key}>{label}</label>
      <select id={'rt-' + key} className="select" value={s[key] ?? ''} onChange={e => save({ [key]: e.target.value || null })}>
        <option value="">TAG CRM’s standard message</option>
        {templates.map(t => <option key={t.id} value={t.id}>{t.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}: {t.name}</option>)}
      </select></div>
  );
  return (
    <section className="card settings-card">
      <div className="card-head"><div className="head-ico"><Icon name="calendar" /></div><div><h2>{terms.Meeting} messages</h2>
        <span className="hint">The {terms.person}’s confirmation and reminder, and the reminder to whoever {homes ? 'shows the site' : `takes the ${terms.meeting}`}.</span></div></div>
      <div className="card-pad stack">
        <div className="field"><label className="label" htmlFor="rt-hours">Send the reminder</label>
          <select id="rt-hours" className="select" style={{ maxWidth: 240 }} value={s.reminderHours} onChange={e => save({ reminderHours: Number(e.target.value) })}>
            {REMINDER_HOURS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
          </select></div>
        {pick('confirmTemplateId', 'Confirmation message')}
        {pick('reminderTemplateId', 'Reminder message')}
        <p className="hint" style={{ margin: 0 }}>In your own templates use <code>{'{visit_time}'}</code>{homes && <>, <code>{'{visit_project}'}</code> and <code>{'{visit_pickup}'}</code></>} as well as the usual ones.
          Reminders go out by themselves on WhatsApp only with WhatsApp Business connected and a Meta-approved template; otherwise by email if the {terms.person} has one, and your team gets a phone notification to send it.</p>
      </div>
    </section>
  );
}
