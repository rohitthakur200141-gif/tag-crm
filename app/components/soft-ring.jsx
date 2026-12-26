'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from './icons';

// The soft 3D ring on the sign-in and sign-out screens (styles: app/soft.css): a raised button sitting in a pressed-in
// channel, with an arc travelling around it.
// state: 'idle' slow arc · 'busy' faster · 'done' the ring closes and a tick draws itself ·
//        'open' the ring empties and the tick turns back into the picture (signing out) · 'bad' a short shake
export default function SoftRing({ state = 'idle', icon = 'finger' }) {
  const arc = useRef(null);
  // One endless turn, made faster or slower, so the arc never jumps.
  useEffect(() => { arc.current?.getAnimations?.()[0]?.updatePlaybackRate(state === 'busy' ? 3 : 1); }, [state]);
  return (
    <div className="soft-ring" data-state={state} aria-hidden="true">
      <svg className="ring-arc" viewBox="0 0 120 120">
        <defs><linearGradient id="ring-fade" gradientUnits="userSpaceOnUse" x1="112" y1="54" x2="84" y2="106"><stop offset="0" stopColor="var(--spark)" stopOpacity=".12" /><stop offset=".8" stopColor="var(--spark)" /></linearGradient></defs>
        <g ref={arc}><circle cx="60" cy="60" r="51.5" pathLength="100" stroke="url(#ring-fade)" /></g>
      </svg>
      <span className="ring-knob">
        <Icon name={icon} strokeWidth={1.35} />
        <svg className="ring-tick" viewBox="0 0 24 24"><path d="M4.8 12.8l4.7 4.6L19.4 7" pathLength="1" /></svg>
      </span>
    </div>
  );
}

// Text that changes softly: the old words lift away while the new ones rise into place.
export function SwapText({ as: Tag = 'div', className = '', children }) {
  const [now, setNow] = useState(children);
  const [old, setOld] = useState(null);
  if (now !== children) { setOld(now); setNow(children); }
  useEffect(() => {
    if (old === null) return;
    const timer = setTimeout(() => setOld(null), 420);
    return () => clearTimeout(timer);
  }, [old]);
  return (
    <Tag className={'swap ' + className}>
      {old !== null && <span className="swap-old" aria-hidden="true">{old}</span>}
      <span className={old !== null ? 'swap-new' : undefined}>{now}</span>
    </Tag>
  );
}

export const pause = ms => new Promise(done => setTimeout(done, ms));
export const wantsStill = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
