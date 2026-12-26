'use client';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { startPwa } from './pwa';
import { usePathname, useSearchParams } from 'next/navigation';
import Icon from './icons';
import { BrandMark, CrmWord } from './brand';
import { Avatar, I18nProvider, SessionProvider, ToastProvider, api, isAdmin, leadsOthers, useT, useToast } from './ui';
import { makeT, plural } from '@/lib/i18n/translate';
import { PLAN_NAMES, TRIAL_DAYS } from '@/lib/plans';
import { setupOf } from '@/lib/industries';
import Assistant from './assistant';
import { CHAT_BOT } from '@/lib/features';
import BlueBall from './blue-ball';
import { SignOutProvider, useSignOut } from './sign-out';
import { TwoFactorGate } from '../(app)/settings/security';

export default function Shell({ user, lang = 'en', dict, notice, children }) {
  const t = useMemo(() => makeT(dict), [dict]);
  const path = usePathname();
  const search = useSearchParams();
  const view = search.get('view');
  const { access } = user;
  const admin = isAdmin(user);
  const { terms } = setupOf(user);
  useEffect(() => { startPwa(); }, []);
  // Straight from the sign-in animation: the CRM fades in once (auth-form.jsx sets this, app/soft.css draws it).
  useEffect(() => {
    const timer = setTimeout(() => { delete document.documentElement.dataset.arrive; }, 900);
    return () => clearTimeout(timer);
  }, []);
  // Browsers keep pages in memory: after signing out, Back would show the CRM as if still signed in.
  useEffect(() => {
    const back = e => { if (e.persisted) window.location.reload(); };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);
  // Phones and tablets: the menu slides in from the left when ≡ is tapped.
  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState(null); // the one open heading in the menu
  useEffect(() => { setMenuOpen(false); }, [path, view]);
  useEffect(() => {
    if (!menuOpen) return;
    setSection(null);
    const menu = document.getElementById('app-menu');
    if (menu) menu.scrollTop = 0; // always open at the top
    const key = e => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = ''; };
  }, [menuOpen]);

  const links = [
    { href: '/', label: t('Call queue'), icon: 'phone', on: path === '/' && view !== 'due' },
    { href: '/?view=due', label: t('Follow-ups'), icon: 'clock', on: path === '/' && view === 'due' },
    { href: '/leads', label: t('All leads'), icon: 'table', on: path === '/leads' },
    { href: '/tasks', label: t('Tasks'), icon: 'check', on: path === '/tasks' },
    { href: '/import', label: t('Import leads'), icon: 'upload', on: path === '/import' },
    { href: '/brochures', label: t(terms.catalog), icon: terms.places ? 'building' : 'file', on: path === '/brochures' },
  ].filter(Boolean); // admin-only links are `false` for everyone else
  const sales = [
    { href: '/deals', label: t('Deals'), icon: 'pipeline', on: path.startsWith('/deals') },
    { href: '/accounts', label: t('Accounts'), icon: 'briefcase', on: path.startsWith('/accounts') },
    { href: '/analytics', label: t('Analytics'), icon: 'spark', on: path === '/analytics' },
    { href: '/reports', label: t('Reports'), icon: 'chart', on: path === '/reports' },
  ];
  const realty = setupOf(user).industry === 'real_estate' ? [
    { href: '/inventory', label: t('Inventory'), icon: 'building', on: path.startsWith('/inventory') },
    { href: '/visits', label: t('Site visits'), icon: 'calendar', on: path === '/visits' },
    leadsOthers(user) && { href: '/partners', label: t('Channel partners'), icon: 'briefcase', on: path === '/partners' },
    { href: '/emi', label: t('EMI calculator'), icon: 'card', on: path === '/emi' },
  ].filter(Boolean) : [
    // Every business gets the meetings calendar (appointments, demos, test drives…) and the EMI calculator.
    { href: '/visits', label: t(terms.Meetings), icon: 'calendar', on: path === '/visits' },
    { href: '/emi', label: t('EMI calculator'), icon: 'card', on: path === '/emi' },
  ];
  const messaging = [
    { href: '/templates', label: t('Templates'), icon: 'mail', on: path === '/templates' },
    admin && { href: '/automations', label: t('Automations'), icon: 'bolt', on: path === '/automations' },
  ].filter(Boolean);
  // Everything that joins another app to the CRM, in one place.
  const facebook = path === '/sources' && search.get('app') === 'facebook';
  const connect = admin ? [
    { href: '/sources', label: t('Lead sources'), icon: 'bolt', on: path === '/sources' && !facebook },
    { href: '/sources?app=facebook', label: 'Facebook & Instagram', icon: 'meta', on: facebook },
    { href: '/channels', label: t('WhatsApp, email & SMS'), icon: 'whatsapp', on: path === '/channels' },
  ] : [];
  const manage = [
    leadsOthers(user) && { href: '/team', label: t('Team'), icon: 'users', on: path === '/team', locked: !access.features.team },
    admin && { href: '/billing', label: t('Plan & billing'), icon: 'card', on: path === '/billing' },
    admin && { href: '/services', label: t('Expert services'), icon: 'spark', on: path === '/services' },
    { href: '/settings', label: t('Settings'), icon: 'settings', on: path === '/settings' },
    { href: '/tickets', label: t('Support'), icon: 'chat', on: path === '/tickets' }, // always last: the everyday screens come first
  ].filter(Boolean);

  const sections = [
    { id: 'calling', title: t('Calling'), icon: 'phone', items: links },
    { id: 'sales', title: t('Sales'), icon: 'pipeline', items: sales },
    { id: 'tools', title: t(setupOf(user).industry === 'real_estate' ? 'Real estate' : 'Tools'), icon: setupOf(user).industry === 'real_estate' ? 'building' : 'calendar', items: realty },
    { id: 'messaging', title: t('Messaging'), icon: 'mail', items: messaging },
    { id: 'connect', title: t('Connect apps'), icon: 'plug', items: connect },
    { id: 'manage', title: t('Manage'), icon: 'settings', items: manage },
  ].filter(x => x.items.length);
  // The section of the page you're on is open (computers, where the menu is always there). On phones ≡ starts with headings only.
  const here = sections.find(x => x.items.some(l => l.on))?.id ?? null;
  const [shownFor, setShownFor] = useState(undefined);
  if (shownFor !== here) { setShownFor(here); setSection(here); }

  const trialPercent = access.plan === 'trial' ? Math.max(4, Math.min(100, (access.daysLeft / TRIAL_DAYS) * 100)) : 100;

  return (
    <I18nProvider lang={lang} dict={dict}>
    <SessionProvider value={user}>
      <ToastProvider>
      <SignOutProvider name={user.name}>
        <div className="shell">
          <header className="mobile-bar">
            <button className="menu-btn" onClick={() => setMenuOpen(true)} aria-label={t('Open menu')} aria-expanded={menuOpen} aria-controls="app-menu">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <Link href="/" className="brand" aria-label={t('TAG CRM home')}><BrandMark /></Link>
            <span className="mobile-title">{sections.flatMap(x => x.items).find(l => l.on)?.label ?? ''}</span>
            <Link href="/settings" aria-label={t('Your profile and settings')}><Avatar name={user.name} size="sm" /></Link>
          </header>
          <div className={'menu-backdrop' + (menuOpen ? ' open' : '')} onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside id="app-menu" className={'sidebar' + (menuOpen ? ' open' : '')} onClick={e => { if (e.target.closest('a')) setMenuOpen(false); }}>
            <button className="menu-close" onClick={() => setMenuOpen(false)} aria-label={t('Close menu')}><Icon name="x" /></button>
            <Link href="/" className="brand"><BrandMark /><span><CrmWord /><small>{user.hasLogo && <img className="co-logo" src={`/api/company/logo?v=${new Date(user.logoUpdatedAt).getTime()}`} alt="" />}{user.companyName}</small></span></Link>
            {user.panelLink && <Link href="/admin" className="nav-head admin-link"><Icon name="shield" /><span className="txt">Admin panel</span></Link>}
            {sections.map(({ id, title, icon, items }) => {
              const open = section === id;
              return (
                <Fragment key={id}>
                  <button type="button" className={'nav-head' + (open ? ' open' : '') + (items.some(l => l.on) ? ' here' : '')} onClick={() => setSection(open ? null : id)} aria-expanded={open} aria-controls={'nav-' + id}>
                    <Icon name={icon} /><span className="txt">{title}</span>
                    <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                  <nav id={'nav-' + id} className={'nav' + (open ? '' : ' shut')} aria-label={title}>
                    {items.map(l => <Link key={l.href} href={l.href} className={l.on ? 'on' : ''}><Icon name={l.icon} /><span className="txt">{l.label}</span>{l.locked && <span className="lock">{PLAN_NAMES.team}</span>}</Link>)}
                  </nav>
                </Fragment>
              );
            })}
            {CHAT_BOT && <div className="ai-card">
              <span className="ai-dot" />
              <div><strong>{t('Ask TAG is on')}</strong><small>{t('Ranking leads live')} · <kbd>⌘K</kbd></small></div>
            </div>}
            <div className="side-foot">
              {admin && (
                <div className="plan-box">
                  <div className="top"><strong>{t(access.planName)}</strong><span>{access.active ? plural(t, access.daysLeft, '{n} day left', '{n} days left') : t(access.notStarted ? 'Not started' : 'Ended')}</span></div>
                  <div className="meter"><span style={{ width: (access.active ? trialPercent : 0) + '%' }} /></div>
                  <Link href="/billing" className="btn btn-primary">{t(access.notStarted ? 'Start free trial' : access.autopay ? 'Manage plan' : access.plan === 'trial' || !access.active ? 'Choose a plan' : 'Manage plan')}</Link>
                </div>
              )}
              <SideSignOut />
              <div className="me">
                <Avatar name={user.name} size="sm" />
                <Link href="/settings" className="who" title={t('Your profile and settings')}><strong>{user.name}</strong><small>{user.email}</small></Link>
              </div>
            </div>
          </aside>
          <main className="main">
            <BlueBall className="ball-main" follow chart={path === '/analytics' || path === '/reports'} />
            {notice && <Announcement notice={notice} />}
            {access.notStarted && path !== '/billing' && (
              <div className="notice info" style={{ marginBottom: 18 }}>
                <Icon name="clock" />
                <div className="grow"><strong>{t('Your 5-day free trial is ready.')}</strong> {t('Set up auto-pay to start it. You pay nothing today and can cancel anytime.')}</div>
                {admin && <Link href="/billing" className="btn btn-dark btn-sm">{t('Start free trial')}</Link>}
              </div>
            )}
            {!access.active && !access.notStarted && (
              <div className="notice danger" style={{ marginBottom: 18 }}>
                <Icon name="alert" />
                <div className="grow"><strong>{t(access.plan === 'trial' ? 'Your free trial has ended.' : 'Your plan has ended.')}</strong> {t('You can still see your leads, but calling and importing are paused.')}</div>
                {admin ? <Link href="/billing" className="btn btn-dark btn-sm">{t('Choose a plan')}</Link> : <span>{t('Ask your account owner to renew.')}</span>}
              </div>
            )}
            {access.active && access.plan === 'trial' && access.daysLeft <= 3 && admin && path !== '/billing' && (
              <div className="notice" style={{ marginBottom: 18 }}>
                <Icon name="clock" />
                <div className="grow">{plural(t, access.daysLeft, 'Your free trial ends in {n} day.', 'Your free trial ends in {n} days.')} {t(access.autopay ? 'Your plan then continues by auto-pay. You can cancel anytime before that.' : 'Pick a plan to keep calling without a break.')}</div>
                <Link href="/billing" className="btn btn-dark btn-sm">{t(access.autopay ? 'Manage plan' : 'See plans')}</Link>
              </div>
            )}
            {!user.emailVerifiedAt && <VerifyBanner email={user.email} />}
            {user.mustSetup2fa ? <TwoFactorGate /> : children}
          </main>
        </div>
        {!user.mustSetup2fa && <Assistant />}
      </SignOutProvider>
      </ToastProvider>
    </SessionProvider>
    </I18nProvider>
  );
}

