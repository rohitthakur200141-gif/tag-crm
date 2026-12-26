import 'server-only';
import { query } from './db';
import { setupOf } from './industries';
import { noticeText, privacyOf } from './security-rules';

// A website form by its public token, with what the page needs to draw it.
export async function formForToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token ?? '')) return null;
  const { rows: [s] } = await query(
    `SELECT s.id, s.kind, s.enabled, s.settings, s.company_id AS "companyId", c.name AS "companyName", c.industry, c.fields, c.privacy,
            (c.logo IS NOT NULL) AS "hasLogo"
       FROM lead_sources s JOIN companies c ON c.id = s.company_id WHERE s.token = $1 AND s.kind = 'website' AND c.blocked_at IS NULL`, [token]);
  if (!s) return null;
  const custom = setupOf({ industry: s.industry, fields: s.fields }).fields;
  const st = s.settings ?? {};
  const fields = (st.fields ?? []).map(label => {
    if (label === 'Email') return { name: 'email', label: 'Email', type: 'email', required: Boolean(st.emailRequired) };
    if (label === 'City') return { name: 'City', label: 'City', type: 'text' };
    if (label === 'Message') return { name: 'Message', label: 'Message', type: 'textarea' };
    const f = custom.find(x => x.label === label);
    if (!f) return null;
    return { name: f.label, label: f.label, type: f.type === 'select' ? 'select' : f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text', options: f.options };
  }).filter(Boolean);
  const notice = noticeText(privacyOf(s.privacy), s.companyName);
  return { ...s, fields, notice, title: st.title || `Talk to ${s.companyName}`, intro: st.intro ?? '', button: st.button || 'Send' };
}
