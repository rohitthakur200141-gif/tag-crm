'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from '../components/icons';
import BlueBall from '../components/blue-ball';
import { BrandMark, CrmWord } from '../components/brand';
import { SignOutProvider, useSignOut } from '../components/sign-out';
import { Avatar, I18nProvider, SessionProvider, ToastProvider } from '../components/ui';

const LINKS = [
  ['/admin', 'Overview', 'chart'],
  ['/admin/active', 'Who is active', 'clock'],
  ['/admin/contacts', 'Contacts', 'users'],
  ['/admin/companies', 'Companies', 'building'],
  ['/admin/enquiries', 'Enquiries', 'chat'],
  ['/admin/payments', 'Payments', 'card'],
  ['/admin/usage', 'What they use', 'spark'],
  ['/admin/log', 'Activity log', 'list'],
  ['/admin/system', 'Settings and server', 'settings'],
];

// How many enquiries nobody has answered yet: the number beside "Enquiries".
const Waiting = createContext(() => {});
export const useWaiting = () => useContext(Waiting);

// Signing out closes the panel. A helper is signed out of TAG CRM, because that login is what opened it.
const CLOSE = { path: '/api/admin/door', body: { leave: true }, to: '/admin' };
const Frame = ({ user, children }) => <I18nProvider lang="en" dict={{}}><SessionProvider value={user}><ToastProvider><SignOutProvider name={user.name} {...(user.platform === 'main' ? CLOSE : {})}>{children}</SignOutProvider></ToastProvider></SessionProvider></I18nProvider>;

export default function AdminShell({ user, waiting: first, children }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(first);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const key = e => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [open]);
  // After signing out, Back must not show the panel from the browser's memory.
  useEffect(() => {
    const back = e => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  const on = href => (href === '/admin' ? path === href : path.startsWith(href));
  return (
    <Frame user={user}>
      <div className="shell adm">
        <header className="mobile-bar">
          <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="app-menu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <Link href="/admin" className="brand" aria-label="Admin panel"><BrandMark /></Link>
          <span className="mobile-title">{LINKS.find(([href]) => on(href))?.[1] ?? 'Admin panel'}</span>
          <Link href="/" className="icon-btn" aria-label="Back to my CRM"><Icon name="phone" /></Link>
        </header>
        <div className={'menu-backdrop' + (open ? ' open' : '')} onClick={() => setOpen(false)} aria-hidden="true" />
        <aside id="app-menu" className={'sidebar' + (open ? ' open' : '')}>
          <button className="menu-close" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="x" /></button>
          <Link href="/admin" className="brand"><BrandMark /><span><CrmWord /><small>Admin panel</small></span></Link>
          <nav className="nav adm-nav" aria-label="Admin panel">
            {LINKS.map(([href, label, icon]) => <Link key={href} href={href} className={on(href) ? 'on' : ''} aria-current={on(href) ? 'page' : undefined}><Icon name={icon} /><span className="txt">{label}</span>{href === '/admin/enquiries' && waiting > 0 && <span className="count" title="New enquiries">{waiting}</span>}</Link>)}
          </nav>
          <div className="side-foot">
            <Link href="/" className="btn adm-back"><Icon name="arrow" />Back to my CRM</Link>
            <SignOutButton />
            <div className="me"><Avatar name={user.name} size="sm" /><span className="who"><strong>{user.name}</strong><small>{user.platform === 'main' ? 'Main admin' : 'Helper'}</small></span></div>
          </div>
        </aside>
        <main className="main">
          <BlueBall className="ball-main" follow chart={path === '/admin'} />
          <Waiting.Provider value={setWaiting}>{children}</Waiting.Provider>
        </main>
      </div>
    </Frame>
  );
}

function SignOutButton() {
  const signOut = useSignOut();
  return <button className="side-signout" onClick={signOut}><Icon name="logout" /><span className="txt">Sign out</span></button>;
}
