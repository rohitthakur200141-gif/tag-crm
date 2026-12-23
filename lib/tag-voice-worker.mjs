// Makes Ask TAG's speech in a thread of its own, so the CRM stays quick for everyone else while it works.
// Started by lib/tag-voice.js with { dir }. Gets { id, text }, answers { id, sound } (a WAV file, or null).
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import * as ort from 'onnxruntime-node';
import { phonemize } from 'phonemizer';

const RATE = 24000;
const SYMBOLS = JSON.parse(await readFile(new URL('./voice-symbols.json', import.meta.url), 'utf8'));
const file = await readFile(path.join(workerData.dir, 'hf_beta.bin'));
const style = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
const session = await ort.InferenceSession.create(path.join(workerData.dir, 'model_quantized.onnx'), { intraOpNumThreads: 2, interOpNumThreads: 1 });

// Written the way it is said.
const HOURS = (h, m, half) => `${Number(h)}${m && m !== '00' ? (m[0] === '0' ? ' oh ' + m[1] : ' ' + m) : half ? '' : " o'clock"}${half ? ` ${half[0].toUpperCase()} M` : ''}`;
// 12,50,000 → "12.5 lakh": the way amounts are said in India.
const indian = n => { const v = Number(n.replace(/,/g, '')); const short = (d, w) => `${Number((v / d).toFixed(2))} ${w}`; return v >= 1e7 ? short(1e7, 'crore') : v >= 1e5 ? short(1e5, 'lakh') : String(v); };
function readable(text) {
  return text.normalize('NFC').replace(/[’‘]/g, "'").replace(/\p{Extended_Pictographic}|\uFE0F|[*_#`|]/gu, ' ')
    .replace(/https?:\/\/\S+/g, 'the link')
    .replace(/(?:₹|\bRs\.?|\bINR)\s?([\d,.]*\d)(\s?(?:lakhs?|crores?|k|L|Cr)\b)?/gi, (_, n, unit = '') => `${unit ? n + unit : indian(n)} rupees`)
    .replace(/(\d)\s?Cr\b/g, '$1 crore').replace(/(\d)\s?L\b/g, '$1 lakh').replace(/(\d)k\b/gi, '$1 thousand')
    .replace(/\b(\d{1,2}):(\d{2})\s?([ap]\.?m\b\.?)?/gi, (_, h, m, half) => HOURS(h, m, half))
    .replace(/\b(\d{1,2})\s?(am|pm)\b/gi, (_, h, half) => HOURS(h, '', half))
    .replace(/\+?\d[\d -]{8,}\d/g, n => n.replace(/\D/g, '').split('').join(' '))
    .replace(/(\d),(?=\d)/g, '$1').replace(/%/g, ' percent').replace(/&/g, ' and ').replace(/\s[·•–-]\s/g, ', ')
    .replace(/\bDr\b\.?/g, 'Doctor').replace(/\bMr\b\.?/g, 'Mister').replace(/\bMrs\b\.?/g, 'Missus').replace(/\bMs\b\.?/g, 'Miz')
    .replace(/\bBHK\b/g, 'B H K').replace(/\bCRM\b/g, 'C R M').replace(/\s+/g, ' ').trim();
}

const SOUNDS = [['eɪ', 'A'], ['aɪ', 'I'], ['aʊ', 'W'], ['əʊ', 'Q'], ['ɔɪ', 'Y'], ['dʒ', 'ʤ'], ['tʃ', 'ʧ'], ['eə', 'ɛː'], ['iə', 'ɪə'], ['əl', 'ᵊl'],
  ['r', 'ɹ'], ['x', 'k'], ['ç', 'k'], ['ɬ', 'l'], ['ʔ', 't'], ['ɾ', 't'], ['ɚ', 'əɹ'], ['ʲ', ''], ['o', 'ɔ'], ['\u0303', ''], ['\u0329', '']];
async function sounds(text, phonemize) {
  let out = '';
  // The commas and full stops give the voice its pauses, so they are kept between the words.
  for (const part of readable(text).split(/((?:[;:,!?…()"]|\.(?!\d)|—)+\s*)/)) {
    if (!part) continue;
    if (/^[;:,.!?…()"—\s]+$/.test(part)) { out += part.replace(/[()"]/g, ',').replace(/,\s*(?=[,.])/g, '').trim()[0] + ' '; continue; }
    for (const piece of part.split(/\b(TAG)\b/)) {
      if (piece === 'TAG') { out += 'tˈæɡ '; continue; } // this voice otherwise says "Tug"
      if (!piece.trim()) continue;
      let p = (await phonemize(piece.trim(), 'en')).join(' ');
      for (const [a, b] of SOUNDS) p = p.replaceAll(a, b);
      out += p + ' ';
    }
  }
  return out.replace(/\s+([,.!?;:…—])/g, '$1').replace(/\s+/g, ' ').trim();
}

// 16-bit WAV with an even volume and without the long silence at both ends.
function wav(a) {
  let start = 0, end = a.length - 1, sum = 0, n = 0, peak = 0.001;
  while (start < end && Math.abs(a[start]) < 0.004) start++;
  while (end > start && Math.abs(a[end]) < 0.004) end--;
  start = Math.max(0, start - 1200); end = Math.min(a.length, end + 5000);
  for (let i = start; i < end; i++) { const v = Math.abs(a[i]); if (v > 0.01) { sum += v * v; n++; } if (v > peak) peak = v; }
  const gain = Math.min(0.126 / Math.sqrt(sum / (n || 1) || 1), 0.89 / peak);
  const size = (end - start) * 2, out = Buffer.alloc(44 + size);
  out.write('RIFF', 0); out.writeUInt32LE(36 + size, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(size, 40);
  for (let i = start; i < end; i++) out.writeInt16LE(Math.round(a[i] * gain * 32767), 44 + (i - start) * 2);
  return out;
}

async function make(text) {
  if (!/[\p{L}\d]/u.test(text)) return null;
  const ids = [...await sounds(text, phonemize)].map(c => SYMBOLS[c]).filter(Number.isInteger).slice(0, 508);
  if (!ids.length) return null;
  const { waveform } = await session.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0], BigInt), [1, ids.length + 2]),
    style: new ort.Tensor('float32', style.slice(ids.length * 256, ids.length * 256 + 256), [1, 256]),
    speed: new ort.Tensor('float32', [1], [1]),
  });
  return wav(waveform.data);
}

let last = Promise.resolve();
parentPort.on('message', ({ id, text }) => {
  last = last.then(() => make(text)).then(sound => parentPort.postMessage({ id, sound }), error => parentPort.postMessage({ id, sound: null, error: error.message }));
});
