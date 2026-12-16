'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from './ui';

// The installable phone app: service worker, "Install app" and push notifications.

let deferredPrompt = null;
const listeners = new Set();
const announce = () => listeners.forEach(fn => fn());

// Called once by the app shell.
export function startPwa() {
  if (typeof window === 'undefined' || window.__tagPwa) return;
  window.__tagPwa = true;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; announce(); });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; announce(); });
}

export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);
const isIos = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.MSStream;

// { installed, canInstall, ios, install() }
export function useInstall() {
  const [, bump] = useState(0);
  useEffect(() => { const fn = () => bump(n => n + 1); listeners.add(fn); return () => listeners.delete(fn); }, []);
  const [state, setState] = useState({ installed: false, ios: false });
  useEffect(() => { setState({ installed: isStandalone(), ios: isIos() }); }, []);
  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    deferredPrompt = null; announce();
    return outcome === 'accepted';
  }, []);
  return { ...state, canInstall: Boolean(deferredPrompt), install };
}

function keyBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

// { supported, permission, on, busy, enable(), disable(), test() }
export function usePush() {
  const [s, setS] = useState({ supported: false, permission: 'default', on: false, busy: false });
  const refresh = useCallback(async () => {
    const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!supported) { setS(x => ({ ...x, supported: false })); return; }
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    const sub = await reg?.pushManager.getSubscription().catch(() => null);
    setS(x => ({ ...x, supported: true, permission: Notification.permission, on: Boolean(sub) }));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const enable = useCallback(async () => {
    setS(x => ({ ...x, busy: true }));
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error(permission === 'denied' ? 'Notifications are blocked for TAG CRM in this browser’s settings.' : 'Notifications weren’t allowed.');
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await api('/api/push/key');
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
    } finally { setS(x => ({ ...x, busy: false })); await refresh(); }
  }, [refresh]);

  const disable = useCallback(async () => {
    setS(x => ({ ...x, busy: true }));
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) { await api('/api/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
    } finally { setS(x => ({ ...x, busy: false })); await refresh(); }
  }, [refresh]);

  const test = useCallback(() => api('/api/push/test', { method: 'POST', body: {} }), []);
  return { ...s, enable, disable, test };
}
