'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from '../../components/icons';
import { Empty, Modal, api, isAdmin, relativeTime, useSession, useToast } from '../../components/ui';
import { FORM_BASICS, PORTALS, SOURCE_KINDS } from '@/lib/sources';
import { setupOf } from '@/lib/industries';
import { PLAN_NAMES } from '@/lib/plans';

// Lead sources: everywhere leads come in from by themselves, plus who gets them and who is told.
export default function Sources() {
  const user = useSession();
  const admin = isAdmin(user);
  const router = useRouter();
  const search = useSearchParams();
  const openId = search.get('open');
  const app = search.get('app'); // from the menu, such as ?app=facebook
  const [sources, setSources] = useState(null);
  const [team, setTeam] = useState([]);
  const [adding, setAdding] = useState(false);
  const teamOn = user.access.features.team;

  const load = useCallback(() => api('/api/sources').then(d => setSources(d.sources)).catch(() => setSources(s => s ?? [])), []);
  useEffect(() => { if (admin) load(); }, [admin, load]);
  useEffect(() => { if (admin) api('/api/team').then(d => setTeam(d.team)).catch(() => {}); }, [admin]);
  const open = id => router.push(id ? `/sources?open=${id}` : '/sources', { scroll: false });

  // "Facebook & Instagram" in the menu: the connection they already have, or the list to pick it from.
  useEffect(() => {
    if (!app || !sources) return;
    const saved = sources.find(s => s.kind === app);
    if (saved) router.replace(`/sources?open=${saved.id}`, { scroll: false });
    else if (user.access.active) setAdding(true);
  }, [app, sources, router, user.access.active]);

  if (!admin) return <Empty icon="lock" title="Only for owners and admins">Ask your account owner to connect lead sources.</Empty>;
  if (sources === null) return <div className="card card-pad"><span className="spinner" style={{ color: 'var(--brand)' }} /> Loading lead sources…</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Leads in</div>
          <h1>Lead sources</h1>
          <p>Connect your website, ads and portals once. New enquiries land in the call queue within seconds, go to the right person, and nobody types them in.</p>
        </div>
        <button className="btn btn-primary" disabled={!user.access.active} onClick={() => setAdding(true)}><Icon name="plus" />Connect a source</button>
      </div>

      {sources.length === 0 ? (
        <div className="card"><Empty icon="bolt" title="Nothing connected yet" action={user.access.active && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />Connect a source</button>}>
          Start with a website form: you get a link you can share on WhatsApp or Instagram today, and code for your website.
        </Empty></div>
      ) : (
        <div className="source-grid">
          {sources.map(s => (
            <button key={s.id} className={'card source-card' + (s.enabled ? '' : ' off')} onClick={() => open(s.id)}>
              <span className="head-ico"><Icon name={SOURCE_KINDS[s.kind]?.icon ?? 'bolt'} /></span>
              <span className="grow">
                <strong>{s.name}</strong>
                <span className="hint">{s.kind === 'portal' ? `Portal · ${s.source}` : SOURCE_KINDS[s.kind]?.label}{s.assignName ? ` · to ${s.assignName}` : ''}</span>
              </span>
              <span className="source-stats">
                <b>{s.received}</b><span className="hint">{s.lastAt ? `last ${relativeTime(s.lastAt)}` : 'none yet'}</span>
                {!s.enabled ? <span className="badge">Off</span> : s.errors > 0 && <span className="badge badge-red">{s.errors} problem{s.errors === 1 ? '' : 's'}</span>}
              </span>
            </button>
          ))}
        </div>
      )}

      <AutoAssign team={team} teamOn={teamOn} fields={setupOf(user).fields} />
      <Webhooks canWork={user.access.active} />

      {adding && <AddSource first={app} onClose={() => { setAdding(false); if (app) open(null); }} onAdded={s => { setAdding(false); load(); open(s.id); }} />}
      {openId && <SourceView id={openId} team={team} teamOn={teamOn} onClose={() => open(null)} onChanged={load} />}
    </>
  );
}

