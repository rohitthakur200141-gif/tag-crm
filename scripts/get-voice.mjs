// Downloads Ask TAG's voice (Kokoro-82M, Apache 2.0, about 93 MB) into models/voice. Run once on each server:
//   npm run get-voice
// Without it the CRM works the same, and Ask TAG speaks with the voice built into each person's browser.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

const from = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/';
const dir = path.resolve(process.env.VOICE_DIR || 'models/voice');
const files = {
  'model_quantized.onnx': ['onnx/model_quantized.onnx', 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478'],
  'hf_beta.bin': ['voices/hf_beta.bin', 'cd83ae0bb9b2e4e4fb92b4973bd8d1822ca0036d3c498bf4fc89aa8e33917cc7'],
};
const mark = data => createHash('sha256').update(data).digest('hex');
await mkdir(dir, { recursive: true });
for (const [name, [url, sum]] of Object.entries(files)) {
  const to = path.join(dir, name);
  if (await readFile(to).then(d => mark(d) === sum, () => false)) { console.log(name, 'is already here.'); continue; }
  console.log('Downloading', name, '…');
  const r = await fetch(from + url);
  if (!r.ok) throw new Error(`Download failed (${r.status}). Try again.`);
  const data = Buffer.from(await r.arrayBuffer());
  if (mark(data) !== sum) throw new Error(`${name} did not arrive correctly. Try again.`);
  await writeFile(to + '.part', data);
  await rename(to + '.part', to);
}
console.log('Done. Restart the CRM to use the voice.');
