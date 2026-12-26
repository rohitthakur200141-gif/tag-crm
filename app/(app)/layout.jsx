import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { noteActive } from '@/lib/activity';
import { currentNotice } from '@/lib/notice';
import Shell from '../components/shell';
import { dictFor, pageLang } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  noteActive(user);
  const [lang, notice] = await Promise.all([pageLang(user), currentNotice()]);
  return <Suspense><Shell user={user} lang={lang} dict={dictFor(lang)} notice={notice}>{children}</Shell></Suspense>;
}