function AddSource({ first, onClose, onAdded }) {
  const toast = useToast();
  const [busy, setBusy] = useState(null);
  const [portal, setPortal] = useState(null);
  const groups = useMemo(() => Object.entries(SOURCE_KINDS).reduce((g, [id, k]) => ((g[k.group] ??= []).push({ id, ...k }), g), {}), []);
  async function add(kind, extra = {}) {
    setBusy(kind);
    try { const { source } = await api('/api/sources', { method: 'POST', body: { kind, ...extra } }); onAdded(source); }
    catch (e) { toast(e.message, 'error'); setBusy(null); }
  }
  if (portal) return (
    <Modal title="Which portal?" onClose={onClose}>
      <div className="kind-grid">{PORTALS.map(p => <button key={p} className="kind-btn" disabled={busy} onClick={() => add('portal', { portal: p })}><strong>{p}</strong></button>)}</div>
      <div className="modal-actions"><button className="btn btn-ghost" onClick={() => setPortal(false)}>Back</button></div>
    </Modal>
  );
  return (
    <Modal title="Connect a lead source" onClose={onClose} wide>
      {Object.entries(groups).map(([group, kinds]) => (
        <div key={group} className="kind-group">
          <div className="nav-label">{group}</div>
          <div className="kind-grid">
            {kinds.map(k => (
              <button key={k.id} className={'kind-btn' + (k.id === first ? ' first' : '')} disabled={Boolean(busy)} onClick={() => k.id === 'portal' ? setPortal(true) : add(k.id)}>
                <span className="head-ico"><Icon name={k.icon} /></span>
                <span><strong>{k.label}</strong><span className="hint">{k.blurb}</span></span>
                {busy === k.id && <span className="spinner" />}
              </button>
            ))}
          </div>
        </div>
      ))}
    </Modal>
  );
}

function Copy({ value, label = 'Copy', block }) {
  const toast = useToast();
  const copy = () => navigator.clipboard.writeText(value).then(() => toast('Copied'), () => toast('Select it and copy by hand', 'error'));
  return block ? (
    <div className="copy-block"><pre>{value}</pre><button className="btn btn-sm" onClick={copy}><Icon name="copy" />{label}</button></div>
  ) : (
    <div className="copy-line"><input className="input" readOnly value={value} onFocus={e => e.target.select()} /><button className="btn btn-sm" onClick={copy}><Icon name="copy" />{label}</button></div>
  );
}

function SourceView({ id, team, teamOn, onClose, onChanged }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('setup');
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api(`/api/sources/${id}`).then(setData).catch(e => { toast(e.message, 'error'); onClose(); }), [id, toast, onClose]);
  useEffect(() => { load(); }, [load]);
  async function save(body, ok = 'Saved') {
    try { const { source } = await api(`/api/sources/${id}`, { method: 'PATCH', body }); setData(d => ({ ...d, source })); onChanged(); toast(ok); return true; }
    catch (e) { toast(e.message, 'error'); return false; }
  }
  async function remove() {
    try { await api(`/api/sources/${id}`, { method: 'DELETE' }); toast('Lead source removed'); onChanged(); onClose(); }
    catch (e) { toast(e.message, 'error'); }
  }
  if (!data) return <Modal title="Lead source" onClose={onClose}><span className="spinner" style={{ color: 'var(--brand)' }} /></Modal>;
  const s = data.source;
  return (
    <Modal title={s.name} onClose={onClose} wide>
      <div className="segmented small" role="tablist">
        {[['setup', 'How to connect'], ['options', 'Options'], ['log', `Recent (${data.log.length})`]].map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="source-body">
        {tab === 'setup' && <Guide s={s} save={save} />}
        {tab === 'options' && <Options s={s} team={team} teamOn={teamOn} save={save} />}
        {tab === 'log' && <Log log={data.log} reload={load} />}
      </div>
      <div className="modal-actions">
        {confirm ? (
          <><span className="hint grow">Remove this source? Leads it already brought stay.</span><button className="btn btn-ghost" onClick={() => setConfirm(false)}>Keep</button><button className="btn btn-danger" onClick={remove}>Remove</button></>
        ) : (
          <><button className="btn btn-ghost danger-text" onClick={() => setConfirm(true)}><Icon name="trash" />Remove</button><span className="grow" /><button className="btn" onClick={onClose}>Done</button></>
        )}
      </div>
    </Modal>
  );
}

