import 'server-only';
import crypto from 'node:crypto';
import { query, transaction } from './db';
import { cleanPhone, phoneKey } from './api';
import { cleanSource, cleanTags } from './leads';
import { newStage, setupOf } from './industries';
import { accountByName, cleanAccountName } from './sales';
import { companyContext, pickAssignee } from './assign';
import { fireWebhooks, leadPayload } from './webhooks';
import { fireAutomations } from './automations';
import { pushLater } from './push';
import { applyDndList } from './privacy';

export const newToken = () => crypto.randomBytes(18).toString('base64url');

// ---------- reading any shape of lead ----------
const norm = k => String(k).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const NAME = ['name', 'full_name', 'fullname', 'your_name', 'customer_name', 'contact_name', 'sender_name', 'lead_name', 'client_name', 'candidate_name', 'student_name'];
const FIRST = ['first_name', 'firstname', 'fname', 'given_name'];
const LAST = ['last_name', 'lastname', 'lname', 'surname', 'family_name'];
const PHONE = ['phone', 'phone_number', 'phonenumber', 'mobile', 'mobile_number', 'mobile_no', 'mobileno', 'phone_no', 'contact_number', 'contact_no', 'contact',
  'whatsapp', 'whatsapp_number', 'sender_mobile', 'tel', 'telephone', 'cell', 'your_phone', 'your_mobile', 'work_phone', 'phone_number_1'];
const ALT_PHONE = ['sender_mobile_alt', 'alternate_number', 'alternate_phone', 'alt_phone', 'phone2', 'phone_2', 'landline'];
const EMAIL = ['email', 'email_address', 'e_mail', 'emailid', 'email_id', 'sender_email', 'your_email', 'work_email', 'mail'];
const COMPANY = ['company', 'company_name', 'organisation', 'organization', 'organisation_name', 'organization_name', 'firm', 'business_name', 'sender_company'];
const TITLE = ['job_title', 'jobtitle', 'designation', 'title', 'role', 'position'];
// Keys that are about the delivery, not the lead.
const SKIP = new Set(['_hp', 'hp', 'honeypot', 'key', 'token', 'google_key', 'api_key', 'secret', 'g_recaptcha_response', 'h_captcha_response', 'cf_turnstile_response',
  'submit', 'redirect', 'thank_you', '_next', '_started', 'is_test', 'tag_test', 'consent', 'privacy_consent']);
// Nicer labels for common columns.
const LABELS = { city: 'City', location: 'Location', message: 'Message', comments: 'Message', comment: 'Message', requirement: 'Requirement', budget: 'Budget',
  project: 'Project', product: 'Product', service: 'Service', course: 'Course', utm_source: 'UTM source', utm_medium: 'UTM medium', utm_campaign: 'UTM campaign',
  utm_term: 'UTM term', utm_content: 'UTM content', state: 'State', pincode: 'Pincode', postal_code: 'Pincode', zip: 'Pincode', area: 'Area', page: 'Page',
  campaign_name: 'Campaign', ad_name: 'Ad', form_name: 'Form', adset_name: 'Ad set', platform: 'Platform' };
const label = k => LABELS[norm(k)] ?? (k === k.toLowerCase() || /_/.test(k) ? (s => s.charAt(0).toUpperCase() + s.slice(1))(String(k).replace(/[_]+/g, ' ').trim()) : String(k).trim());

const asText = v => (v === null || v === undefined ? '' : Array.isArray(v) ? v.map(asText).filter(Boolean).join(', ') : typeof v === 'object' ? '' : String(v).trim());

// One flat object → { name, phone, email, company, jobTitle, details }.
export function readLead(obj, fields = []) {
  const byKey = new Map();
  for (const [k, v] of Object.entries(obj ?? {})) {
    const value = asText(v).slice(0, 500);
    if (value) byKey.set(k, value);
  }
  const used = new Set();
  const take = list => {
    for (const [k, v] of byKey) if (!used.has(k) && list.includes(norm(k))) { used.add(k); return v; }
    return '';
  };
  let name = take(NAME);
  const first = take(FIRST), last = take(LAST);
  if (!name) name = [first, last].filter(Boolean).join(' ');
  let phone = take(PHONE);
  const alt = take(ALT_PHONE);
  if (!cleanPhone(phone) && cleanPhone(alt)) phone = alt;
  const email = take(EMAIL);
  const company = take(COMPANY);
  const jobTitle = take(TITLE);
  const fieldFor = k => fields.find(f => f.label.toLowerCase() === k.toLowerCase())?.label;
  const details = {};
  for (const [k, v] of byKey) {
    if (used.has(k) || SKIP.has(norm(k)) || String(k).startsWith('_')) continue;
    const key = fieldFor(k) ?? fieldFor(label(k)) ?? label(k).slice(0, 60);
    if (key && !(key in details) && Object.keys(details).length < 30) details[key] = v;
  }
  if (company) details[fieldFor('Company') ?? 'Company'] ??= company;
  if (alt && alt !== phone) details['Other phone'] ??= alt;
  return { name: name.slice(0, 160), phone, email: email.slice(0, 254), company, jobTitle: jobTitle.slice(0, 80), details };
}

