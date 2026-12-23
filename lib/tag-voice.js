import 'server-only';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

// Ask TAG's own voice: the same Indian-style woman as the website's Listen button. Kokoro-82M (free, Apache 2.0) runs
// on this server (lib/tag-voice-worker.mjs), so nothing that is spoken leaves it. The files come from
// `npm run get-voice`; without them, or with TAG_VOICE=off, browsers speak with their own voice.
const DIR = path.resolve(/* turbopackIgnore: true */ process.env.VOICE_DIR || 'models/voice');
const MAX_WAITING = 12; // more people than this waiting: the browser speaks instead
const KEEP = 60; // short sentences kept ready, such as "It's time to call…"
const REST = 15 * 60e3; // unused this long: give the memory back

const state = globalThis.tagVoice ??= { worker: null, broken: false, waiting: 0, last: Promise.resolve(), ready: new Map(), jobs: new Map(), id: 0, rest: null };

export const tagVoiceReady = () => process.env.TAG_VOICE !== 'off' && !state.broken
  && existsSync(path.join(DIR, 'model_quantized.onnx')) && existsSync(path.join(DIR, 'hf_beta.bin'));

function stop(worker) {
  if (state.worker === worker) state.worker = null;
  for (const done of state.jobs.values()) done(null);
  state.jobs.clear();
}

function start() {
  const file = path.resolve(/* turbopackIgnore: true */ 'lib/tag-voice-worker.mjs');
  // Not `new Worker(new URL(…))`: the bundler would try to pack the voice engine. execArgv: none of the server's own flags.
  const worker = Reflect.construct(Worker, [file, { workerData: { dir: DIR }, execArgv: [] }]);
  let spoke = false;
  worker.unref();
  worker.on('message', ({ id, sound, error }) => {
    spoke = true;
    if (error) console.error('Ask TAG could not speak:', error);
    state.jobs.get(id)?.(sound && Buffer.from(sound));
    state.jobs.delete(id);
  });
  worker.on('error', error => {
    // It never worked here (an unsupported system, too little memory): stop trying until the next restart.
    if (!spoke) state.broken = true;
    console.error('Ask TAG’s voice stopped, so browsers use their own:', error.message);
    stop(worker);
  });
  worker.on('exit', () => stop(worker));
  return worker;
}

function make(text) {
  state.worker ??= start();
  clearTimeout(state.rest);
  state.rest = setTimeout(() => state.worker?.terminate(), REST);
  state.rest.unref();
  return new Promise(resolve => {
    const id = ++state.id;
    state.jobs.set(id, resolve);
    state.worker.postMessage({ id, text });
  });
}

// One sentence (or two) as a WAV file; null when it can't be made or too many people are waiting.
// One at a time, and people who stopped listening are skipped.
export async function tagSpeech(text, signal) {
  const kept = state.ready.get(text);
  if (kept) { state.ready.delete(text); state.ready.set(text, kept); return kept; }
  if (!tagVoiceReady() || state.waiting >= MAX_WAITING) return null;
  state.waiting++;
  const mine = state.last.then(() => (signal?.aborted ? null : make(text)));
  state.last = mine.catch(() => {});
  try {
    const sound = await mine;
    if (sound && text.length <= 160) { state.ready.set(text, sound); if (state.ready.size > KEEP) state.ready.delete(state.ready.keys().next().value); }
    return sound;
  } finally { state.waiting--; }
}