function Step({ n, children }) { return <div className="guide-step"><span>{n}</span><div>{children}</div></div>; }

function SecretInput({ s, name, label, save }) {
  const [value, setValue] = useState('');
  const saved = s.secrets[name];
  return (
    <div className="field">
      <label className="label">{label} {saved && <span className="badge badge-green">Saved</span>}</label>
      <div className="copy-line">
        <input className="input" type="password" autoComplete="off" value={value} onChange={e => setValue(e.target.value)} placeholder={saved ? 'Saved. Paste a new one to replace it' : 'Paste it here'} />
        <button className="btn btn-sm" disabled={!value.trim()} onClick={async () => (await save({ secrets: { [name]: value.trim() } })) && setValue('')}>Save</button>
      </div>
    </div>
  );
}

function sheetsScript(url) {
  return `// TAG CRM: sends new rows of this sheet to your call queue.
const TAG_URL = '${url}';

function sendNewRows() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const props = PropertiesService.getScriptProperties();
  const sent = Number(props.getProperty('sentUpTo') || 1);   // row 1 is the heading
  const last = Math.min(sheet.getLastRow(), sent + 500);
  if (last <= sent) return;
  const head = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const rows = sheet.getRange(sent + 1, 1, last - sent, head.length).getDisplayValues();
  const leads = rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  const res = UrlFetchApp.fetch(TAG_URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ leads }), muteHttpExceptions: true });
  if (res.getResponseCode() < 500) props.setProperty('sentUpTo', String(last));
}`;
}

