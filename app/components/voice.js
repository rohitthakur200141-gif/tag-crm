'use client';
// Ask TAG's voice. Uses the owner's custom voice from the server when one is set up, then TAG's own voice
// (also made by the server, English only), otherwise the most natural voice this browser has (Indian English first).

const KEY = 'tag.crm.voice';
let server = null; // which voice the server has: { cloned, tag }, once asked
let onEnd = null; // tells the screen that speaking ended
let turn = 0; // goes up whenever speaking starts or stops, so an older speech knows to end
// The language Ask TAG speaks and listens in (from the person's language setting, e.g. 'hi-IN').
let speechLang = 'en-IN';
export function setVoiceLanguage(code) { speechLang = code || 'en-IN'; }

// style: 'normal' or 'robot' (deep robot: deeper, metallic, a slight echo; an original effect, not a copy of any voice).
export function voiceSettings() {
  try { return { on: true, voice: '', rate: 1, style: 'normal', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { on: true, voice: '', rate: 1, style: 'normal' }; }
}
export const VOICE_STYLES = [['normal', 'Natural'], ['robot', 'Deep robot']];
export function saveVoiceSettings(next) {
  localStorage.setItem(KEY, JSON.stringify({ ...voiceSettings(), ...next }));
}

// Higher is better: neural/natural voices and Indian English sound most human.
function rank(v) {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  let s = 0;
  // Another language than English: only voices that speak it.
  if (!speechLang.startsWith('en')) {
    const want = speechLang.split('-')[0];
    if (!v.lang?.toLowerCase().startsWith(want)) return -100;
    s += v.lang === speechLang ? 40 : 30;
  } else if (v.lang === 'en-IN') s += 40;
  else if (v.lang?.startsWith('en-GB')) s += 18;
  else if (v.lang?.startsWith('en')) s += 12;
  else return -100;
  if (/natural|neural|premium|enhanced|wavenet|studio/.test(n)) s += 50;
  if (/google/.test(n)) s += 25;
  if (/rishi|veena|lekha|isha|neerja|prabhat|heera|ravi|aditi|kajal/.test(n)) s += 20;
  if (/samantha|daniel|karen|moira|serena|ava|zoe|evan/.test(n)) s += 10;
  if (/compact|espeak|novelty|bad news|bells|boing|bubbles|cellos|whisper|zarvox|trinoids|albert|jester|organ|superstar|wobble|fred|junior|ralph|kathy/.test(n)) s -= 80;
  return s;
}

export function englishVoices() {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis.getVoices().filter(v => rank(v) > 0).sort((a, b) => rank(b) - rank(a));
}

// The saved voice if it speaks the current language, else the best one that does (englishVoices() follows the language).
function pickVoice(name) {
  const voices = englishVoices();
  return voices.find(v => v.name === name) ?? voices[0] ?? null;
}

export async function hasCustomVoice() {
  return Boolean((await serverVoice()).cloned);
}
function serverVoice() {
  return server ??= fetch('/api/ai/voice').then(r => (r.ok ? r.json() : Promise.reject())).catch(() => { server = null; return {}; });
}
// TAG's own voice speaks English. A browser voice the person picked (in the list that offers both) comes first.
export async function hasTagVoice() { return speechLang.startsWith('en') && Boolean((await serverVoice()).tag); }
const chosen = s => (s.picked ? s.voice : '');

// One player for everything. Safari only lets a page play sound later if the same player was started by a tap,
// so the first tap or key press plays a moment of silence in it.
const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQgAAAAAAAAAAAAAAA==';
let player = null, playing = null; // playing: ends the current sound (true = finished)
function getPlayer() { return player ??= new Audio(); }
// Call it in a tap or a form being sent: Ask TAG may then speak by itself a moment later on the same page.
export function unlock() {
  if (playing) return Promise.resolve(true);
  const p = getPlayer();
  p.src = SILENCE;
  return p.play().then(() => true, () => false);
}
if (typeof window !== 'undefined') for (const e of ['pointerup', 'keydown']) window.addEventListener(e, () => { unlock(); }, { once: true, capture: true });

export function stopSpeaking() {
  turn++;
  onEnd?.(false); onEnd = null;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if (playing) { player.pause(); playing(false); }
  if (effect) { effect.stop(); effect = null; }
}

// ---------- the deep robot effect (Web Audio) ----------
let ctx = null;
let effect = null; // the sound playing through the effect, so it can be stopped
const AudioCtx = () => (typeof window === 'undefined' ? null : window.AudioContext || window.webkitAudioContext || null);

// Plays recorded audio through: deeper pitch, extra bass, a metallic ring and comb, a compressor and a short echo.
// Resolves true when it finished, false if it was stopped, 'unsupported' if this browser can't do it (then it plays plainly).
async function playRobot(blob) {
  const Ctx = AudioCtx();
  if (!Ctx) return 'unsupported';
  ctx ??= new Ctx();
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  let buffer;
  try { buffer = await ctx.decodeAudioData(await blob.arrayBuffer()); } catch { return 'unsupported'; }
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 0.84; // deeper (and a touch slower, which sounds more powerful)
  const bass = c.createBiquadFilter(); bass.type = 'lowshelf'; bass.frequency.value = 200; bass.gain.value = 7;
  const edge = c.createBiquadFilter(); edge.type = 'peaking'; edge.frequency.value = 2400; edge.Q.value = 1.1; edge.gain.value = 4;
  src.connect(bass).connect(edge);
  const comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 6; comp.attack.value = .004; comp.release.value = .2;
  const out = c.createGain(); out.gain.value = .95;
  comp.connect(out).connect(c.destination);
  // dry voice
  const dry = c.createGain(); dry.gain.value = .72; edge.connect(dry).connect(comp);
  // ring modulator: the classic robot "metal" sound
  const ring = c.createGain(); ring.gain.value = 0;
  const osc = c.createOscillator(); osc.type = 'sine'; osc.frequency.value = 42; osc.connect(ring.gain); osc.start();
  const ringMix = c.createGain(); ringMix.gain.value = .42; edge.connect(ring).connect(ringMix).connect(comp);
  // short comb filter: a hollow, metallic body
  const comb = c.createDelay(.05); comb.delayTime.value = .0085;
  const fb = c.createGain(); fb.gain.value = .38; comb.connect(fb).connect(comb);
  const combMix = c.createGain(); combMix.gain.value = .28; edge.connect(comb).connect(combMix).connect(comp);
  // a slight echo, like a big room
  const echo = c.createDelay(1); echo.delayTime.value = .13;
  const echoMix = c.createGain(); echoMix.gain.value = .16; out.connect(echo).connect(echoMix).connect(c.destination);
  return new Promise(resolve => {
    let done = false;
    const finish = ok => { if (done) return; done = true; try { osc.stop(); } catch { /* stopped */ } setTimeout(() => { out.disconnect(); echoMix.disconnect(); }, 400); if (effect?.src === src) effect = null; resolve(ok); };
    src.onended = () => finish(true);
    effect = { src, stop: () => { try { src.stop(); } catch { /* stopped */ } finish(false); } };
    src.start();
  });
}

// Plays an audio file (a greeting or the custom voice) in the chosen style.
async function playBlob(blob, style = voiceSettings().style, rate = 1) {
  if (style === 'robot') {
    const played = await playRobot(blob);
    if (played !== 'unsupported') return played;
  }
  const url = URL.createObjectURL(blob);
  const p = getPlayer();
  const ok = await new Promise(resolve => {
    playing = resolve;
    p.onended = () => resolve(true); p.onerror = () => resolve(false);
    p.src = url; p.playbackRate = rate;
    p.play().catch(() => resolve(false));
  });
  playing = null; p.onended = p.onerror = null;
  URL.revokeObjectURL(url);
  return ok;
}

// Two short sentences together, a long one alone: quick to start, and natural to listen to.
const sentencesOf = text => (text.replace(/\b(Dr|Mr|Mrs|Ms|Rs)\./g, '$1').replace(/\n+/g, '. ').match(/(?:[^.!?]|\.(?=\d))+[.!?]*/g) ?? [text]).map(s => s.trim()).filter(s => /[\p{L}\d]/u.test(s));
function pieces(text) {
  const out = [];
  for (const s of sentencesOf(text)) {
    if (out.length > 1 && out.at(-1).length + s.length < 180) out[out.length - 1] += ' ' + s;
    // Too long for one go: split at a comma or a space.
    else out.push(...(s.length <= 300 ? [s] : s.match(/.{1,280}(?:[,;]\s|\s|$)/g) ?? [s]));
  }
  return out;
}

// Speaks with TAG's voice, getting the next piece while one plays. Returns what is left to say if the server
// can't keep up or this browser refuses, so the browser's own voice can finish it.
async function tagSpeak(text, settings, mine) {
  const list = pieces(text);
  const get = i => (i < list.length ? fetch('/api/ai/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: list[i] }), signal: AbortSignal.timeout(i ? 20000 : 9000) })
    .then(r => (r.ok ? r.blob() : null)).catch(() => null) : null);
  let next = get(0);
  for (let i = 0; i < list.length; i++) {
    const sound = await next;
    if (mine !== turn) return '';
    if (!sound) return list.slice(i).join(' ');
    next = get(i + 1);
    const ok = await playBlob(sound, settings.style, settings.rate || 1);
    if (mine !== turn) return '';
    if (!ok) return list.slice(i).join(' ');
  }
  return '';
}

// Whether the browser lets this page speak before the person taps anything (after a sign-in, some do).
export async function maySpeakNow() {
  if (!chosen(voiceSettings()) && (await hasCustomVoice() || await hasTagVoice())) return unlock();
  if (typeof speechSynthesis === 'undefined') return Promise.resolve(false);
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance('a');
    u.volume = 0; u.rate = 2;
    const end = ok => { clearTimeout(timer); u.onstart = u.onerror = u.onend = null; if (!ok) speechSynthesis.cancel(); resolve(ok); };
    const timer = setTimeout(() => end(false), 1500);
    u.onend = () => end(true); u.onerror = () => end(false);
    speechSynthesis.speak(u);
  });
}

