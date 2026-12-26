import 'server-only';

// Who may open the admin panel (/admin), which shows every company:
//   'main'    the owner of TAG CRM: the logins listed in ADMIN_EMAILS (set on the server, never in the code)
//   'helper'  people a main admin has let in (users.platform_admin), for as long as they use two-step sign-in
// Their email must be confirmed, so nobody gets in by signing up with someone else's address.
export const mainEmails = () => (process.env.ADMIN_EMAILS ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const isMainEmail = email => mainEmails().includes(String(email ?? '').toLowerCase());

export function platformRole({ email, emailVerifiedAt, platformAdmin, twoFactor }) {
  if (!emailVerifiedAt) return null;
  return isMainEmail(email) ? 'main' : platformAdmin && twoFactor ? 'helper' : null;
}