function Guide({ s, save }) {
  const url = s.url;
  switch (s.kind) {
    case 'website': return <WebsiteGuide s={s} save={save} />;
    case 'facebook': return (
      <div className="stack">
        <p className="hint">Facebook and Instagram lead ads send each new lead here the moment someone fills the form. This needs a free Meta developer app, which takes about 15 minutes once. If that sounds like too much, connect a “Zapier, Make or Pabbly” source instead and pick Facebook Lead Ads there.</p>
        <Step n="1">At <b>developers.facebook.com</b>, create an app (type “Business”) and add the <b>Webhooks</b> product. Choose <b>Page</b>, then <b>Subscribe to this object</b>:
          <Copy value={url} label="Copy callback URL" />
          <span className="hint">Verify token:</span><Copy value={s.secrets.verifyToken} />
          Then subscribe to the <b>leadgen</b> field.</Step>
        <Step n="2">In the Graph API Explorer, get a <b>Page access token</b> for your page with the <b>leads_retrieval</b> and <b>pages_manage_metadata</b> permissions (make it long-lived), and paste it here. TAG CRM uses it only to read each new lead.
          <SecretInput s={s} name="pageToken" label="Page access token" save={save} /></Step>
        <Step n="3">Paste your app secret (App settings → Basic) so TAG CRM can check deliveries really come from Facebook.
          <SecretInput s={s} name="appSecret" label="App secret" save={save} /></Step>
        <Step n="4">Send a test lead with Meta’s <b>Lead Ads Testing Tool</b>. It should show under <b>Recent</b> within seconds.</Step>
      </div>
    );
    case 'google': return (
      <div className="stack">
        <p className="hint">Leads from Google Ads lead form assets arrive here as soon as they’re submitted.</p>
        <Step n="1">In Google Ads, open your lead form asset and go to <b>Lead delivery → Webhook integration</b>. Paste:
          <Copy value={url} label="Copy webhook URL" />
          <span className="hint">Key:</span><Copy value={s.secrets.googleKey} /></Step>
        <Step n="2">Click <b>Send test data</b>. A lead tagged “Test” should show under <b>Recent</b>. You can delete it.</Step>
      </div>
    );
    case 'indiamart': return (
      <div className="stack">
        <p className="hint">Two ways: IndiaMART pushes each enquiry to you (best), or TAG CRM fetches the last day’s enquiries when you click a button.</p>
        <Step n="1"><b>Push:</b> in your IndiaMART seller panel, open <b>Lead Manager → CRM integration → Push API</b> (or ask your IndiaMART account manager) and give this address:
          <Copy value={url} /></Step>
        <Step n="2"><b>Or fetch:</b> generate your <b>CRM key</b> in the same place and paste it here.
          <SecretInput s={s} name="crmKey" label="CRM key" save={save} />
          {s.secrets.crmKey && <FetchNow id={s.id} />}</Step>
      </div>
    );
    case 'justdial': return (
      <div className="stack">
        <p className="hint">JustDial pushes enquiries from your listing to a web address you give them.</p>
        <Step n="1">Send this address to your JustDial account manager and ask them to turn on <b>lead push (API)</b> for your listing:
          <Copy value={url} /></Step>
        <Step n="2">When they send a test lead, it shows under <b>Recent</b>.</Step>
      </div>
    );
    case 'portal': return (
      <div className="stack">
        <p className="hint">Portals like 99acres, MagicBricks and Housing.com can send leads straight to a CRM. It’s usually switched on by your portal account manager.</p>
        <Step n="1">Email your <b>{s.source}</b> account manager: “Please push our leads to our CRM at this address, as JSON or form fields (name, phone, email, project, message).”
          <Copy value={url} /></Step>
        <Step n="2">If they can only email you leads, set up a free Zapier <b>Email Parser</b> and send each parsed lead to this same address.</Step>
        <Step n="3">Each lead gets the label “{s.source}”, so you can see which portal pays off in All leads.</Step>
      </div>
    );
    case 'zapier': return (
      <div className="stack">
        <p className="hint">Connect almost any app: Typeform, Wix, Shopify, Calendly, Facebook Lead Ads, Instagram, LinkedIn Lead Gen Forms, Tally, Jotform… Keep the API key private, like a password.</p>
        <span className="hint">URL:</span><Copy value={s.keyUrl} label="Copy URL" />
        <span className="hint">API key:</span><Copy value={s.apiKey} label="Copy key" />
        <Step n="1"><b>Make:</b> after your trigger (for example “Facebook Lead Ads → Watch leads”), add <b>HTTP → Make an API Key Auth request</b>. Create a keychain: paste the <b>API key</b>, placement <b>In the header</b>, name <code>X-API-Key</code>. Then URL as above, method <b>POST</b>, body type <b>Raw</b>, content type <b>JSON</b>.</Step>
        <Step n="2"><b>Zapier or Pabbly:</b> use <b>Webhooks → POST</b> (Pabbly: <b>API by Pabbly</b>) to the URL above, with a header <code>X-API-Key</code> set to the key. If a tool has no place for headers, use this address instead, which has the key built in:
          <Copy value={url} /></Step>
        <Step n="3">Send fields named <code>name</code>, <code>phone</code> and <code>email</code>, for example <code>{'{"name": "…", "phone": "…", "email": "…"}'}</code>. Any other field you add (city, budget, course…) is kept on the lead, and fills your custom fields when the name matches.</Step>
        <Step n="4">Run it once. The lead shows under <b>Recent</b> within seconds. If the key leaks, use <b>Options → New address and API key</b>: it makes a new key and the old one stops working.</Step>
      </div>
    );
    case 'sheets': return (
      <div className="stack">
        <p className="hint">Every new row in your Google Sheet (including answers from a Google Form linked to it) becomes a lead. Row 1 must be headings like Name, Phone, Email, City.</p>
        <Step n="1">In the sheet, open <b>Extensions → Apps Script</b>, delete what’s there and paste this:
          <Copy value={sheetsScript(url)} label="Copy script" block /></Step>
        <Step n="2">Click <b>Save</b>, then <b>Run</b> once and allow it. Rows already in the sheet are sent too.</Step>
        <Step n="3">Open <b>Triggers</b> (the clock icon) → <b>Add trigger</b> → function <code>sendNewRows</code>, <b>Time-driven</b>, every <b>5 minutes</b>. For a Google Form you can choose <b>On form submit</b> instead, for instant leads.</Step>
      </div>
    );
    default: return (
      <div className="stack">
        <p className="hint">For your developer. The address itself is the key: keep it private, and use <b>Options → New address and API key</b> if it leaks. Or send to <code>{s.keyUrl}</code> with the key in an <code>X-API-Key</code> header (or <code>Authorization: Bearer</code>).</p>
        <Copy value={url} />
        <span className="hint">API key:</span><Copy value={s.apiKey} label="Copy key" />
        <Copy block label="Copy example" value={`curl -X POST '${url}' \\
  -H 'Content-Type: application/json' \\
  -d '{"name":"Priya Sharma","phone":"+91 98765 43210","email":"priya@example.com","City":"Pune","Budget":"80 lakh"}'`} />
        <ul className="plain-list">
          <li>Send JSON or form fields. <code>name</code> and <code>phone</code> are needed; <code>email</code>, <code>company</code>, <code>job_title</code> and anything else is kept on the lead.</li>
          <li>Send up to 500 at once as <code>{'{"leads": [ … ]}'}</code>.</li>
          <li>The answer is <code>{'{"ok":true,"added":1,"duplicates":0,"result":"added","leadId":"…"}'}</code>. A phone number that’s already a lead is not added twice; that lead is moved up for a callback instead.</li>
          <li>To have TAG CRM call <i>your</i> system when things happen, add a webhook below the sources list.</li>
        </ul>
      </div>
    );
  }
}