function SideSignOut() {
  const t = useT();
  const signOut = useSignOut();
  return <button className="side-signout" onClick={signOut}><Icon name="logout" /><span className="txt">{t('Sign out')}</span></button>;
}

// A message from us to every customer, written in the admin panel. Once someone closes it, it stays closed on that device.
function Announcement({ notice }) {
  const t = useT();
  const [hidden, setHidden] = useState(true); // until we know (in the browser) whether it was closed before
  useEffect(() => { try { setHidden(localStorage.getItem('tag:notice') === notice.id); } catch { setHidden(false); } }, [notice.id]);
  if (hidden) return null;
  const close = () => { try { localStorage.setItem('tag:notice', notice.id); } catch { /* private window: closed until reload */ } setHidden(true); };
  return (
    <div className={'notice verify-banner ' + (notice.important ? 'danger' : 'info')} style={{ marginBottom: 18 }} role="status">
      <Icon name={notice.important ? 'alert' : 'info'} />
      <div className="grow">{notice.text}</div>
      <button className="icon-btn" onClick={close} aria-label={t('Hide for now')}><Icon name="x" /></button>
    </div>
  );
}

// Reminds people to confirm their email (needed for password resets). Hidden for this visit once closed.
function VerifyBanner({ email }) {
  const toast = useToast();
  const t = useT();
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
      toast(r.emailReady ? t('Link sent to {email}. Check your inbox and spam folder.', { email }) : t('Email isn’t set up on this server yet, so the link was written to the server log.'));
    } catch (e) { toast(t(e.message), true); }
    setBusy(false);
  }
  function close() { sessionStorage.setItem('tag:verify-hidden', '1'); setHidden(true); }
  return (
    <div className="notice info verify-banner" style={{ marginBottom: 18 }}>
      <Icon name="mail" />
      <div className="grow"><strong>{t('Please verify your email.')}</strong> {t('We sent a link to {email}. It lets you reset your password if you ever forget it.', { email })}</div>
      <button className="btn btn-dark btn-sm" onClick={resend} disabled={busy}>{t(busy ? 'Sending…' : 'Send link again')}</button>
      <button className="icon-btn" onClick={close} aria-label={t('Hide for now')}><Icon name="x" /></button>
    </div>
  );
}
