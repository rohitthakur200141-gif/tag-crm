'use client';
import { useEffect, useRef, useState } from 'react';

// The blue particle ball from the marketing website (TAG-CRM-front/components/particles.js), slimmed down for a
// work app: fewer points, at most 30 frames a second, slower when nobody is moving the mouse, and stopped when it
// is off screen, the tab is hidden, the device asks for less motion, or the person switched it off (Settings).
const KEY = 'tag.ball.still';
export const ballIsStill = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export function setBallStill(still) {
  try { localStorage.setItem(KEY, still ? '1' : '0'); } catch { /* private window: lasts until reload */ }
  window.dispatchEvent(new CustomEvent('tag:ball', { detail: still }));
}

const { sin, cos, PI, sqrt, min, max, exp, hypot, floor } = Math;
const clamp = (n, a = 0, b = 1) => max(a, min(b, n));
const smooth = n => clamp(n) ** 2 * (3 - 2 * clamp(n));
const lerp = (a, b, t) => a + (b - a) * t;
const COLOURS = [[33, 67, 213], [5, 123, 229], [3, 171, 184], [73, 57, 190]];

// The same points every time: a round shell with a few strays, and a rising bar chart to turn into.
function makePoints(count) {
  let seed = 171;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = () => rand() + rand() + rand() - 1.5;
  return Array.from({ length: count }, (_, j) => {
    const a = rand() * 2 * PI, v = rand() * 2 - 1, r = sqrt(1 - v * v);
    let d = 1 + noise() * 0.064;
    if (j % 9 === 0) d *= rand();
    if (j % 23 === 0) d += rand() * 0.21;
    const bar = j % 10 < 2 ? 0 : j % 10 < 5 ? 1 : 2;
    let chart = [(bar - 1) * 0.6 + (rand() - 0.5) * 0.33, 0.7 - rand() * (0.47 + bar * 0.44), (rand() - 0.5) * 0.31];
    if (j % 6 === 0) { const t = rand(); chart = [t * 1.7 - 0.88, -0.07 - 0.97 * t * t, 0]; }
    return {
      ball: [r * cos(a) * d, v * d, r * sin(a) * d], chart: chart.map(x => x + noise() * 0.03),
      a, light: rand(), colour: j % 7 < 3 ? 0 : j % 7 < 5 ? 1 : j % 7 === 5 ? 2 : 3, size: 1.3 + rand() ** 3 * 2.5 + (j % 53 === 0 ? 2.6 : 0),
    };
  });
}

function glowSheet() {
  const sheet = document.createElement('canvas');
  sheet.width = 36; sheet.height = 36 * COLOURS.length;
  const c = sheet.getContext('2d');
  COLOURS.forEach((rgb, i) => {
    const y = i * 36 + 18, g = c.createRadialGradient(18, y, 0, 18, y, 16);
    for (const [at, alpha] of [[0, 1], [0.26, 1], [0.36, 0.74], [0.49, 0.19], [1, 0]]) g.addColorStop(at, `rgba(${rgb.join(',')},${alpha})`);
    c.fillStyle = g; c.fillRect(2, y - 16, 32, 32);
  });
  return sheet;
}