function FetchNow({ id }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return <button className="btn btn-sm" disabled={busy} onClick={async () => {
    setBusy(true);
    try { const r = await api(`/api/sources/${id}/fetch`, { method: 'POST' }); toast(r.message ?? `${r.added} new lead${r.added === 1 ? '' : 's'}${r.duplicates ? `, ${r.duplicates} already there` : ''}`); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }}>{busy ? <span className="spinner" /> : <Icon name="download" />}Fetch now</button>;
}

function WebsiteGuide({ s, save }) {
  const user = useSession();
  const custom = setupOf(user).fields.map(f => f.label);
  const [form, setForm] = useState({ title: '', intro: '', button: '', thanks: '', fields: [], emailRequired: false, ...s.settings });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const toggle = label => set('fields', form.fields.includes(label) ? form.fields.filter(x => x !== label) : [...form.fields, label]);
  const iframe = `<iframe src="${s.formUrl}?embed=1" style="width:100%;max-width:480px;height:${520 + form.fields.length * 70}px;border:0" title="${form.title}"></iframe>`;
  const html = `<form action="${s.url}" method="post">
  <input name="name" placeholder="Your name" required>
  <input name="phone" type="tel" placeholder="Phone number" required>
${form.fields.map(f => f === 'Message' ? `  <textarea name="Message" placeholder="Message"></textarea>` : `  <input name="${f === 'Email' ? 'email' : f}" placeholder="${f}">`).join('\n')}
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">
  <button>${form.button || 'Send'}</button>
</form>`;
  return (
    <div className="stack">
      <Step n="1">Share this link anywhere: WhatsApp, Instagram bio, Google Business profile, a QR code at your site office.
        <Copy value={s.formUrl} />
        <a className="btn btn-sm" href={s.formUrl} target="_blank" rel="noreferrer"><Icon name="eye" />Open the form</a></Step>
      <Step n="2">Or put it on your website: paste this where the form should appear.
        <Copy value={iframe} label="Copy embed code" block />
        <details className="hint"><summary>Using your own form design instead?</summary><Copy value={html} label="Copy HTML" block /></details></Step>
      <div className="form-editor">
        <div className="nav-label">What the form says</div>
        <div className="form-grid">
          <label className="field"><span className="label">Heading</span><input className="input" value={form.title} maxLength={80} onChange={e => set('title', e.target.value)} /></label>
          <label className="field"><span className="label">Button</span><input className="input" value={form.button} maxLength={30} onChange={e => set('button', e.target.value)} /></label>
          <label className="field full"><span className="label">Line under the heading</span><input className="input" value={form.intro} maxLength={300} onChange={e => set('intro', e.target.value)} /></label>
          <label className="field full"><span className="label">Thank-you message</span><input className="input" value={form.thanks} maxLength={200} onChange={e => set('thanks', e.target.value)} /></label>
        </div>
        <div className="label">Ask for (name and phone are always asked)</div>
        <div className="check-chips">
          {[...FORM_BASICS, ...custom.filter(c => !FORM_BASICS.includes(c))].map(f => (
            <label key={f} className={'check-chip' + (form.fields.includes(f) ? ' on' : '')}><input type="checkbox" checked={form.fields.includes(f)} onChange={() => toggle(f)} />{f}</label>
          ))}
        </div>
        {form.fields.includes('Email') && <label className="check-line"><input type="checkbox" checked={form.emailRequired} onChange={e => set('emailRequired', e.target.checked)} />Email must be filled</label>}
        <div className="row-gap"><span className="grow" /><button className="btn btn-primary btn-sm" onClick={() => save({ settings: form }, 'Form saved')}>Save form</button></div>
      </div>
    </div>
  );
}

function Options({ s, team, teamOn, save }) {
  const [form, setForm] = useState({ name: s.name, source: s.source ?? '', tags: (s.tags ?? []).join(', '), assignTo: s.assignTo ?? '' });
  const [rotate, setRotate] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  return (
    <div className="stack">
      <label className="check-line big"><input type="checkbox" checked={s.enabled} onChange={e => save({ enabled: e.target.checked }, e.target.checked ? 'Switched on' : 'Switched off')} />
        <span><b>Taking leads</b><span className="hint">When off, leads sent here are refused, and the sender is told so.</span></span></label>
      <div className="form-grid">
        <label className="field"><span className="label">Name in TAG CRM</span><input className="input" value={form.name} maxLength={80} onChange={e => set('name', e.target.value)} /></label>
        <label className="field"><span className="label">Source label on each lead</span><input className="input" value={form.source} maxLength={60} onChange={e => set('source', e.target.value)} /></label>
        <label className="field"><span className="label">Tags to add (comma between)</span><input className="input" value={form.tags} onChange={e => set('tags', e.target.value)} placeholder="e.g. Hot, Diwali offer" /></label>
        <label className="field"><span className="label">Give these leads to</span>
          <select className="select" value={form.assignTo} disabled={!teamOn} onChange={e => set('assignTo', e.target.value)}>
            <option value="">Use the auto-assign rules</option>
            {team.map(m => <option key={m.id} value={m.id}>Always {m.name}</option>)}
          </select>
          {!teamOn && <span className="hint">Sharing leads among a team is on the {PLAN_NAMES.team} plan. Until then they go to the account owner.</span>}
        </label>
      </div>
      <div className="row-gap"><span className="grow" />
        <button className="btn btn-primary btn-sm" onClick={() => save({ name: form.name, source: form.source, tags: form.tags.split(',').map(t => t.trim()).filter(Boolean), ...(teamOn ? { assignTo: form.assignTo || null } : {}) })}>Save</button></div>
      <div className="notice warn">
        <div className="grow"><b>New address and API key</b><br /><span className="hint">If the address or key got into the wrong hands, make new ones. The old ones stop working at once, so update them everywhere you pasted them.</span></div>
        {rotate ? <><button className="btn btn-sm btn-ghost" onClick={() => setRotate(false)}>Cancel</button><button className="btn btn-sm btn-danger" onClick={async () => { await save({ newAddress: true }, 'New address made'); setRotate(false); }}>Make new address</button></>
          : <button className="btn btn-sm" onClick={() => setRotate(true)}>New address…</button>}
      </div>
    </div>
  );
}

const OUTCOMES = { added: ['New lead', 'badge-green'], duplicate: ['Already a lead', 'badge-amber'], invalid: ['Skipped', 'badge-red'], error: ['Problem', 'badge-red'] };
function Log({ log, reload }) {
  if (!log.length) return <Empty icon="clock" title="Nothing yet">Leads that arrive here, and anything that went wrong, show up here. <button className="link-btn" onClick={reload}>Check again</button></Empty>;
  return (
    <div className="stack">
      <div className="row-gap"><span className="hint grow">Last {log.length}, newest first.</span><button className="btn btn-sm btn-ghost" onClick={reload}>Refresh</button></div>
      <ul className="capture-log">
        {log.map(c => (
          <li key={c.id}>
            <span className={'badge ' + OUTCOMES[c.outcome]?.[1]}>{OUTCOMES[c.outcome]?.[0] ?? c.outcome}</span>
            <span className="grow">{c.leadId ? <Link href={`/?lead=${c.leadId}`}>{c.name}</Link> : c.name && <b>{c.name}</b>} {c.detail && <span className="hint">{c.name ? '· ' : ''}{c.detail}</span>}</span>
            <span className="hint nowrap">{relativeTime(c.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- auto-assign ----------
function AutoAssign({ team, teamOn, fields }) {
  const toast = useToast();
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/company/assign').then(c => setCfg({ ...c, pool: c.pool.length ? c.pool : [] })).catch(() => {}); }, []);
  if (!cfg) return null;
  const set = (k, v) => setCfg(c => ({ ...c, [k]: v }));
  const fieldOptions = [['source', 'Source'], ['any', 'Anything in the lead'], ['City', 'City'], ...fields.filter(f => f.label !== 'City').map(f => [f.label, f.label])];
  async function save() {
    setBusy(true);
    try { const c = await api('/api/company/assign', { method: 'PUT', body: cfg }); setCfg(c); toast('Auto-assign saved'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <section className="card settings-card wide-card section-gap">
      <div className="card-head"><div className="head-ico"><Icon name="users" /></div><div className="grow"><h2>Who gets new leads</h2>
        <span className="hint">For leads from these sources, and for imports where you choose “Share out automatically”.</span></div></div>
      <div className="card-pad stack">
        {!teamOn ? <p className="hint" style={{ margin: 0 }}>All new leads go to the account owner. With the {PLAN_NAMES.team} plan you can share them out in turns, or by city, project or source. <Link href="/billing">See plans</Link></p> : (<>
          <div className="segmented small">
            <button className={cfg.mode === 'owner' ? 'on' : ''} onClick={() => set('mode', 'owner')}>All to the owner</button>
            <button className={cfg.mode === 'round_robin' ? 'on' : ''} onClick={() => set('mode', 'round_robin')}>Take turns</button>
          </div>
          {cfg.mode === 'round_robin' && (
            <div><div className="label">Share in turns between</div>
              <div className="check-chips">{team.map(m => (
                <label key={m.id} className={'check-chip' + (cfg.pool.includes(m.id) ? ' on' : '')}><input type="checkbox" checked={cfg.pool.includes(m.id)}
                  onChange={() => set('pool', cfg.pool.includes(m.id) ? cfg.pool.filter(x => x !== m.id) : [...cfg.pool, m.id])} />{m.name}</label>
              ))}</div></div>
          )}
          <div>
            <div className="label">Rules first <span className="hint">(the first rule that matches decides)</span></div>
            {cfg.rules.map((r, i) => (
              <div key={i} className="rule-row">
                <span className="hint">If</span>
                <select className="select" value={r.field} onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, field: e.target.value } : x))}>
                  {fieldOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <span className="hint">has</span>
                <input className="input" value={r.value} placeholder="e.g. Pune" onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, value: e.target.value } : x))} />
                <span className="hint">→</span>
                <select className="select" value={r.userId ?? ''} onChange={e => set('rules', cfg.rules.map((x, j) => j === i ? { ...x, userId: e.target.value } : x))}>
                  <option value="">Choose person</option>{team.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                <button className="icon-btn dark danger" aria-label="Remove rule" onClick={() => set('rules', cfg.rules.filter((_, j) => j !== i))}><Icon name="x" /></button>
              </div>
            ))}
            <button className="btn btn-sm btn-ghost" onClick={() => set('rules', [...cfg.rules, { field: 'City', value: '', userId: '' }])}><Icon name="plus" />Add a rule</button>
          </div>
          <div className="row-gap"><span className="grow" /><button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>Save</button></div>
        </>)}
      </div>
    </section>
  );
}

// ---------- outgoing webhooks ----------
function Webhooks({ canWork }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ url: '', events: ['lead.created'] });
  const [shown, setShown] = useState(null);
  const load = useCallback(() => api('/api/webhooks').then(setData).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  const label = id => data.events.find(e => e.id === id)?.label ?? id;
  async function add() {
    try { await api('/api/webhooks', { method: 'POST', body: form }); setAdding(false); setForm({ url: '', events: ['lead.created'] }); load(); toast('Webhook added'); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function test(id) {
    try { const r = await api(`/api/webhooks/${id}/test`, { method: 'POST' }); r.error ? toast(r.error, 'error') : toast(`It answered ${r.status}`); load(); }
    catch (e) { toast(e.message, 'error'); }
  }
  const patch = (id, body) => api(`/api/webhooks/${id}`, { method: 'PATCH', body }).then(load).catch(e => toast(e.message, 'error'));
  const remove = id => api(`/api/webhooks/${id}`, { method: 'DELETE' }).then(load).catch(e => toast(e.message, 'error'));
  return (
    <section className="card settings-card wide-card section-gap">
      <div className="card-head"><div className="head-ico"><Icon name="share" /></div><div className="grow"><h2>Tell other systems (webhooks)</h2>
        <span className="hint">TAG CRM sends a message to an address you choose when something happens, e.g. to your own app, Zapier or Make.</span></div>
        {!adding && <button className="btn btn-sm" disabled={!canWork} onClick={() => setAdding(true)}><Icon name="plus" />Add</button>}</div>
      <div className="card-pad stack">
        {adding && (
          <div className="form-editor">
            <label className="field"><span className="label">Send to</span><input className="input" value={form.url} placeholder="https://hooks.zapier.com/…" onChange={e => setForm(f => ({ ...f, url: e.target.value }))} /></label>
            <div className="label">When</div>
            {data.events.map(e => <label key={e.id} className="check-line"><input type="checkbox" checked={form.events.includes(e.id)}
              onChange={() => setForm(f => ({ ...f, events: f.events.includes(e.id) ? f.events.filter(x => x !== e.id) : [...f.events, e.id] }))} />{e.label}</label>)}
            <div className="row-gap"><span className="grow" /><button className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary btn-sm" onClick={add}>Add webhook</button></div>
          </div>
        )}
        {data.webhooks.length === 0 && !adding && <p className="hint" style={{ margin: 0 }}>None yet.</p>}
        {data.webhooks.map(w => (
          <div key={w.id} className={'hook-row' + (w.enabled ? '' : ' off')}>
            <div className="grow">
              <code className="hook-url">{w.url}</code>
              <span className="hint">{w.events.map(label).join(' · ')}</span>
              <span className="hint">{w.lastAt ? (w.lastError ? <span className="danger-text">Last try {relativeTime(w.lastAt)}: {w.lastError}</span> : `Last sent ${relativeTime(w.lastAt)} · answered ${w.lastStatus}`) : 'Not sent yet'}</span>
              {shown === w.id && <Copy value={w.secret} label="Copy signing secret" />}
            </div>
            <div className="hook-actions">
              <button className="btn btn-sm btn-ghost" onClick={() => setShown(shown === w.id ? null : w.id)}><Icon name="key" />Secret</button>
              <button className="btn btn-sm btn-ghost" disabled={!canWork} onClick={() => test(w.id)}>Test</button>
              <button className="btn btn-sm btn-ghost" onClick={() => patch(w.id, { enabled: !w.enabled })}>{w.enabled ? 'Pause' : 'Resume'}</button>
              <button className="icon-btn dark danger" aria-label="Remove webhook" onClick={() => remove(w.id)}><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        {data.webhooks.length > 0 && <p className="hint" style={{ margin: 0 }}>Each message is JSON with <code>event</code>, <code>sentAt</code> and <code>data</code>, signed in the <code>X-Tag-Signature</code> header (HMAC-SHA256 of the body with the secret).</p>}
      </div>
    </section>
  );
}
