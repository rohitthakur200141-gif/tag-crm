'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { startPwa } from './pwa';
import { usePathname, useSearchParams } from 'next/navigation';
import Icon from './icons';
import { Avatar, SessionProvider, ToastProvider, api, isAdmin, leadsOthers, useToast } from './ui';
import { TRIAL_DAYS } from '@/lib/plans';
import { setupOf } from '@/lib/industries';
import Assistant from './assistant';
import { TwoFactorGate } from '../(app)/settings/security';

// The TAG logo (silver and gold letters, from the Taskaura Global logo).
export function BrandMark() {
  return <img className="brand-logo" src="/brand/logo-mark.png" alt="TAG" width={520} height={232} />;
}

// The line-art illustration in each page header (public/art/<name>.svg), by section.
const ART = [['/leads', 'leads'], ['/import', 'leads'], ['/sources', 'leads'], ['/tasks', 'tasks'], ['/brochures', 'catalog'], ['/deals', 'sales'],
  ['/accounts', 'sales'], ['/tickets', 'support'], ['/reports', 'reports'], ['/visits', 'calendar'], ['/inventory', 'realty'], ['/partners', 'realty'],
  ['/emi', 'money'], ['/billing', 'money'], ['/templates', 'messaging'], ['/automations', 'messaging'], ['/team', 'team'], ['/settings', 'settings']];
const artFor = path => ART.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? 'calling';