// ---------- provider formats ----------
const GOOGLE_IDS = { FULL_NAME: 'name', FIRST_NAME: 'first_name', LAST_NAME: 'last_name', PHONE_NUMBER: 'phone', WORK_PHONE: 'work_phone', EMAIL: 'email',
  WORK_EMAIL: 'work_email', COMPANY_NAME: 'company', JOB_TITLE: 'job_title', CITY: 'city', REGION: 'state', POSTAL_CODE: 'pincode', COUNTRY: 'country' };

// Turns what a provider sent into flat objects. Returns { items, test? } or { error }.
export async function unpack(kind, body, source) {
  if (kind === 'google') {
    if (source.secrets?.googleKey && body?.google_key !== source.secrets.googleKey) return { error: 'The Google key does not match.', status: 403 };
    if (!Array.isArray(body?.user_column_data)) return { error: 'Not a Google Ads lead form delivery.' };
    const o = {};
    for (const c of body.user_column_data) o[GOOGLE_IDS[c.column_id] ?? c.column_name ?? c.column_id] = c.string_value;
    if (body.campaign_id) o['Google campaign'] = String(body.campaign_id);
    return { items: [o], test: body.is_test === true };
  }
  if (kind === 'facebook') {
    const ids = [];
    for (const e of body?.entry ?? []) for (const ch of e.changes ?? []) if (ch.field === 'leadgen' && ch.value?.leadgen_id) ids.push(String(ch.value.leadgen_id));
    if (!ids.length) return { error: 'No lead in this Facebook delivery.' };
    const token = source.secrets?.pageToken;
    if (!token) return { error: 'Add your Facebook Page access token to this source first.' };
    const items = [];
    for (const id of ids.slice(0, 50)) {
      if (!/^\d+$/.test(id)) continue;
      const r = await fetch(`https://graph.facebook.com/v21.0/${id}?fields=field_data,created_time,ad_name,campaign_name,form_id,platform&access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(10000) }).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (!r?.ok || !d?.field_data) return { error: `Facebook did not return lead ${id}${d?.error?.message ? ': ' + d.error.message : ''}.` };
      const o = Object.fromEntries(d.field_data.map(f => [f.name, f.values]));
      if (d.campaign_name) o.campaign_name = d.campaign_name;
      if (d.ad_name) o.ad_name = d.ad_name;
      if (d.platform) o.platform = d.platform === 'ig' ? 'Instagram' : d.platform === 'fb' ? 'Facebook' : d.platform;
      items.push(o);
    }
    return { items };
  }
  if (kind === 'indiamart') {
    const list = Array.isArray(body?.RESPONSE) ? body.RESPONSE : body?.RESPONSE ? [body.RESPONSE] : Array.isArray(body) ? body : [body];
    return { items: list.filter(x => x && typeof x === 'object').map(r => ({
      name: r.SENDER_NAME, mobile: r.SENDER_MOBILE, alternate_phone: r.SENDER_MOBILE_ALT || r.SENDER_PHONE, email: r.SENDER_EMAIL || r.SENDER_EMAIL_ALT,
      company: r.SENDER_COMPANY, City: r.SENDER_CITY, State: r.SENDER_STATE, Product: r.QUERY_PRODUCT_NAME, Requirement: r.QUERY_MESSAGE || r.SUBJECT,
      'IndiaMART enquiry': r.UNIQUE_QUERY_ID, 'Enquiry type': r.QUERY_TYPE === 'W' ? 'Direct' : r.QUERY_TYPE === 'B' ? 'Buy lead' : r.QUERY_TYPE === 'P' ? 'Call' : r.QUERY_TYPE,
    })) };
  }
  if (kind === 'justdial') {
    const b = body ?? {};
    const name = [b.prefix, b.name].filter(Boolean).join(' ');
    return { items: [{ name: name || b.name, mobile: b.mobile || b.phone, email: b.email, City: b.city, Area: b.area || b.brancharea, Category: b.category,
      company: b.company, Pincode: b.pincode, 'JustDial lead': b.leadid }] };
  }
  // Website form, portals, Zapier, Google Sheets, the API: plain fields, one lead or { leads: [...] } / an array.
  const list = Array.isArray(body) ? body : Array.isArray(body?.leads) ? body.leads : [body];
  return { items: list.filter(x => x && typeof x === 'object' && !Array.isArray(x)) };
}

// ---------- saving ----------
// Saves leads that arrived at a source. Returns counts and the outcome of each.
export async function captureLeads(source, items, { test = false } = {}) {
  const ctx = await companyContext(source.company_id);
  if (!ctx) return { added: 0, duplicates: 0, invalid: 0, results: [] };
  const setup = setupOf(ctx);
  const leadSource = cleanSource(source.source) || source.name;
  const tags = cleanTags([...(source.tags ?? []), ...(test ? ['Test'] : [])]);
  const results = [];
  for (const raw of items.slice(0, 500)) {
    const lead = readLead(raw, setup.fields);
    const phone = cleanPhone(lead.phone);
    if (!phone) { results.push({ outcome: 'invalid', name: lead.name, detail: lead.phone ? `“${lead.phone}” is not a phone number` : 'No phone number' }); continue; }
    const key = phoneKey(phone);
    const name = lead.name || 'New enquiry';
    const r = await transaction(async q => {
      const { rows: [dupe] } = await q(`SELECT id, name, details FROM leads WHERE company_id = $1 AND (phone_key = $2 OR $2 = ANY(alt_keys)) LIMIT 1`, [ctx.companyId, key]);
      if (dupe) {
        // They asked again: note it, and put them at the front of follow-ups.
        const note = `${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })} via ${leadSource}`;
        await q(`UPDATE leads SET details = details || jsonb_build_object('Enquired again', $3::text),
                        next_call_at = CASE WHEN next_call_at IS NULL OR next_call_at > now() THEN now() ELSE next_call_at END, updated_at = now()
                  WHERE id = $1 AND company_id = $2`, [dupe.id, ctx.companyId, note]);
        return { outcome: 'duplicate', leadId: dupe.id, name: dupe.name, detail: 'Already a lead; marked as enquired again' };
      }
      // Consent (DPDP Act): ticked on our website form, or given on the ad platform's own lead form.
      const yes = v => [true, 'true', 'yes', 'on', '1', 1].includes(Array.isArray(v) ? v[0] : v);
      const consent = source.kind === 'website' ? (yes(raw.consent) ? 'Website form' : null)
        : ['facebook', 'google'].includes(source.kind) ? 'Ad form (Facebook/Google)' : yes(raw.consent) ? leadSource : null;
      const draft = { name, source: leadSource, details: lead.details };
      const owner = await pickAssignee(ctx, draft, { fixed: source.assign_to, q });
      const accountId = cleanAccountName(lead.company) ? await accountByName({ companyId: ctx.companyId, id: ctx.ownerId }, lead.company, q) : null;
      const { rows: [made] } = await q(
        `INSERT INTO leads (company_id, assigned_to, name, phone, phone_key, status, source, email, details, tags, account_id, job_title, next_call_at, callback_pushed_for,
                            consent, consent_source, consent_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, now(), now(), CASE WHEN $13::text IS NULL THEN NULL ELSE 'given' END, $13, CASE WHEN $13::text IS NULL THEN NULL ELSE now() END)
         ON CONFLICT (company_id, phone_key) DO NOTHING
         RETURNING id, name, phone, email, status, source, tags, details, created_at AS "createdAt",
                   (SELECT name FROM users WHERE id = $2) AS "assignedName"`,
        [ctx.companyId, owner, name, phone, key, newStage(setup.stages), leadSource, lead.email || null, JSON.stringify(lead.details),
          JSON.stringify(tags), accountId, lead.jobTitle || null, consent]);
      if (!made) return { outcome: 'duplicate', name, detail: 'Already a lead' };
      return { outcome: 'added', leadId: made.id, name, lead: made, owner, detail: made.assignedName ? `Given to ${made.assignedName}` : '' };
    });
    results.push(r);
    if (r.lead) {
      fireWebhooks(ctx.companyId, 'lead.created', { ...leadPayload(r.lead), via: source.name });
      if (!test) fireAutomations(ctx.companyId, 'lead_created', { leadId: r.lead.id });
      if (!test && r.owner) pushLater([r.owner], { title: 'New lead', body: `${r.lead.name} · ${leadSource}`, url: `/?lead=${r.lead.id}`, tag: 'l' + r.lead.id });
    }
  }
  // Record what happened, keep the last 100 per source.
  for (const r of results) {
    await query('INSERT INTO captures (company_id, source_id, outcome, lead_id, name, detail) VALUES ($1, $2, $3, $4, $5, $6)',
      [ctx.companyId, source.id, r.outcome, r.leadId ?? null, r.name?.slice(0, 160) ?? null, r.detail?.slice(0, 300) ?? null]);
  }
  const added = results.filter(r => r.outcome === 'added').length;
  if (added) await applyDndList(ctx.companyId);
  await query(`UPDATE lead_sources SET received = received + $2, last_at = now() WHERE id = $1`, [source.id, added]);
  await query(`DELETE FROM captures WHERE source_id = $1 AND id NOT IN (SELECT id FROM captures WHERE source_id = $1 ORDER BY created_at DESC LIMIT 100)`, [source.id]);
  return { added, duplicates: results.filter(r => r.outcome === 'duplicate').length, invalid: results.filter(r => r.outcome === 'invalid').length, results };
}

export async function logFailure(source, detail) {
  await query('INSERT INTO captures (company_id, source_id, outcome, detail) VALUES ($1, $2, $3, $4)', [source.company_id, source.id, 'error', String(detail).slice(0, 300)]).catch(() => {});
}
