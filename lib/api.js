import 'server-only';
import { NextResponse } from 'next/server';
import { currentUser, isAdmin } from './auth';
import { currentAdmin } from './admin-door';
import { tooMany } from './tokens';
import { PLAN_NAMES } from './plans';
import { noteActive } from './activity';

export const json = (data, status = 200) => NextResponse.json(data, { status });
export const fail = (message, status = 400) => NextResponse.json({ error: message }, { status });

// Blocks cross-site form posts: writes must be JSON and come from this site.
// File uploads (upload: true) may be multipart, but must then carry a matching Origin header.
function sameOrigin(request, upload) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  const multipart = upload && request.headers.get('content-type')?.startsWith('multipart/form-data');
  if (!multipart && !request.headers.get('content-type')?.includes('application/json')) return false;
  const origin = request.headers.get('origin');
  if (!origin) return !multipart;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try { return new URL(origin).host === host; } catch { return false; }
}

const SETUP_PATHS = ['/api/profile/two-factor', '/api/auth/', '/api/push/'];

export async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

// Wraps a route handler.
// options.auth: 'none' | 'user' | 'admin' | 'owner' | 'platform' (the admin panel, for the people who run TAG CRM: lib/admin-door.js)
// options.requires: 'active' (any paid or trial plan) | 'team' (Team plan or trial) | 'automation' (the paid add-on)
// options.upload: accept multipart/form-data (file uploads) from this site.
// options.background: an open page asks this by itself, so it doesn't count as using TAG CRM (lib/activity.js).
// options.anyPlan: let teammates in even when the plan no longer covers them (billing, sign-out).
export function route(handler, { auth = 'user', requires, anyPlan = false, upload = false, background = false } = {}) {
  return async (request, context) => {
    try {
      if (!sameOrigin(request, upload)) return fail('Request blocked.', 403);
      // Public endpoints (sign-in, sign-up, password reset…): at most 120 calls a minute from one address.
      if (auth === 'none' && tooMany(request, 'public', 120)) return fail('Too many requests. Please wait a minute.', 429);
      let user = null;
      if (auth === 'platform') {
        user = await currentAdmin();
        if (!user) return fail('Please open the admin panel again.', 401);
        if (user.id && !background) noteActive(user);
      } else if (auth !== 'none') {
        user = await currentUser();
        if (!user) return fail('Please sign in.', 401);
        // The company requires two-step sign-in and this person hasn't set it up: only setting it up (and signing out) works.
        if (user.mustSetup2fa && !SETUP_PATHS.some(p => new URL(request.url).pathname.startsWith(p))) return fail('Set up two-step sign-in first (Settings).', 403);
        if (!background) noteActive(user);
        if (auth === 'admin' && !isAdmin(user)) return fail('Only admins can do this.', 403);
        if (auth === 'owner' && user.role !== 'owner') return fail('Only the account owner can do this.', 403);
        const { access } = user;
        if (!anyPlan && user.role !== 'owner' && !access.features.team) {
          return fail(access.active
            ? 'Your company’s plan covers one user. Ask the owner to upgrade to ' + PLAN_NAMES.team + '.'
            : 'Your company’s plan has ended. Ask the account owner to renew it.', 402);
        }
        if ((requires === 'active' || requires === 'automation') && !access.active) return fail('Your plan has ended. Choose a plan to keep calling.', 402);
        if (requires === 'automation' && !access.features.automation) return fail('Automation is a paid add-on. Open Automations to get a quote.', 402);
        if (requires === 'team' && !access.features.team) return fail(`Teams are part of the ${PLAN_NAMES.team} plan.`, 402);
      }
      return await handler({ request, user, params: await context?.params });
    } catch (error) {
      console.error(error);
      return fail('Something went wrong. Please try again.', 500);
    }
  };
}

// Phone helpers. The key is used to spot duplicates: the last 10 digits,
// so "+91 98765 43210" and "09876543210" count as the same number.
export const phoneDigits = phone => String(phone ?? '').replace(/\D/g, '');
export const phoneKey = phone => phoneDigits(phone).slice(-10);
export function cleanPhone(phone) {
  const raw = String(phone ?? '').trim();
  const digits = phoneDigits(raw);
  if (digits.length < 7 || digits.length > 15) return null;
  return (raw.startsWith('+') ? '+' : '') + digits;
}


export function parseDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