export default function Shell({ user, children }) {
  const path = usePathname();
  const view = useSearchParams().get('view');
  const { access } = user;
  const admin = isAdmin(user);
  const { terms } = setupOf(user);
  useEffect(() => { startPwa(); }, []);
  // Phones and tablets: the menu slides in from the left when ≡ is tapped.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [path, view]);
  useEffect(() => {
    if (!menuOpen) return;
    const menu = document.getElementById('app-menu');
    if (menu) menu.scrollTop = 0; // always open at the top
    const key = e => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [menuOpen]);

  const links = [
    { href: '/', label: 'Call queue', icon: 'phone', on: path === '/' && view !== 'due' },
    { href: '/?view=due', label: 'Follow-ups', icon: 'clock', on: path === '/' && view === 'due' },
    { href: '/leads', label: 'All leads', icon: 'table', on: path === '/leads' },
    { href: '/tasks', label: 'Tasks', icon: 'check', on: path === '/tasks' },
    { href: '/import', label: 'Import leads', icon: 'upload', on: path === '/import' },
    admin && { href: '/sources', label: 'Lead sources', icon: 'bolt', on: path === '/sources' },
    { href: '/brochures', label: terms.catalog, icon: terms.places ? 'building' : 'file', on: path === '/brochures' },
  ].filter(Boolean); // admin-only links are `false` for everyone else
  const sales = [
    { href: '/deals', label: 'Deals', icon: 'pipeline', on: path.startsWith('/deals') },
    { href: '/accounts', label: 'Accounts', icon: 'briefcase', on: path.startsWith('/accounts') },
    { href: '/tickets', label: 'Support', icon: 'chat', on: path === '/tickets' },
    { href: '/reports', label: 'Reports', icon: 'chart', on: path === '/reports' },
  ];
  const realty = setupOf(user).industry === 'real_estate' ? [
    { href: '/inventory', label: 'Inventory', icon: 'building', on: path.startsWith('/inventory') },
    { href: '/visits', label: 'Site visits', icon: 'calendar', on: path === '/visits' },
    leadsOthers(user) && { href: '/partners', label: 'Channel partners', icon: 'briefcase', on: path === '/partners' },
    { href: '/emi', label: 'EMI calculator', icon: 'card', on: path === '/emi' },
  ].filter(Boolean) : [
    // Every business gets the meetings calendar (appointments, demos, test drives…) and the EMI calculator.
    { href: '/visits', label: terms.Meetings, icon: 'calendar', on: path === '/visits' },
    { href: '/emi', label: 'EMI calculator', icon: 'card', on: path === '/emi' },
  ];
  const messaging = [
    { href: '/templates', label: 'Templates', icon: 'mail', on: path === '/templates' },
    admin && { href: '/automations', label: 'Automations', icon: 'bolt', on: path === '/automations' },
  ].filter(Boolean);
  const manage = [
    leadsOthers(user) && { href: '/team', label: 'Team', icon: 'users', on: path === '/team', locked: !access.features.team },
    admin && { href: '/billing', label: 'Plan & billing', icon: 'card', on: path === '/billing' },
    { href: '/settings', label: 'Settings', icon: 'settings', on: path === '/settings' },
  ].filter(Boolean);

  const trialPercent = access.plan === 'trial' ? Math.max(4, Math.min(100, (access.daysLeft / TRIAL_DAYS) * 100)) : 100;

  async function signOut() {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    window.location.assign('/login');
  }

  return (
    <SessionProvider value={user}>
      <ToastProvider>
        <div className="shell">
          <header className="mobile-bar">
            <button className="menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu" aria-expanded={menuOpen} aria-controls="app-menu">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <Link href="/" className="brand" aria-label="TAG CRM home"><BrandMark /></Link>
            <span className="mobile-title">{[...links, ...sales, ...realty, ...messaging, ...manage].find(l => l.on)?.label ?? ''}</span>
            <Link href="/settings" aria-label="Your profile and settings"><Avatar name={user.name} size="sm" /></Link>
          </header>
          <div className={'menu-backdrop' + (menuOpen ? ' open' : '')} onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside id="app-menu" className={'sidebar' + (menuOpen ? ' open' : '')} onClick={e => { if (e.target.closest('a')) setMenuOpen(false); }}>
            <button className="menu-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><Icon name="x" /></button>
            <Link href="/" className="brand"><BrandMark /><span><strong>CRM</strong><small>{user.hasLogo && <img className="co-logo" src={`/api/company/logo?v=${new Date(user.logoUpdatedAt).getTime()}`} alt="" />}{user.companyName}</small></span></Link>
            <div className="nav-label">Calling</div>
            <nav className="nav">
              {links.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span></Link>)}
            </nav>
            <div className="nav-label">Sales</div>
            <nav className="nav">
              {sales.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span></Link>)}
            </nav>
            {realty.length > 0 && <>
              <div className="nav-label">{setupOf(user).industry === 'real_estate' ? 'Real estate' : 'Tools'}</div>
              <nav className="nav">
                {realty.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span></Link>)}
              </nav>
            </>}
            <div className="nav-label">Messaging</div>
            <nav className="nav">
              {messaging.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span></Link>)}
            </nav>
            {manage.length > 0 && <>
              <div className="nav-label">Manage</div>
              <nav className="nav">
                {manage.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span>{l.locked && <span className="lock">Team</span>}</Link>)}
              </nav>
            </>}
            <div className="ai-card">
              <span className="ai-dot" />
              <div><strong>Ask TAG is on</strong><small>Ranking leads live · <kbd>⌘K</kbd></small></div>
            </div>
            <div className="side-foot">
              {admin && (
                <div className="plan-box">
                  <div className="top"><strong>{access.planName}</strong><span>{access.active ? `${access.daysLeft} day${access.daysLeft === 1 ? '' : 's'} left` : 'Ended'}</span></div>
                  <div className="meter"><span style={{ width: (access.active ? trialPercent : 0) + '%' }} /></div>
                  <Link href="/billing" className="btn btn-primary">{access.plan === 'trial' || !access.active ? 'Choose a plan' : 'Manage plan'}</Link>
                </div>
              )}
              <button className="side-signout" onClick={signOut}><Icon name="logout" /><span className="txt">Sign out</span></button>
              <div className="me">
                <Avatar name={user.name} size="sm" />
                <Link href="/settings" className="who" title="Your profile and settings"><strong>{user.name}</strong><small>{user.email}</small></Link>
              </div>
            </div>
          </aside>
          <main className="main" data-art={artFor(path)}>
            {!access.active && (
              <div className="notice danger" style={{ marginBottom: 18 }}>
                <Icon name="alert" />
                <div className="grow"><strong>{access.plan === 'trial' ? 'Your free trial has ended.' : 'Your plan has ended.'}</strong> You can still see your leads, but calling and importing are paused.</div>
                {admin ? <Link href="/billing" className="btn btn-dark btn-sm">Choose a plan</Link> : <span>Ask your account owner to renew.</span>}
              </div>
            )}
            {access.active && access.plan === 'trial' && access.daysLeft <= 3 && admin && path !== '/billing' && (
              <div className="notice" style={{ marginBottom: 18 }}>
                <Icon name="clock" />
                <div className="grow">Your free trial ends in <strong>{access.daysLeft} day{access.daysLeft === 1 ? '' : 's'}</strong>. Pick a plan to keep calling without a break.</div>
                <Link href="/billing" className="btn btn-dark btn-sm">See plans</Link>
              </div>
            )}
            {!user.emailVerifiedAt && <VerifyBanner email={user.email} />}
            {user.mustSetup2fa ? <TwoFactorGate /> : children}
          </main>
        </div>
        {!user.mustSetup2fa && <Assistant />}
      </ToastProvider>
    </SessionProvider>
  );
}

// Reminds people to confirm their email (needed for password resets). Hidden for this visit once closed.
function VerifyBanner({ email }) {
  const toast = useToast();
  // Hidden until we know (in the browser) whether it was closed this visit, so the server and browser draw the same thing.
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(sessionStorage.getItem('tag:verify-hidden') === '1'); }, []);
  const [busy, setBusy] = useState(false);
  if (hidden) return null;
  async function resend() {
    setBusy(true);
    try {
      const r = await api('/api/auth/verify/resend', { method: 'POST', body: {} });
      if (r.already) { window.location.reload(); return; }
      toast(r.emailReady ? `Link sent to ${email}. Check your inbox and spam folder.` : 'Email isn’t set up on this server yet, so the link was written to the server log.');
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  function close() { sessionStorage.setItem('tag:verify-hidden', '1'); setHidden(true); }
  return (
    <div className="notice info verify-banner" style={{ marginBottom: 18 }}>
      <Icon name="mail" />
      <div className="grow"><strong>Please verify your email.</strong> We sent a link to {email}. It lets you reset your password if you ever forget it.</div>
      <button className="btn btn-dark btn-sm" onClick={resend} disabled={busy}>{busy ? 'Sending…' : 'Send link again'}</button>
      <button className="icon-btn" onClick={close} aria-label="Hide for now"><Icon name="x" /></button>
    </div>
  );
}