// Speak text. Resolves when finished (or right away if voice is off). onState(true/false) for animations.
export async function speak(text, { onState, force = false } = {}) {
  const settings = voiceSettings();
  if (!text || (!settings.on && !force)) return;
  stopSpeaking();
  const mine = turn;
  onEnd = onState;
  onState?.(true);
  try {
    if (await hasCustomVoice()) {
      const r = await fetch('/api/ai/voice', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
      if (mine !== turn) return;
      if (r.ok) { await playBlob(await r.blob(), settings.style); return; }
    }
    // Names or words in another script are left to the browser's voice.
    if (!chosen(settings) && !/[\u0900-\u0DFF]/.test(text) && await hasTagVoice()) {
      text = await tagSpeak(text, settings, mine);
      if (!text) return;
    }
    if (typeof speechSynthesis === 'undefined' || mine !== turn) return;
    if (!speechSynthesis.getVoices().length) await new Promise(r => { speechSynthesis.onvoiceschanged = r; setTimeout(r, 800); });
    // Long text is spoken sentence by sentence: sounds more natural and avoids browser cut-offs.
    const sentences = sentencesOf(text);
    const voice = pickVoice(chosen(settings));
    for (const sentence of sentences) {
      const words = sentence;
      if (mine !== turn) return;
      await new Promise(resolve => {
        const u = new SpeechSynthesisUtterance(words);
        if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = speechLang;
        // Deep robot with a browser voice: the browser can't take effects, so it speaks deeper and a little slower.
        const robot = settings.style === 'robot';
        u.rate = (settings.rate || 1) * (robot ? .9 : 1);
        u.pitch = robot ? .35 : 1;
        u.onend = resolve; u.onerror = resolve;
        speechSynthesis.speak(u);
      });
    }
  } finally {
    if (mine === turn) onState?.(false);
  }
}

// Plays a recorded clip (the company's greeting). Resolves when it ends, or right away if it can't play
// ('stopped' if someone stopped it, so that nothing follows).
// Fetched as a file first, so every browser (Safari included) can play it.
export async function playClip(url, { onState, style = voiceSettings().style } = {}) {
  stopSpeaking();
  const mine = turn;
  onEnd = onState;
  onState?.(true);
  try {
    const r = await fetch(url);
    const sound = r.ok && mine === turn ? await r.blob() : null;
    const played = sound && mine === turn ? await playBlob(sound, style) : false;
    return mine === turn ? played : 'stopped';
  } catch { return false; } finally { if (mine === turn) onState?.(false); }
}

// Speech to text (Chrome, Edge, Safari). Returns a stop function, or null if not supported.
export function listen({ onText, onEnd }) {
  const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Recognition) return null;
  const r = new Recognition();
  r.lang = speechLang;
  r.interimResults = true;
  r.onresult = e => onText([...e.results].map(x => x[0].transcript).join(' '), e.results[e.results.length - 1].isFinal);
  r.onend = onEnd;
  r.onerror = onEnd;
  r.start();
  return () => r.stop();
}
