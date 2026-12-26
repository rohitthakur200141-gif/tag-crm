import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { currentAdmin, doorNow } from '@/lib/admin-door';
import { mainEmails } from '@/lib/platform';
import { query } from '@/lib/db';
import AdminShell from './admin-shell';
import Door from './door';
import './admin.css';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } }; // each page names its own tab (title.js)

// The admin panel: every company on TAG CRM, only for the people who run it (lib/platform.js). Anyone else gets the door, which
// asks for the panel's password and an OTP. The pages hold no data themselves; they ask /api/admin, which checks every time.
export default async function AdminLayout({ children }) {
  const admin = await currentAdmin();
  if (!admin) {
    if (!mainEmails().length) notFound(); // no main admin on this server
    return <Door {...await doorNow()} />;
  }
  const { rows: [{ waiting }] } = await query(`SELECT count(*)::int AS waiting FROM enquiries WHERE status = 'new'`);
  const { id, name, platform } = admin;
  return <Suspense><AdminShell user={{ id, name, platform }} waiting={waiting}>{children}</AdminShell></Suspense>;
}
