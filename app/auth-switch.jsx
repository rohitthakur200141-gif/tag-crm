'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import AuthForm from './auth-form';

// Sign in and sign up on one card: the switch at the top slides between them without loading a new page.
// pages: { login, signup }, each with what AuthForm needs (app/auth-pages.jsx). start: the page that was opened.
export default function AuthSwitch({ start, pages, ...shared }) {
  const path = usePathname().slice(1);
  const at = Object.hasOwn(pages, path) ? path : start;
  const { tab, ...page } = pages[at];
  useEffect(() => { document.title = tab; }, [tab]);
  function onSwitch(to) {
    // The language and the business type chosen on the website stay; one-off messages in the address don't.
    const now = new URLSearchParams(window.location.search), keep = new URLSearchParams();
    for (const name of ['lang', 'industry']) if (now.has(name)) keep.set(name, now.get(name));
    window.history.pushState(null, '', `/${to}${keep.size ? '?' + keep : ''}`);
  }
  return <AuthForm {...shared} {...page} at={at} onSwitch={onSwitch} />;
}
