'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from './icons';
import Robot from './robot';
import { api, leadsOthers, useSession } from './ui';
import { setupOf } from '@/lib/industries';
import { CHAT_BOT } from '@/lib/features';
import { VOICE_STYLES, englishVoices, hasCustomVoice, hasTagVoice, listen, maySpeakNow, playClip, saveVoiceSettings, speak, stopSpeaking, voiceSettings } from './voice';

const CHAT_KEY = 'tag.crm.tagi';
const BRIEFED_KEY = 'tag.crm.briefed'; // + user id: people sharing a computer each get their own plan
const ALERTED_KEY = 'tag.crm.alerted';
const MORNING_KEY = 'tag.crm.morning';
const suggestions = meeting => ['Who do I call today?', 'Who did I miss?', 'Is anyone calling?', 'Remind me to call Rahul at 5 pm', `Book a ${meeting} with Aarav tomorrow 11 am`];

const zoneParams = () => `tzOffset=${new Date().getTimezoneOffset()}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
const todayKey = () => new Date().toLocaleDateString('en-CA');
const alerted = {
  all() { try { return JSON.parse(localStorage.getItem(ALERTED_KEY) || '{}'); } catch { return {}; } },
  has(id) { return Boolean(this.all()[id]); },
  add(id) { const all = this.all(); all[id] = Date.now(); for (const [k, t] of Object.entries(all)) if (Date.now() - t > 2 * 864e5) delete all[k]; localStorage.setItem(ALERTED_KEY, JSON.stringify(all)); },
};

// Ask TAG: the robot assistant on every page. Today view, chat with actions, voice, morning briefing and alerts.
export default function Assistant() {
  const user = useSession();
  const { terms } = setupOf(user);
  const router = useRouter();
  const admin = leadsOthers(user);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('today');
  const [plan, setPlan] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [talking, setTalking] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [morning, setMorning] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scroller = useRef(null);
  const field = useRef(null);
  const stopListening = useRef(null);

  const loadPlan = useCallback(async () => !CHAT_BOT ? null : api('/api/ai/agenda?' + zoneParams()).then(p => { setPlan(p); return p; }).catch(() => null), []);
  const changed = useCallback(() => { loadPlan(); window.dispatchEvent(new Event('tag:changed')); }, [loadPlan]);

  const playBriefing = useCallback(p => {
    if (!p) return;
    localStorage.setItem(`${BRIEFED_KEY}.${user.id}`, todayKey());
    setMorning(false);
    // The company's recorded greeting first (if there is one), then the plan in the robot's voice.
    (async () => {
      if (p.greetingClip && await playClip(p.greetingClip.url, { onState: setTalking }) === 'stopped') return;
      await speak(p.briefing, { onState: setTalking, force: true });
    })();
  }, [user.id]);

  // Daily plan: the first time they open the CRM each day, Today opens and the plan is read out, once. It starts
  // by itself where the browser allows that; otherwise at the first tap or key press.
  useEffect(() => {
    try { setMessages(JSON.parse(sessionStorage.getItem(CHAT_KEY) || '[]')); } catch { /* fresh */ }
    if (!CHAT_BOT) return () => stopSpeaking();
    let cleanup = () => {}, gone = false;
    const begin = () => loadPlan().then(p => {
      if (!p || gone) return;
      cleanup();
      if (localStorage.getItem(`${BRIEFED_KEY}.${user.id}`) === todayKey() || localStorage.getItem(MORNING_KEY) === 'off') return;
      setOpen(true); setTab('today'); setMorning(true);
      let started = false;
      const go = () => { if (started) return; started = true; cleanup(); playBriefing(p); };
      window.addEventListener('pointerdown', go, { once: true });
      window.addEventListener('keydown', go, { once: true });
      cleanup = () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
      maySpeakNow().then(ok => { if (ok && !gone) go(); });
    });
    begin();
    // Left open overnight: the new day's plan is read when they come back to it.
    let day = todayKey();
    const back = () => { if (document.visibilityState === 'visible' && todayKey() !== day) { day = todayKey(); begin(); } };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { gone = true; cleanup(); stopSpeaking(); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [loadPlan, playBriefing, user.id]);

  // Alerts: every minute, anything that just became due pops up and is spoken.
  useEffect(() => {
    let stopped = false;
    async function check() {
      const due = await api('/api/ai/alerts').catch(() => null);
      if (!due || stopped) return;
      const fresh = [
        ...due.reminders.filter(r => !alerted.has('r' + r.id)).map(r => ({ key: 'r' + r.id, kind: 'reminder', id: r.id, leadId: r.leadId, title: 'Reminder', text: r.text, say: `Reminder. ${r.text}.` })),
        ...(due.tasks ?? []).filter(t => !alerted.has('t' + t.id)).map(t => ({ key: 't' + t.id, kind: 'task', id: t.id, leadId: t.leadId, title: 'Task due',
          text: t.title + (t.leadName ? ' · ' + t.leadName : ''), say: `Task due. ${t.title}.` })),
        ...due.callbacks.filter(c => !alerted.has('c' + c.id + c.nextCallAt)).map(c => ({
          key: 'c' + c.id + c.nextCallAt, kind: c.meeting ? 'visit' : 'callback', leadId: c.id,
          title: c.meeting ? `${terms.Meeting} now` : 'Time to call', text: c.name + ' · ' + c.phone,
          say: c.meeting ? `Your ${terms.meeting} with ${c.name} is now.` : `It's time to call ${c.name}.`,
        })),
      ];
      if (!fresh.length) return;
      fresh.forEach(a => alerted.add(a.key));
      setAlerts(list => [...list, ...fresh].slice(-4));
      speak(fresh.map(a => a.say).join(' '), { onState: setTalking });
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        fresh.forEach(a => new Notification(`TAG CRM · ${a.title}`, { body: a.text, icon: '/icon.png', tag: a.key }));
      }
      loadPlan();
    }
    const first = setTimeout(check, 4000);
    const timer = setInterval(check, 60000);
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); };
  }, [loadPlan]);

  useEffect(() => {
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-30)));
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => { if (open && tab === 'chat') setTimeout(() => field.current?.focus(), 150); }, [open, tab]);
  useEffect(() => { if (open) loadPlan(); }, [open, loadPlan]);
  useEffect(() => {
    const onChange = () => loadPlan();
    window.addEventListener('tag:saved', onChange);
    const key = e => {
      if (CHAT_BOT && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); }
      if (e.key === 'Escape') { setOpen(false); stopSpeaking(); }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('tag:saved', onChange); };
  }, [loadPlan]);

  async function send(textValue, spoken = false) {
    const question = (textValue ?? input).trim();
    if (!question || busy) return;
    setTab('chat');
    const next = [...messages, { role: 'user', content: question }];
    setMessages(next); setInput(''); setBusy(true);
    try {
      const data = await api('/api/ai/chat', { method: 'POST', body: {
        messages: next.map(({ role, content }) => ({ role, content })),
        tzOffset: new Date().getTimezoneOffset(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      } });
      setMessages(m => [...m, { role: 'assistant', content: data.reply, leads: data.leads, done: data.actions?.length > 0 }]);
      if (data.actions?.length) changed();
      if (spoken || voiceSettings().replies) speak(data.reply, { onState: setTalking });
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', content: e.message, error: true }]);
    } finally { setBusy(false); }
  }

  function mic() {
    if (hearing) { stopListening.current?.(); return; }
    stopSpeaking();
    let last = '';
    const stop = listen({
      onText: (t, final) => { last = t; setInput(t); if (final) stopListening.current?.(); },
      onEnd: () => { setHearing(false); if (last.trim()) send(last, true); },
    });
    if (!stop) { setMessages(m => [...m, { role: 'assistant', content: 'Voice input works in Chrome, Edge and Safari. Please type instead.', error: true }]); return; }
    stopListening.current = stop;
    setHearing(true);
  }

  function openLead(id) {
    router.push('/?lead=' + id);
    if (window.matchMedia('(max-width: 700px)').matches) setOpen(false);
  }

  async function finishReminder(id, key) {
    await api('/api/reminders/' + id, { method: 'PATCH', body: {} }).catch(() => {});
    if (key) setAlerts(a => a.filter(x => x.key !== key));
    changed();
  }

  async function finishTask(id) {
    await api(`/api/tasks/${id}`, { method: 'PATCH', body: { done: true } }).catch(() => {});
    changed();
  }

  const mood = busy || hearing ? 'thinking' : talking || open ? 'happy' : 'idle';
  const first = user.name.split(' ')[0];
  const urgent = plan ? plan.missed.length + plan.tasks.filter(t => t.late).length + plan.reminders.filter(r => r.late).length : 0;

  return (
    <>
      {alerts.length > 0 && (
        <div className="tag-alerts" role="status" aria-live="polite">
          {alerts.map(a => (
            <div key={a.key} className={'tag-alert rise ' + a.kind}>
              <span className="ic"><Icon name={a.kind === 'reminder' ? 'clock' : a.kind === 'task' ? 'check' : a.kind === 'visit' ? 'calendar' : 'phone'} /></span>
              <div className="grow"><strong>{a.title}</strong><small>{a.text}</small></div>
              {a.leadId && <button className="btn btn-primary btn-sm" onClick={() => { openLead(a.leadId); setAlerts(x => x.filter(y => y.key !== a.key)); }}>Open</button>}
              {a.kind === 'reminder' && <button className="btn btn-sm" onClick={() => finishReminder(a.id, a.key)}>Done</button>}
              {a.kind === 'task' && <button className="btn btn-sm" onClick={() => api(`/api/tasks/${a.id}`, { method: 'PATCH', body: { done: true } }).then(() => setAlerts(x => x.filter(y => y.key !== a.key))).catch(() => {})}>Done</button>}
              <button className="icon-btn dark" onClick={() => setAlerts(x => x.filter(y => y.key !== a.key))} aria-label="Dismiss"><Icon name="x" /></button>
            </div>
          ))}
        </div>
      )}

      {CHAT_BOT && <button className={'tagi-fab' + (open ? ' on' : '') + (talking ? ' talking' : '')} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={open ? 'Close Ask TAG' : 'Ask TAG, your AI assistant'}>
        {open ? <Icon name="x" /> : <Robot className="fab-robot" mood={mood} showRing={false} label="" />}
        {!open && <span className="fab-tip">Ask TAG <kbd>⌘K</kbd></span>}
        {!open && urgent > 0 && <span className="fab-count" aria-label={`${urgent} need attention`}>{urgent}</span>}
      </button>}

      {!open && talking && <button className="btn btn-sm voice-stop" onClick={stopSpeaking}><Icon name="stop" size={14} />Stop voice</button>}

      {CHAT_BOT && open && (
        <section className="tagi-panel" role="dialog" aria-label="Ask TAG, AI assistant">
          <header>
            <span className={'tagi-face' + (talking ? ' talking' : '')}><Robot mood={mood} showRing={false} wave={false} label="" /></span>
            <div className="grow">
              <strong>Ask TAG <span className="ai-badge">AI</span></strong>
              <small>{hearing ? 'Listening…' : busy ? 'Thinking…' : talking ? 'Speaking…' : 'Your calling assistant'}</small>
            </div>
            <button className={'icon-btn' + (settingsOpen ? ' on' : '')} onClick={() => setSettingsOpen(s => !s)} title="Voice and alerts" aria-label="Voice and alert settings"><Icon name="settings" /></button>
            <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close"><Icon name="x" /></button>
          </header>

          <div className="tagi-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'today'} className={tab === 'today' ? 'on' : ''} onClick={() => setTab('today')}><Icon name="calendar" size={15} />Today</button>
            <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><Icon name="chat" size={15} />Ask</button>
          </div>

          <div className={'voice-bar' + (talking ? ' on' : '')}>
            <span>{talking ? 'Speaking…' : morning ? `Good ${greeting()}, ${first}! Press Start to hear today’s plan.` : 'Hear today’s plan'}</span>
            {talking
              ? <button className="btn btn-sm stop" onClick={stopSpeaking}><Icon name="stop" size={14} />Stop voice</button>
              : <button className="btn btn-primary btn-sm" disabled={!plan} onClick={() => playBriefing(plan)}><Icon name="play" size={14} />Start voice</button>}
          </div>

          {settingsOpen && <VoiceSettings onClose={() => setSettingsOpen(false)} />}

          {tab === 'today' ? (
            <div className="tagi-body today">
              {!plan ? <span className="spinner" style={{ color: 'var(--brand)', margin: '30px auto' }} /> : <Today plan={plan} admin={admin} openLead={openLead} finishReminder={finishReminder} finishTask={finishTask} ask={send} />}
            </div>
          ) : (
            <>
              <div className="tagi-body" ref={scroller}>
                <div className="msg bot"><p>Hi {first}! I’m Ask TAG. I can plan your calls, set reminders and callbacks, book {terms.meetings} and tell you who’s calling. Type or tap the mic.</p></div>
                {messages.map((m, i) => (
                  <div key={i} className={'msg ' + (m.role === 'user' ? 'me' : 'bot') + (m.error ? ' err' : '') + (m.done ? ' done' : '')}>
                    {m.done && <span className="done-tag"><Icon name="check" size={12} />Done</span>}
                    <p>{m.content}</p>
                    {m.leads?.length > 0 && (
                      <div className="msg-leads">
                        {m.leads.map(l => (
                          <button key={l.id} onClick={() => openLead(l.id)}>
                            {l.score != null && <span className="sc">{l.score}</span>}<span className="nm">{l.name}{l.why && <small>{l.why}</small>}</span><Icon name="arrow" size={14} />
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === 'assistant' && !m.error && <button className="say-again" onClick={() => speak(m.content, { onState: setTalking, force: true })} aria-label="Read this aloud" title="Read aloud"><Icon name="speaker" size={13} /></button>}
                  </div>
                ))}
                {busy && <div className="msg bot typing"><span /><span /><span /></div>}
              </div>
              {messages.length === 0 && (
                <div className="tagi-suggest">{suggestions(terms.meeting).map(s => <button key={s} className="chip t-violet" onClick={() => send(s)}>{s}</button>)}</div>
              )}
              <form method="post" className="tagi-input" onSubmit={e => { e.preventDefault(); send(); }}>
                <button type="button" className={'btn mic' + (hearing ? ' on' : '')} onClick={mic} aria-label={hearing ? 'Stop listening' : 'Speak to Ask TAG'} title="Speak"><Icon name="mic" /></button>
                <input ref={field} className="input" value={input} onChange={e => setInput(e.target.value)} placeholder={hearing ? 'Listening…' : 'Ask or tell me what to do…'} aria-label="Message Ask TAG" maxLength={2000} />
                <button className="btn btn-primary" disabled={busy || !input.trim()} aria-label="Send"><Icon name="arrow" /></button>
              </form>
            </>
          )}
        </section>
      )}
    </>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

function LeadLine({ l, openLead, tone }) {
  return (
    <button className={'day-row ' + (tone || '')} onClick={() => openLead(l.id)}>
      <span className="t">{l.when ? l.when.replace(/^today at /, '').replace(/^yesterday at /, 'Yest. ') : l.score}</span>
      <span className="nm">{l.name}<small>{l.status}{l.lastNote ? ' · ' + l.lastNote : ''}</small></span>
      <Icon name="arrow" size={14} />
    </button>
  );
}

function Today({ plan, admin, openLead, finishReminder, finishTask, ask }) {
  const calls = plan.today.filter(l => !l.meeting);
  return (
    <>
      <div className="day-stats">
        <div><b>{calls.length}</b><small>To call</small></div>
        <div className={plan.missed.length ? 'bad' : ''}><b>{plan.missed.length}</b><small>Missed</small></div>
        <div><b>{plan.visits.length}</b><small>Visits</small></div>
        <div className={plan.tasks.some(t => t.late) ? 'bad' : ''}><b>{plan.tasks.length}</b><small>Tasks</small></div>
        <div><b>{plan.callsDoneToday}</b><small>Done</small></div>
      </div>

      {plan.focus.length > 0 && <Section title="Start here" hint="Picked by Ask TAG" icon="spark">{plan.focus.map((l, i) => (
        <button key={l.id} className="day-row" onClick={() => openLead(l.id)}>
          <span className="t">{i + 1}</span><span className="nm">{l.name}<small>{l.reason.charAt(0).toUpperCase() + l.reason.slice(1)}</small></span><Icon name="arrow" size={14} />
        </button>
      ))}</Section>}
      {plan.missed.length > 0 && <Section title="Missed callbacks" hint="Call these first" icon="alert" tone="bad">{plan.missed.slice(0, 8).map(l => <LeadLine key={l.id} l={l} openLead={openLead} tone="bad" />)}</Section>}
      <Section title="To call today" icon="phone" empty="No callbacks scheduled for the rest of today.">{calls.slice(0, 12).map(l => <LeadLine key={l.id} l={l} openLead={openLead} />)}</Section>
      {plan.visits.length > 0 && <Section title={plan.meetingsWord ? plan.meetingsWord.charAt(0).toUpperCase() + plan.meetingsWord.slice(1) : 'Site visits'} icon="calendar">{plan.visits.map(l => <LeadLine key={l.id} l={l} openLead={openLead} tone="visit" />)}</Section>}
      {plan.tasks.length > 0 && <Section title="Tasks today" icon="check">{plan.tasks.slice(0, 12).map(t => (
        <div key={t.id} className={'day-row rem' + (t.late ? ' bad' : '')}>
          <span className="t">{t.late ? 'Overdue' : t.when.replace(/^today at /, '')}</span>
          <span className="nm">{t.title}{t.leadName && <small>{t.leadName}</small>}</span>
          <button className="tick" onClick={() => finishTask(t.id)} aria-label={'Mark done: ' + t.title} title="Done"><Icon name="check" size={14} /></button>
        </div>
      ))}</Section>}
      <Section title="Reminders" icon="clock" empty="No reminders. Ask me: “Remind me to call Rahul at 5 pm”.">
        {plan.reminders.map(r => (
          <div key={r.id} className={'day-row rem' + (r.late ? ' bad' : '')}>
            <span className="t">{r.when.replace(/^today at /, '')}</span>
            <span className="nm">{r.text}{r.leadName && <small>{r.leadName}</small>}</span>
            <button className="tick" onClick={() => finishReminder(r.id)} aria-label={'Mark done: ' + r.text} title="Done"><Icon name="check" size={14} /></button>
          </div>
        ))}
      </Section>
      {plan.freshCount > 0 && <Section title={`New leads (${plan.freshCount})`} hint="Best first" icon="spark">{plan.fresh.slice(0, 5).map(l => <LeadLine key={l.id} l={{ ...l, when: null }} openLead={openLead} />)}</Section>}
      {admin && plan.team && (
        <Section title="Team today" icon="users">
          {plan.team.map(m => (
            <div key={m.id} className="day-row member">
              <span className={'live ' + (m.active ? 'on' : m.calls ? 'idle' : 'off')} title={m.active ? 'Calling now' : 'Not calling'} />
              <span className="nm">{m.name}<small>{m.active ? 'Calling now' : m.idleMinutes === null ? 'No calls yet' : `Last call ${m.idleMinutes < 60 ? m.idleMinutes + ' min' : Math.round(m.idleMinutes / 60) + ' h'} ago`}{m.missed ? ` · ${m.missed} missed` : ''}</small></span>
              <span className="n"><b>{m.calls}</b> calls</span>
            </div>
          ))}
        </Section>
      )}
      <div className="day-ask">
        {['Who did I miss?', 'Is anyone calling?', 'Remind me to call back in 1 hour'].map(s => <button key={s} className="chip t-violet" onClick={() => ask(s)}>{s}</button>)}
      </div>
      {plan.tickets?.open > 0 && <Section title="Support" icon="chat">{[<a key="tickets" className="day-row" href="/tickets"><span className="t">{plan.tickets.open}</span><span className="nm">{plan.tickets.open === 1 ? 'Ticket' : 'Tickets'} waiting for you{plan.tickets.urgent ? <small>{plan.tickets.urgent} urgent</small> : null}</span><Icon name="arrow" size={14} /></a>]}</Section>}
    </>
  );
}

function Section({ title, hint, icon, tone, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className={'day-sec ' + (tone || '')}>
      <div className="day-head"><Icon name={icon} size={14} /><strong>{title}</strong>{hint && <span>{hint}</span>}</div>
      {has ? children : <p className="hint">{empty}</p>}
    </div>
  );
}

function VoiceSettings({ onClose }) {
  const [s, setS] = useState(voiceSettings);
  const [voices, setVoices] = useState([]);
  const [custom, setCustom] = useState(false);
  const [tag, setTag] = useState(false);
  const [perm, setPerm] = useState('unsupported');
  const [morningOn, setMorningOn] = useState(true);
  useEffect(() => {
    const load = () => setVoices(englishVoices());
    load();
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.onvoiceschanged = load;
    hasCustomVoice().then(setCustom);
    hasTagVoice().then(setTag);
    setMorningOn(localStorage.getItem(MORNING_KEY) !== 'off');
    if (typeof Notification !== 'undefined') setPerm(Notification.permission);
  }, []);
  const update = next => { const all = { ...s, ...next }; setS(all); saveVoiceSettings(all); };

  return (
    <div className="voice-settings rise">
      <div className="row"><strong>Voice and alerts</strong><button className="icon-btn dark" onClick={onClose} aria-label="Close settings"><Icon name="x" /></button></div>
      <label className="switch"><input type="checkbox" checked={s.on} onChange={e => update({ on: e.target.checked })} /> Speak reminders and alerts</label>
      <label className="switch"><input type="checkbox" checked={Boolean(s.replies)} onChange={e => update({ replies: e.target.checked })} /> Read every answer aloud</label>
      <label className="switch"><input type="checkbox" checked={morningOn} onChange={e => { setMorningOn(e.target.checked); localStorage.setItem(MORNING_KEY, e.target.checked ? 'on' : 'off'); }} /> Read out my plan once a day, when I first open the CRM</label>
      {custom ? (
        <p className="hint">Using your own custom voice.</p>
      ) : (
        <>
          <label className="label" htmlFor="voice-pick">Voice</label>
          <select id="voice-pick" className="select" value={s.picked ? s.voice : ''} onChange={e => update({ voice: e.target.value, picked: true })}>
            <option value="">{tag ? 'TAG’s own voice' : `Best available (${voices[0]?.name ?? 'browser default'})`}</option>
            {voices.map(v => <option key={v.voiceURI} value={v.name}>{v.name} · {v.lang}</option>)}
          </select>
        </>
      )}
      <span className="label">Voice style</span>
      <div className="segmented small voice-style" role="radiogroup" aria-label="Voice style">
        {VOICE_STYLES.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={(s.style ?? 'normal') === id} className={(s.style ?? 'normal') === id ? 'on' : ''}
            onClick={() => { update({ style: id }); speak(id === 'robot' ? 'Deep robot voice on. I am Ask TAG.' : 'Natural voice on.', { force: true }); }}>
            {id === 'robot' && <Icon name="bolt" size={13} />}{label}
          </button>
        ))}
      </div>
      {s.style === 'robot' && <p className="hint" style={{ margin: 0 }}>{custom || (tag && !(s.picked && s.voice)) ? 'This voice and recorded greetings get the full robot effect.' : 'Recorded greetings get the full robot effect (deep, metallic, echo). The built-in voice speaks deeper and slower.'}</p>}
      <label className="label" htmlFor="voice-rate">Speed</label>
      <input id="voice-rate" type="range" min="0.8" max="1.3" step="0.05" style={{ '--at': ((s.rate - 0.8) / 0.5) * 100 + '%' }} value={s.rate} onChange={e => update({ rate: Number(e.target.value) })} />
      <div className="row">
        <button className="btn btn-sm" onClick={() => speak('Hello! I am Ask TAG. Your first call today is at eleven.', { force: true })}><Icon name="speaker" />Test voice</button>
        {perm === 'default' && <button className="btn btn-sm" onClick={() => Notification.requestPermission().then(setPerm)}><Icon name="bell" />Allow desktop alerts</button>}
        {perm === 'granted' && <span className="hint">Desktop alerts on</span>}
      </div>
    </div>
  );
}
