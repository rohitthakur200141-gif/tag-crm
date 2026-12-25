'use client';
import { useEffect, useState } from 'react';
import Icon from '../../components/icons';
import { api, useToast } from '../../components/ui';
import { forgetMessaging } from '../lead-messages';

const INFO = {
  whatsapp: { title: 'WhatsApp Business', icon: 'whatsapp', intro: 'Send templates and receive replies inside TAG CRM, through Meta’s official WhatsApp Business (Cloud) API.',
    outside: 'Needs a Meta Business account that Meta has verified, a phone number added to WhatsApp Business, and templates approved by Meta. Meta charges per conversation.' },
  email: { title: 'Email', icon: 'mail', intro: 'Send emails to leads from your own address through Resend.',
    outside: 'Needs a free Resend account and your domain verified there (a few DNS records). Replies go to your normal inbox.' },
  sms: { title: 'SMS', icon: 'chat', intro: 'Send SMS to leads through MSG91.',
    outside: 'India requires DLT registration (your business, a 6-letter sender ID and each message template) with a telecom operator before any SMS goes out. It takes a few days.' },
  telephony: { title: 'Cloud calling', icon: 'phone', intro: 'Click to call through Exotel or Twilio: your phone rings, then the lead is connected. Duration and recording come back to the lead.',
    outside: 'Needs an Exotel or Twilio account and a virtual number (ExoPhone). Each salesperson adds their mobile number in Profile. Results only come back once TAG CRM is hosted on a public address.' },
};

export default function Channels() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/api/channels').then(setData).catch(() => setData(false)); }, []);
  if (!data) return null;
  return (
    <section className="card settings-card channels-card">
      <div className="card-head"><div className="head-ico"><Icon name="chat" /></div><div><h2>Messaging &amp; calling</h2>
        <span className="hint">Connect your own WhatsApp, email, SMS and calling accounts. Each needs a sign-up outside TAG CRM, noted below.</span></div></div>
      <div className="card-pad stack">
        {!data.publicUrl && <div className="notice info"><Icon name="info" /><div className="grow">This copy runs on your computer (localhost), so WhatsApp replies and call results can’t reach it yet. Sending works; replies start once TAG CRM is hosted.</div></div>}
        {Object.keys(INFO).map(kind => <Channel key={kind} kind={kind} view={data.views[kind]} fields={data.fields[kind]} onSaved={v => { forgetMessaging(); setData(d => ({ ...d, views: { ...d.views, [kind]: v } })); }} />)}
      </div>
    </section>
  );
}

function Channel({ kind, view, fields, onSaved }) {
  const toast = useToast();
  const info = INFO[kind];
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(f => [f.key, f.secret ? '' : view.values[f.key] ?? (f.options ? f.options[0][0] : '')])));
  const [busy, setBusy] = useState('');
  const set = (k, v) => setValues(x => ({ ...x, [k]: v }));
  const provider = values.provider;
  const visible = fields.filter(f => !(kind === 'telephony' && provider === 'twilio' && ['subdomain', 'apiKey'].includes(f.key)));

  async function save(e) {
    e.preventDefault();
    setBusy('save');
    try {
      const r = await api(`/api/channels/${kind}`, { method: 'PUT', body: { values, enabled: true } });
      onSaved(r.view);
      setValues(v => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fields.find(f => f.key === k)?.secret ? '' : x])));
      toast(r.view.connected ? `${info.title} connected` : 'Saved. Fill in the required details to connect.');
    } catch (err) { toast(err.message, true); }
    setBusy('');
  }
  async function test() {
    setBusy('test');
    try { const r = await api(`/api/channels/${kind}/test`, { method: 'POST', body: {} }); toast(r.message); }
    catch (err) { toast(err.message, true); }
    setBusy('');
  }
  async function switchOff() {
    setBusy('off');
    try { const r = await api(`/api/channels/${kind}`, { method: 'PUT', body: { enabled: !view.enabled } }); onSaved(r.view); toast(r.view.enabled ? 'Switched on' : 'Switched off'); }
    catch (err) { toast(err.message, true); }
    setBusy('');
  }

  return (
    <div className={'channel' + (open ? ' open' : '')}>
      <button className="channel-head" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className="ico-wrap"><Icon name={info.icon} /></span>
        <span className="grow"><strong>{info.title}</strong><small>{info.intro}</small></span>
        <span className={'badge ' + (view.connected ? 'ok' : view.saved && !view.enabled ? '' : 'muted')}>{view.connected ? 'Connected' : view.saved && !view.enabled ? 'Off' : 'Not connected'}</span>
      </button>
      {open && (
        <form method="post" className="channel-body" onSubmit={save}>
          <p className="hint" style={{ margin: 0 }}><Icon name="info" size={13} /> {info.outside}</p>
          <div className="form-grid">
            {visible.map(f => (
              <div className="field" key={f.key}>
                <label className="label" htmlFor={`ch-${kind}-${f.key}`}>{f.label}{!f.required && <span className="opt">optional</span>}</label>
                {f.options ? (
                  <select id={`ch-${kind}-${f.key}`} className="select" value={values[f.key]} onChange={e => set(f.key, e.target.value)}>{f.options.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
                ) : (
                  <input id={`ch-${kind}-${f.key}`} className="input" type={f.secret ? 'password' : 'text'} autoComplete="off" value={values[f.key]} onChange={e => set(f.key, e.target.value)}
                    placeholder={f.secret && view.secretsSet[f.key] ? 'Saved. Leave blank to keep it' : ''} />
                )}
                {f.hint && <small className="hint">{f.hint}</small>}
              </div>
            ))}
          </div>
          {view.callbackUrl && (
            <div className="callback-box">
              <span className="label">{kind === 'whatsapp' ? 'Paste these into Meta → WhatsApp → Configuration → Webhook' : 'Results come back to this address (set automatically on each call)'}</span>
              <CopyLine label="Callback URL" value={view.callbackUrl} />
              {kind === 'whatsapp' && <CopyLine label="Verify token" value={view.verifyToken} />}
              {kind === 'whatsapp' && <small className="hint">Then subscribe to the “messages” field.</small>}
            </div>
          )}
          <div className="row" style={{ justifyContent: 'flex-start', marginTop: 4 }}>
            <button className="btn btn-primary" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
            {view.connected && <button type="button" className="btn" disabled={!!busy} onClick={test}>{busy === 'test' ? 'Checking…' : kind === 'email' ? 'Send me a test' : 'Check connection'}</button>}
            {view.saved && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={switchOff}>{view.enabled ? 'Switch off' : 'Switch on'}</button>}
          </div>
        </form>
      )}
    </div>
  );
}

function CopyLine({ label, value }) {
  const toast = useToast();
  return (
    <div className="copy-line">
      <small>{label}</small><code>{value}</code>
      <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(value).then(() => toast(`${label} copied`))}><Icon name="copy" />Copy</button>
    </div>
  );
}
