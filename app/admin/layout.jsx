import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { isMainEmail } from '@/lib/platform';
import { query } from '@/lib/db';
import AdminShell, { ConfirmFirst } from './admin-shell';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } }; // each page names its own tab (title.js)

// The admin panel: every company on TAG CRM, only for the people who run it (lib/platform.js). Anyone else gets the ordinary
// "This page isn't here". The pages hold no data themselves; they ask /api/admin, which checks the person every time.
export default async function AdminLayout({ children }) {
  const user = await currentUser();
  if (!user) redirect('/login?to=admin');
  if (!user.platform) {
    if (isMainEmail(user.email) && !user.emailVerifiedAt) return <ConfirmFirst user={user} />;
    notFound();
  }
  if (user.mustSetup2fa) redirect('/');
  const { rows: [{ waiting }] } = await query(`SELECT count(*)::int AS waiting FROM enquiries WHERE status = 'new'`);
  return <Suspense><AdminShell user={user} waiting={waiting}>{children}</AdminShell></Suspense>;
}