// points: how many dots. follow: sits behind the page's header, wherever that is.
// chart: the ball turns into a growth chart for a few seconds when the page opens, then back.
export default function BlueBall({ className = '', points: wanted = 3400, follow = false, chart = false }) {
  const box = useRef(null), canvas = useRef(null);
  const state = useRef({ showChartUntil: 0 });
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(ballIsStill());
    const changed = e => setStill(e.detail);
    window.addEventListener('tag:ball', changed);
    return () => window.removeEventListener('tag:ball', changed);
  }, []);
  useEffect(() => { state.current.showChartUntil = chart ? performance.now() + 5200 : 0; state.current.wake?.(); }, [chart]);

  useEffect(() => {
    const el = box.current, field = canvas.current, ctx = field.getContext('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const list = makePoints(innerWidth < 730 ? floor(wanted * 0.6) : wanted), sheet = glowSheet();
    let playing = !reduce.matches && !still, visible = true, frame = 0, last = 0, time = 0, placedAt = 0, movedAt = 0;
    let form = 0, pointer = null, strength = 0, fx = 0, fy = 0, dx = 0, dy = 0;

    const size = () => {
      const px = max(1, floor(el.clientWidth * min(devicePixelRatio || 1, el.clientWidth > 420 ? 1.35 : 2)));
      if (field.width !== px || field.height !== px) { field.width = field.height = px; return true; }
      return false;
    };
    // Keep the ball on the page's header, which moves down when a notice shows above it. It never starts above the
    // header, so nothing cuts its top; cards it reaches below become see-through just there (.card[data-over-ball]).
    // On the very first page it waits until the cards are React's own, or React would find an attribute it did not write.
    const born = performance.now();
    let covered = [];
    const uncover = () => { covered.forEach(card => card.removeAttribute('data-over-ball')); covered = []; };
    const place = now => {
      if (!follow || now - placedAt < 400) return;
      placedAt = now;
      const head = el.parentElement?.querySelector('.page-head');
      const side = el.clientHeight, radius = side * 0.43; // the dots reach a little past the ball's own edge (0.36)
      let start = 0; // counted from the main area, also when a page keeps its header in a box of its own (.brochures-page)
      for (let n = head; n && n !== el.parentElement; n = n.offsetParent) start += n.offsetTop;
      const top = head ? max(start + min(head.offsetHeight, 300) / 2 - side / 2, start - (side / 2 - radius)) : 0;
      el.style.top = `${Math.round(top)}px`;
      if (document.readyState !== 'complete' || now - born < 800) return;
      const b = el.getBoundingClientRect(), x = b.left + side / 2, y = b.top + side / 2;
      const reached = [...el.parentElement.querySelectorAll('.card')].filter(card => {
        const r = card.getBoundingClientRect();
        if (!r.width || hypot(x - clamp(x, r.left, r.right), y - clamp(y, r.top, r.bottom)) >= radius) return false;
        card.style.setProperty('--ball-x', `${Math.round(x - r.left)}px`);
        card.style.setProperty('--ball-y', `${Math.round(y - r.top)}px`);
        card.style.setProperty('--ball-r', `${Math.round(radius)}px`);
        return true;
      });
      covered.forEach(card => { if (!reached.includes(card)) card.removeAttribute('data-over-ball'); });
      reached.forEach(card => card.setAttribute('data-over-ball', ''));
      covered = reached;
    };
    function draw(now) {
      frame = 0;
      if (!visible || document.hidden) return;
      const gap = now - movedAt > 12000 ? 62 : 32;
      if (playing && last && now - last < gap) { request(); return; }
      const dt = clamp(now - last, 0, 70);
      last = now;
      place(now); size();
      if (playing) time += dt * 0.001;
      const goal = playing && now < state.current.showChartUntil && now > state.current.showChartUntil - 4600 ? 1 : 0;
      form += (goal - form) * (1 - exp(-dt * 0.004));
      const m = field.width, q = m * 0.36, mix = smooth(form);
      let near = 0;
      if (playing && pointer) {
        const r = field.getBoundingClientRect(), R = r.width * 0.36;
        const px = (pointer.x - r.left - r.width / 2) / R, py = (pointer.y - r.top - r.height / 2) / R;
        near = (1 - smooth((hypot(px, py) - 1) / 0.5)) * (1 - mix);
        if (near > 0) { fx = lerp(fx, px, 0.4); fy = lerp(fy, py, 0.4); }
      }
      strength = lerp(strength, near, 1 - exp(-dt / 170));
      dx = lerp(dx, strength * fx * 0.15, 0.12); dy = lerp(dy, strength * fy * 0.13, 0.12);
      const rot = (time * 0.17 + 0.48) * (1 - mix) + 0.3 * sin(time * 0.8) * mix, tilt = (0.15 + 0.2 * sin(time * 0.6)) * (1 - mix);
      const c = cos(rot), s = sin(rot), ct = cos(tilt), st = sin(tilt), dot = (m / 440) * (el.clientWidth < 260 ? 1.9 : el.clientWidth < 420 ? 1.62 : 1.3);
      const hx = m / 2 + q * fx, hy = m / 2 + q * fy, reach = q * 0.58;
      ctx.clearRect(0, 0, m, m);
      for (const p of list) {
        const A = lerp(p.ball[0], p.chart[0], mix), B = lerp(p.ball[1], p.chart[1], mix), D = lerp(p.ball[2], p.chart[2], mix);
        const z = D * c - A * s, X = A * c + D * s, Y = B * ct - z * st, Z = z * ct + B * st;
        const w = (1 / (1 - Z * 0.17)) * (1 + 0.02 * sin(time * 1.3 + X * 6 + Y * 3));
        let u = m / 2 + q * (dx + X * w), v = m / 2 + q * (dy + Y * w);
        // The field opens around the mouse.
        if (strength > 0.01) {
          const ex = u - hx, ey = v - hy, far = hypot(ex, ey) || 1;
          if (far < reach) { const push = q * 0.2 * strength * (1 - smooth(far / reach)) / far; u += ex * push; v += ey * push; }
        }
        const pulse = 0.76 + 0.24 * sin(time * (1.7 + p.light * 2) + p.a * 12);
        const r = max(0.4, p.size * dot * (0.83 + 0.26 * Z) * (0.7 + pulse * 0.5));
        ctx.globalAlpha = clamp((0.62 + 0.42 * p.light) * pulse * (0.83 + 0.34 * Z));
        ctx.drawImage(sheet, 2, p.colour * 36 + 2, 32, 32, u - r, v - r, r * 2, r * 2);
      }
      if (playing) request();
    }
    function request() { if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw); }
    state.current.wake = () => { movedAt = performance.now(); request(); };

    const events = new AbortController(), on = { passive: true, signal: events.signal };
    window.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; pointer = { x: e.clientX, y: e.clientY }; movedAt = performance.now(); }, on);
    document.documentElement.addEventListener('pointerleave', () => { pointer = null; }, on);
    document.addEventListener('visibilitychange', request, on);
    reduce.addEventListener('change', () => { playing = !reduce.matches && !still; request(); }, on);
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; request(); });
    seen.observe(el);
    const resized = new ResizeObserver(() => { placedAt = 0; request(); });
    resized.observe(el);
    if (follow && el.parentElement) resized.observe(el.parentElement);
    movedAt = performance.now();
    draw(movedAt); // at once, so the ball is there before heavier things (the robot) load
    // A ball that stands still isn't drawn again and again, so its place is checked once a second instead.
    const check = setInterval(() => { if (!playing && visible && !document.hidden) place(performance.now()); }, 1000);
    return () => { events.abort(); clearInterval(check); seen.disconnect(); resized.disconnect(); cancelAnimationFrame(frame); visible = false; uncover(); };
  }, [wanted, follow, still]);

  return <div ref={box} className={'ball ' + className} aria-hidden="true"><canvas ref={canvas} /></div>;
}
