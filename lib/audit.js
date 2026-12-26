import 'server-only';
import { headers } from 'next/headers';
import { query } from './db';

// The activity log: who did what and when. Writing it never breaks the action itself.
export const AUDIT_ACTIONS = {
  'auth.login': 'Signed in',
  'auth.login_blocked': 'Sign-in refused (account switched off)',
  'auth.signout_all': 'Signed out everywhere',
  'auth.google_on': 'Connected Google sign-in',
  'auth.device_change': 'Changed to a new phone or computer',
  'auth.device_blocked': 'Sign-in refused (too many device changes)',
  'auth.device_removed': 'Removed a phone or computer',
  'export.leads': 'Downloaded leads',
  'export.deals': 'Downloaded deals',
  'export.report': 'Downloaded a report',
  'lead.delete': 'Deleted a lead',
  'leads.delete': 'Deleted leads',
  'lead.assign': 'Reassigned a lead',
  'leads.assign': 'Reassigned leads',
  'leads.reassign_all': 'Moved someone’s work to another person',
  'lead.reveal_phone': 'Saw a hidden phone number',
  'deal.delete': 'Deleted a deal',
  'team.add': 'Added a teammate',
  'team.change': 'Changed a teammate',
  'team.deactivate': 'Switched off a teammate',
  'team.reactivate': 'Switched a teammate back on',
  'team.signout': 'Signed a teammate out everywhere',
  'teams.change': 'Changed teams',
  'settings.change': 'Changed settings',
  'billing.autopay_on': 'Set up auto-pay',
  'billing.autopay_off': 'Auto-pay ended',
  'inventory.change': 'Changed inventory',
  'booking.create': 'Booked a unit',
  'booking.cancel': 'Cancelled a booking',
  'partner.change': 'Changed a channel partner',
  'auth.2fa_on': 'Switched on two-step sign-in',
  'auth.2fa_off': 'Switched off two-step sign-in',
  'auth.2fa_reset': 'Reset a teammate’s two-step sign-in',
  'security.change': 'Changed sign-in rules',
  'privacy.change': 'Changed privacy settings',
  'privacy.consent': 'Changed a person’s consent or DND',
  'privacy.export': 'Downloaded a person’s data',
  'privacy.erase': 'Erased a person’s data',
  'privacy.retention': 'Removed old lost leads',
  'dnd.list': 'Changed the DND scrub list',
  'export.audit': 'Downloaded the activity log',
  'billing.paid': 'Paid for a plan',
  'support.plan': 'TAG CRM support changed the plan',
  'support.access': 'TAG CRM support helped with a sign-in',
  'support.account': 'TAG CRM support changed the account',
  'portal.change': 'Changed a customer page',
  'portal.file': 'Showed or hid a document on a customer page',
};

export async function ipNow() {
  try { const h = await headers(); return h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || null; } catch { return null; }
}

export async function audit(user, action, detail = '', targetId = null) {
  try {
    await query('INSERT INTO audit_log (company_id, user_id, user_name, action, detail, target_id, ip) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [user.companyId, user.id ?? null, user.name ?? null, action, String(detail ?? '').slice(0, 1000), targetId ? String(targetId).slice(0, 100) : null, await ipNow()]);
  } catch (e) { console.error('audit', e); }
}
