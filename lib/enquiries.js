import 'server-only';
import { cleanPhone, text } from './api';
import { validEmail } from './auth';
import { ENQUIRY_STATES } from './admin-kinds';

// A contact typed in the admin panel, checked. Returns its fields, or { error }.
export function cleanContact(body) {
  const c = Object.fromEntries([['name', 90], ['email', 120], ['company', 120], ['service', 90], ['message', 1500], ['note', 1500]].map(([k, max]) => [k, text(body?.[k], max)]));
  const typed = text(body?.phone, 30), phone = typed ? cleanPhone(typed) : '';
  if (!c.name) return { error: 'Enter a name.' };
  if (typed && !phone) return { error: 'Enter a valid mobile number.' };
  if (c.email && !validEmail(c.email)) return { error: 'Enter a valid email address.' };
  if (!phone && !c.email) return { error: 'Enter a mobile number or an email.' };
  return { ...c, phone, status: Object.hasOwn(ENQUIRY_STATES, body?.status ?? '') ? body.status : 'new' };
}
