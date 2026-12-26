'use client';
import { useEffect } from 'react';

// The glass answers the mouse and the finger: light under the pointer, a small tilt on tiles, a ring of light from where a
// button is pressed. This only sets the numbers; how it looks is in soft.css (--shine, --rx, --ry). Off for people who ask
// their device for less motion.
const LIT = 'button, a, summary, label, .deal-card, .channel, .recipe, .perm-row';
const TILT = '.stat, .tile, .kpi, .source-card, .tpl-card, .prop-card, .plan';

export default function GlassLight() {
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)'), stop = new AbortController(), on = { passive: true, signal: stop.signal };
    let lit = null, tile = null, frame = 0;
    const clear = el => { for (const name of ['--gx', '--gy', '--rx', '--ry']) el?.style.removeProperty(name); };
    const set = (el, e, turn) => {
      const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      el.style.setProperty('--gx', x.toFixed(0) + 'px'); el.style.setProperty('--gy', y.toFixed(0) + 'px');
      if (!turn) return;
      const most = Math.min(5, 900 / b.width); // a wide card turns less, so its edges move about the same
      el.style.setProperty('--ry', ((x / b.width - .5) * 2 * most).toFixed(2) + 'deg'); el.style.setProperty('--rx', ((.5 - y / b.height) * 2 * most).toFixed(2) + 'deg');
    };
    const move = e => {
      if (e.pointerType !== 'mouse') return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const a = still.matches ? null : e.target.closest?.(LIT) ?? null, b = still.matches ? null : e.target.closest?.(TILT) ?? null;
        if (a !== lit) { clear(lit); lit = a; }
        if (b !== tile) { clear(tile); tile = b; }
        if (b) set(b, e, true);
        if (a && a !== b) set(a, e, false);
      });
    };
    const press = e => {
      const el = e.target.closest?.(LIT);
      if (!el?.animate || still.matches || e.repeat || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      const b = el.getBoundingClientRect(), x = e.type === 'keydown' ? b.width / 2 : e.clientX - b.left, y = e.type === 'keydown' ? b.height / 2 : e.clientY - b.top;
      const far = Math.hypot(Math.max(x, b.width - x), Math.max(y, b.height - y));
      el.style.setProperty('--tap-x', x.toFixed(0) + 'px'); el.style.setProperty('--tap-y', y.toFixed(0) + 'px');
      el.animate([{ '--wave': '0px', '--wave-a': .7 }, { '--wave': (far + 20).toFixed(0) + 'px', '--wave-a': 0 }], { duration: 640, easing: 'cubic-bezier(.2, .6, .3, 1)' });
    };
    document.addEventListener('pointermove', move, on);
    document.addEventListener('pointerdown', press, on);
    document.addEventListener('keydown', press, on);
    document.documentElement.addEventListener('pointerleave', () => { cancelAnimationFrame(frame); clear(lit); clear(tile); lit = tile = null; }, on);
    return () => { stop.abort(); cancelAnimationFrame(frame); clear(lit); clear(tile); };
  }, []);
  return null;
}
