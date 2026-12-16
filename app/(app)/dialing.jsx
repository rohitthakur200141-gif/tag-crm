'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '../components/icons';
import { Modal } from '../components/ui';

// Calling through the person's own phone: their dialer on a phone, Phone Link on Windows,
// iPhone on a Mac, or a QR code to dial from the phone. The CRM times the call and asks
// how it went when they come back.

export function useDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const q = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setDesktop(q.matches);
    update();
    q.addEventListener('change', update);
    return () => q.removeEventListener('change', update);
  }, []);
  return desktop;
}

export const minutesText = s => (s < 60 ? 'under a minute' : `about ${Math.round(s / 60)} min`);
export const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// The call in progress is also kept on the device, so if the phone closes TAG CRM during a long call,
// it still asks how it went when it opens again (pendingCall). Older than 4 hours: forgotten.
const PENDING = 'tag.crm.call';
const remember = meta => { try { meta ? localStorage.setItem(PENDING, JSON.stringify(meta)) : localStorage.removeItem(PENDING); } catch { /* private mode */ } };
export function pendingCall() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) || 'null');
    if (p?.leadId && Date.now() - p.start < 4 * 36e5) return p;
  } catch { /* ignore */ }
  remember(null);
  return null;
}
export const forgetPendingCall = () => remember(null);

// Watches a call started from the CRM. While the call is on, the page is hidden (phone) or
// another window has focus (laptop); when the person comes back, onReturn(seconds) runs.
export function useCallWatch(onReturn) {
  const [call, setCall] = useState(null); // { start, left }
  const [, tick] = useState(0);
  const back = useRef(onReturn);
  back.current = onReturn;

  useEffect(() => {
    if (!call) return;
    const timer = setInterval(() => tick(t => t + 1), 1000);
    const away = () => setCall(c => (c && !c.left ? { ...c, left: true } : c));
    const returned = () => {
      if (document.visibilityState !== 'visible') return;
      setCall(c => {
        if (!c?.left) return c;
        const seconds = Math.round((Date.now() - c.start) / 1000);
        // Very short trips away (a misclick, a notification) don't count as a call.
        if (seconds < 5) return { ...c, left: false };
        remember(null);
        setTimeout(() => back.current(seconds), 0);
        return null;
      });
    };
    const visibility = () => (document.visibilityState === 'hidden' ? away() : returned());
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', away);
    window.addEventListener('focus', returned);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', away);
      window.removeEventListener('focus', returned);
    };
  }, [call]);

  return {
    call,
    seconds: call ? Math.round((Date.now() - call.start) / 1000) : 0,
    // meta: { leadId, name }, so the call can be picked up again if the app is closed during it.
    start: meta => { const start = Date.now(); setCall({ start, left: false }); if (meta?.leadId) remember({ ...meta, start }); },
    // "Call ended" button, for when the window never lost focus.
    end: () => { if (call) { const s = Math.round((Date.now() - call.start) / 1000); setCall(null); remember(null); onReturn(s); } },
    cancel: () => { setCall(null); remember(null); },
  };
}

export function CallBar({ name, seconds, onEnd, onCancel }) {
  return (
    <div className="call-bar rise" role="status">
      <span className="live-dot" aria-hidden="true" />
      <div className="grow"><strong>Calling {name}</strong><small>{clock(seconds)} · come back here when you hang up</small></div>
      <button className="btn btn-primary btn-sm" onClick={onEnd}>Call ended</button>
      <button className="icon-btn dark" onClick={onCancel} aria-label="Didn't call"><Icon name="x" /></button>
    </div>
  );
}

// QR code of the number: scan with the phone camera and the dialer opens with it typed in.
export function DialFromPhone({ lead, onClose, onGuide }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    import('qrcode').then(QR => QR.toDataURL('tel:' + lead.phone.replace(/[^\d+]/g, ''), { margin: 1, width: 440, color: { dark: '#4a0819', light: '#ffffff' } }))
      .then(url => live && setSrc(url)).catch(() => {});
    return () => { live = false; };
  }, [lead.phone]);

  return (
    <Modal title={`Call ${lead.name} from your phone`} onClose={onClose}>
      <p className="hint" style={{ margin: 0 }}>Point your phone camera at the code and tap the number that appears. Your dialer opens with it typed in.</p>
      <div className="qr-box">
        {src ? <img src={src} alt={'QR code to call ' + lead.phone} width={220} height={220} /> : <span className="spinner" />}
        <strong>{lead.phone}</strong>
      </div>
      <p className="hint" style={{ margin: 0 }}>Keep this tab open. When you hang up, come back here and note how it went.</p>
      <div className="row">
        <button className="btn btn-ghost" onClick={onGuide}><Icon name="info" />Call from this laptop instead</button>
        <button className="btn btn-primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}

const STEPS = {
  windows: [
    ['Open Phone Link', 'Press Start and search for "Phone Link". It comes with Windows 10 and 11. If it is missing, get it free from the Microsoft Store.'],
    ['Pair your phone', 'Android: install "Link to Windows" from the Play Store and scan the code Phone Link shows. iPhone: choose iPhone in Phone Link (Windows 11) and pair over Bluetooth.'],
    ['Allow calls', 'Open the Calls tab in Phone Link and allow the permissions it asks for on your phone. Your laptop needs Bluetooth.'],
    ['Click Call in TAG CRM', 'The first time, Windows asks which app should make calls. Choose Phone Link and tick "Always". You talk through the laptop speakers and mic, or a headset.'],
  ],
  mac: [
    ['Same Apple ID', 'Sign in to your iPhone and Mac with the same Apple ID, on the same Wi-Fi.'],
    ['Allow calls', 'On the iPhone: Settings, Phone, Calls on Other Devices. Turn on your Mac.'],
    ['Click Call in TAG CRM', 'Your Mac rings the number through the iPhone. Choose FaceTime if asked.'],
  ],
};

export function PhoneLinkGuide({ onClose }) {
  const [os, setOs] = useState('windows');
  useEffect(() => { if (/Mac/i.test(navigator.platform || navigator.userAgent)) setOs('mac'); }, []);
  return (
    <Modal title="Call from your laptop" onClose={onClose}>
      <p className="hint" style={{ margin: 0 }}>Calls still go through your own phone and SIM, so there is nothing extra to pay. Set this up once.</p>
      <div className="segmented" role="tablist" style={{ margin: "14px 0 4px" }}>
        <button role="tab" aria-selected={os === 'windows'} className={os === 'windows' ? 'on' : ''} onClick={() => setOs('windows')}>Windows</button>
        <button role="tab" aria-selected={os === 'mac'} className={os === 'mac' ? 'on' : ''} onClick={() => setOs('mac')}>Mac</button>
      </div>
      <ol className="guide-steps">
        {STEPS[os].map(([title, body]) => <li key={title}><strong>{title}</strong><span>{body}</span></li>)}
      </ol>
      <p className="hint" style={{ margin: 0 }}>No Bluetooth? Use <b>Scan to dial</b> on any lead to call from your phone instead.</p>
      <div className="row"><button className="btn btn-primary" onClick={onClose}>Got it</button></div>
    </Modal>
  );
}
