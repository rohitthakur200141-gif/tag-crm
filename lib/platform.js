import 'server-only';

// Who may open the admin panel (/admin), which shows every company:
//   'main'    the owner of TAG CRM, at the emails in ADMIN_EMAILS (set on the server, never in the code). They open it with the
//             panel's own password and an OTP sent to that email, and need no TAG CRM login for it (lib/admin-door.js)
//   'helper'  people a main admin has let in (users.platform_admin), with their own login, for as long as its email is
//             confirmed and two-step sign-in is on
export const mainEmails = () => (process.env.ADMIN_EMAILS ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const isMainEmail = email => mainEmails().includes(String(email ?? '').toLowerCase());
export const isHelper = ({ emailVerifiedAt, platformAdmin, twoFactor }) => Boolean(platformAdmin && emailVerifiedAt && twoFactor);
