import crypto from 'node:crypto';
import { query } from '@/lib/db';
import { route, json, fail, readBody, text } from '@/lib/api';
import { cleanSource, cleanTags } from '@/lib/leads';
import { newToken } from '@/lib/capture';
import { SOURCE_KINDS, PORTALS } from '@/lib/sources';
import { siteUrl } from '@/lib/site';
import { publicSource } from '@/lib/source-view';

// Owners and admins: every lead source, with its address.
export const GET = route(async ({ request, user }) => {
  const { rows } = await query(
    `SELECT s.*, u.name AS "assignName",
            (SELECT count(*)::int FROM captures c WHERE c.source_id = s.id AND c.outcome = 'error' AND c.created_at > now() - interval '7 days') AS errors
       FROM lead_sources s LEFT JOIN users u ON u.id = s.assign_to WHERE s.company_id = $1 ORDER BY s.created_at`, [user.companyId]);
  const base = siteUrl(request);
  return json({ sources: rows.map(s => publicSource(s, base)) });
}, { auth: 'admin', anyPlan: true });

// POST { kind, name?, portal? }
export const POST = route(async ({ request, user }) => {
  const body = await readBody(request) ?? {};
  const kind = SOURCE_KINDS[body.kind] ? body.kind : null;
  if (!kind) return fail('Choose what to connect.');
  const k = SOURCE_KINDS[kind];
  const portal = kind === 'portal' && PORTALS.includes(body.portal) ? body.portal : null;
  const name = text(body.name, 80) || portal || k.label;
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM lead_sources WHERE company_id = $1', [user.companyId]);
  if (n >= 50) return fail('You can have up to 50 lead sources.');
  const secrets = {};
  for (const [key, spec] of Object.entries(k.secrets ?? {})) if (spec.auto) secrets[key] = crypto.randomBytes(12).toString('hex');
  const settings = kind === 'website' ? { title: `Talk to ${user.companyName}`, intro: 'Leave your number and we’ll call you back soon.', button: 'Call me back', thanks: 'Thank you! We’ll call you soon.', fields: ['Email', 'Message'] } : {};
  const { rows: [s] } = await query(
    `INSERT INTO lead_sources (company_id, kind, name, token, source, tags, settings, secrets) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb) RETURNING *`,
    [user.companyId, kind, name, newToken(), cleanSource(portal || k.source), JSON.stringify(cleanTags([])), JSON.stringify(settings), JSON.stringify(secrets)]);
  return json({ source: publicSource(s, siteUrl(request)) });
}, { auth: 'admin', requires: 'active' });
