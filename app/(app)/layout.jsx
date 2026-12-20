import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import Shell from '../components/shell';
import { dictFor, pageLang } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  const lang = await pageLang(user);
  return <Suspense><Shell user={user} lang={lang} dict={dictFor(lang)}>{children}</Shell></Suspense>;
}
