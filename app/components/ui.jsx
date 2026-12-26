'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { makeT } from '@/lib/i18n/translate';
import { langInfo } from '@/lib/i18n/languages';
import { setVoiceLanguage } from './voice';
import { setupOf } from '@/lib/industries';
import Icon from './icons';
import { createPortal } from 'react-dom';

// ---------- API ----------
export async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    // Every write is JSON (the server refuses other writes), even a DELETE with no body.
    headers: method !== 'GET' || body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : method !== 'GET' ? '{}' : undefined,
  });
  // Signed out: to the sign-in page. In the admin panel: load the page again, which then shows its door.
  if (response.status === 401) { if (path.startsWith('/api/admin/')) window.location.reload(); else window.location.assign('/login'); throw new Error('Please sign in.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

// ---------- language ----------
// The words for the chosen language come from the server (lib/i18n/server.js: only that one language is sent).
// const t = useT(); t('Call queue'), t('Hello, {name}', { name }). Unknown text stays in English.
const I18n = createContext({ lang: 'en', t: makeT({}) });
export function I18nProvider({ lang = 'en', dict, children }) {
  const value = useMemo(() => ({ lang, t: makeT(dict) }), [lang, dict]);
  // Set before any child speaks (children's effects run before this provider's).
  if (typeof window !== 'undefined') setVoiceLanguage(langInfo(lang).speech);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}
export const useT = () => useContext(I18n).t;
export const useLang = () => useContext(I18n).lang;

// ---------- session ----------
const Session = createContext(null);
export const SessionProvider = ({ value, children }) => <Session.Provider value={value}>{children}</Session.Provider>;
export const useSession = () => useContext(Session);
export const isAdmin = user => user?.role === 'owner' || user?.role === 'admin';
// Owners, admins, and managers who lead a team: people who see and assign others' work.
export const leadsOthers = user => isAdmin(user) || (user?.role === 'manager' && (user.scope?.length ?? 0) > 1);

// ---------- toast ----------
const ToastContext = createContext(() => {});
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef();
  const show = useCallback((message, bad = false) => {
    clearTimeout(timer.current);
    setToast({ message, bad });
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && <div className={'toast' + (toast.bad ? ' bad' : '')} role="status"><Icon name={toast.bad ? 'alert' : 'check'} />{toast.message}</div>}
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

// ---------- bits ----------
// The colour of the initials: jewel tones that read well on the soft white button behind them (app/soft.css).
const AVATAR_COLORS = ['#1f438f', '#12529c', '#5c3a88', '#2f5c4c', '#7a3b1e', '#2c3647', '#0b5f69', '#8a2f55'];
export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase();
}
export function Avatar({ name, size = '' }) {
  let hash = 0;
  for (const c of String(name)) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return <span className={'avatar ' + size} style={{ '--c': AVATAR_COLORS[hash % AVATAR_COLORS.length] }}>{initials(name)}</span>;
}

// The company's own lead stages: [{ id: name, name, type, color }].
export function useStages() {
  const user = useContext(Session);
  return setupOf(user).stages.map(x => ({ ...x, id: x.name }));
}
export function StatusPill({ status }) {
  const stages = useStages();
  const color = stages.find(x => x.name === status)?.color ?? '#475569';
  return <span className="pill tone" style={{ '--c': color }}>{status}</span>;
}

export function Modal({ title, children, onClose, wide = false }) {
  useEffect(() => {
    const key = e => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  // Rendered at the end of <body> so an animated parent can't trap the fixed overlay.
  return createPortal(
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose?.()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Empty({ icon = 'list', title, children, action }) {
  return (
    <div className="empty rise">
      <div className="icon"><Icon name={icon} /></div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export const rupees = n => '₹' + Number(n).toLocaleString('en-IN');

export function relativeTime(iso) {
  const diff = new Date(iso) - Date.now();
  const abs = Math.abs(diff);
  const fmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 36e5) return fmt.format(Math.round(diff / 6e4), 'minute');
  if (abs < 864e5) return fmt.format(Math.round(diff / 36e5), 'hour');
  return fmt.format(Math.round(diff / 864e5), 'day');
}
