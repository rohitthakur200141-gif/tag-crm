// Turns any file or pasted text into leads, in the browser (files never leave the device until "Add").
// Two shapes come out of a source:
//   table  - rows and columns (Excel, CSV, tab-separated paste, contacts, Word tables). The user can re-map columns.
//   lines  - free text (PDFs, photos, notes, WhatsApp). Each phone number becomes a lead, named from nearby text.

const importUrl = new Function('url', 'return import(url)'); // keeps the bundler away from /public files

// Digits with single separators between groups (a double space ends the number).
const PHONE_RE = /\+?\(?\d[\d().-]*(?: [\d().-]+)*\d/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const DATE_RE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/;

export const ACCEPT = '.xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.pdf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.vcf,.docx';
export const FORMATS = ['Excel', 'CSV', 'PDF', 'Scanned PDF', 'Photo', 'Contacts (.vcf)', 'Word (.docx)', 'Text'];

// ---------- phone helpers ----------

export function cleanNumber(raw, minDigits = 7) {
  const value = String(raw ?? '').trim();
  if (DATE_RE.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length < minDigits || digits.length > 15) return null;
  if (value.startsWith('+')) return '+' + digits;
  // Spreadsheets drop the "+": 91XXXXXXXXXX (India) and 1XXXXXXXXXX (US/Canada) get it back so tap-to-call works.
  if ((digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) || (digits.length === 11 && digits.startsWith('1'))) return '+' + digits;
  return digits;
}

export function findNumbers(text, minDigits = 8) {
  const found = [];
  for (const match of String(text ?? '').matchAll(PHONE_RE)) {
    let raw = match[0];
    // "98860 10001 2 BHK": a short trailing group belongs to the next words, not the number.
    while (true) {
      const cut = raw.lastIndexOf(' ');
      if (cut < 0) break;
      const tail = raw.slice(cut + 1).replace(/\D/g, '');
      const head = raw.slice(0, cut);
      if (tail.length <= 2 && head.replace(/\D/g, '').length >= 10) raw = head; else break;
    }
    const phone = cleanNumber(raw, minDigits);
    if (phone) found.push({ phone, index: match.index, length: raw.length });
  }
  return found;
}

const phoneKey = phone => phone.replace(/\D/g, '').slice(-10);

// ---------- text -> leads ----------

const LABELS = /\b(name|client|customer|mobile|mob|phone|ph|tel|contact|cell|whatsapp|no|number|s\.?\s?no|sr\.?\s?no)\b\.?\s*[:\-#]?/gi;

function nameFrom(text) {
  return text
    .replace(EMAIL_RE, ' ')
    .replace(LABELS, ' ')
    .replace(/^[\s\d.)\]|:#,\-–]+/, '')
    .replace(/[\s|,:;\-–/]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 120);
}

const looksLikeName = line => line && line.length <= 60 && /[A-Za-zऀ-ॿ]{2,}/.test(line) && !findNumbers(line).length;

function noteFrom(text) {
  const note = text
    .replace(EMAIL_RE, ' ')
    .replace(/\b(e-?mail|mob(ile)?|phone|ph|tel|contact)\b\.?\s*[:\-]?/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:/|\-–]+|[\s,;:/|\-–]+$/g, '')
    .replace(/^\((.*)\)$/, '$1')
    .trim();
  return /[A-Za-z0-9\u0900-\u097F]/.test(note) ? note.slice(0, 200) : '';
}

export function leadsFromLines(text) {
  const lines = String(text ?? '').split(/\r?\n/).map(l => l.trim());
  const leads = [];
  lines.forEach((line, i) => {
    const numbers = findNumbers(line);
    if (!numbers.length) return;
    const [first, ...others] = numbers;
    let after = line.slice(first.index + first.length);
    for (const n of [...others].reverse()) {
      const at = n.index - first.index - first.length;
      after = after.slice(0, at) + ' ' + after.slice(at + n.length);
    }
    // The name is the text before the number; text after it is kept as a note.
    // "9820000001 Zoya Bose" has nothing before, so the text after is the name.
    let name = nameFrom(line.slice(0, first.index));
    let note = noteFrom(after);
    if (!name) { name = nameFrom(after); note = ''; }
    if (!name) {
      const prev = lines[i - 1];
      if (looksLikeName(prev)) name = nameFrom(prev);
    }
    const email = (line.match(EMAIL_RE) || [])[0];
    const details = {};
    if (others.length) details['Other phone'] = others.map(o => o.phone).join(', ');
    if (note) details.Note = note;
    leads.push({ name: name || 'Unnamed lead', phone: first.phone, email: email || '', details });
  });
  return leads;
}

// ---------- tables ----------

const HEADER_HINTS = {
  phone: /phone|mobile|mob\b|contact|number|cell|whatsapp|tel/i,
  name: /name|client|customer|lead|buyer|person|prospect/i,
  last: /last ?name|surname/i,
  email: /e-?mail/i,
};

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toLocaleDateString();
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(value);
  return String(value).replace(/\s+/g, ' ').trim();
}

// Cleans rows, finds the header row and guesses which column is which.
export function analyseTable(rawRows) {
  const rows = rawRows.map(r => r.map(cellText)).filter(r => r.some(Boolean));
  if (!rows.length) return null;
  const width = Math.max(...rows.map(r => r.length));
  for (const r of rows) while (r.length < width) r.push('');

  let headerIndex = -1;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const r = rows[i];
    const filled = r.filter(Boolean).length;
    const hints = r.filter(c => c.length <= 40 && (HEADER_HINTS.phone.test(c) || HEADER_HINTS.name.test(c) || HEADER_HINTS.email.test(c))).length;
    // A header row has short labels in more than one cell and no phone numbers.
    if (hints && (filled >= 2 || width === 1) && !r.some(c => findNumbers(c, 8).length)) { headerIndex = i; break; }
  }
  const headers = headerIndex >= 0
    ? rows[headerIndex].map((h, i) => h || `Column ${String.fromCharCode(65 + (i % 26))}`)
    : Array.from({ length: width }, (_, i) => `Column ${String.fromCharCode(65 + (i % 26))}`);
  const data = rows.slice(headerIndex + 1);

  const score = test => headers.map((_, c) => data.length ? data.filter(r => test(r[c])).length / data.length : 0);
  const phoneScore = score(v => findNumbers(v, 7).length > 0 && !DATE_RE.test(v));
  const emailScore = score(v => EMAIL_RE.test(v));
  const textScore = score(v => /[A-Za-zऀ-ॿ]{2,}/.test(v) && !EMAIL_RE.test(v) && !findNumbers(v).length);

  const pick = (hint, scores, min, exclude = []) => {
    let best = -1;
    scores.forEach((s, i) => { if (!exclude.includes(i) && s >= min && (best < 0 || s > scores[best])) best = i; });
    // A column whose header says what it is wins, unless another column clearly holds far more values.
    const top = best >= 0 ? scores[best] : 0;
    const byHeader = headers.findIndex((h, i) => hint.test(h) && !exclude.includes(i) && scores[i] > 0 && scores[i] >= top * 0.25);
    return byHeader >= 0 ? byHeader : best;
  };
  const phone = pick(HEADER_HINTS.phone, phoneScore, 0.3);
  const email = pick(HEADER_HINTS.email, emailScore, 0.3, [phone]);
  const last = headers.findIndex(h => HEADER_HINTS.last.test(h));
  const name = pick(HEADER_HINTS.name, textScore, 0.2, [phone, email, last]);

  return { headers, data, mapping: { name, last, phone, email }, hasHeader: headerIndex >= 0 };
}

const SERIAL = /^(s\.?\s*no\.?|sr\.?\s*no\.?|sl\.?\s*no\.?|serial( no\.?)?|#|no\.?)$/i;

export function leadsFromTable(table, mapping, keepDetails = true) {
  const { headers, data } = table;
  const used = new Set([mapping.name, mapping.last, mapping.phone, mapping.email]);
  const leads = [];
  data.forEach((row, r) => {
    const numbers = findNumbers(row[mapping.phone] ?? '', 7);
    if (!numbers.length) {
      // Loose lines mixed into a pasted table ("Ramesh - 98200 00001") are read like free text.
      const filled = row.filter(Boolean);
      if (filled.length === 1) {
        const prev = data[r - 1]?.filter(Boolean);
        const text = (prev?.length === 1 ? prev[0] + '\n' : '') + filled[0];
        const found = leadsFromLines(text).filter(l => filled[0].replace(/\D/g, '').includes(l.phone.replace(/\D/g, '').slice(-10)));
        if (found.length) { leads.push(found.at(-1)); return; }
      }
      leads.push({ invalid: true });
      return;
    }
    const name = [row[mapping.name], row[mapping.last]].filter(Boolean).join(' ').trim();
    const details = {};
    if (numbers.length > 1) details['Other phone'] = numbers.slice(1).map(n => n.phone).join(', ');
    if (keepDetails) headers.forEach((h, i) => { if (!used.has(i) && row[i] && !SERIAL.test(h)) details[h] = row[i]; });
    leads.push({ name: name || 'Unnamed lead', phone: numbers[0].phone, email: (row[mapping.email] ?? '').match(EMAIL_RE)?.[0] ?? '', details });
  });
  return leads;
}

// Removes rows without a number and repeats of the same number within the source.
export function finalise(leads) {
  const seen = new Set();
  const ready = [];
  let invalid = 0, repeats = 0;
  for (const lead of leads) {
    if (lead.invalid || !lead.phone) { invalid++; continue; }
    const key = phoneKey(lead.phone);
    if (seen.has(key)) { repeats++; continue; }
    seen.add(key);
    ready.push(lead);
  }
  return { ready, invalid, repeats };
}

// ---------- pasted text ----------

export async function analyseText(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return null;
  const tabbed = lines.filter(l => l.includes('\t')).length;
  if (lines.length >= 2 && tabbed / lines.length >= 0.6) {
    return { kind: 'table', sheets: [{ name: 'Pasted', table: analyseTable(lines.map(l => l.split('\t'))) }] };
  }
  const first = lines[0];
  if (lines.length >= 2 && first.includes(',') && (HEADER_HINTS.phone.test(first) || HEADER_HINTS.name.test(first))) {
    const XLSX = await import('xlsx');
    const book = XLSX.read(text, { type: 'string', raw: true });
    return sheetsFromBook(XLSX, book);
  }
  return { kind: 'lines', leads: leadsFromLines(text) };
}

// ---------- files ----------

function sheetsFromBook(XLSX, book) {
  const sheets = book.SheetNames
    .map(name => ({ name, table: analyseTable(XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false })) }))
    .filter(s => s.table);
  return sheets.length ? { kind: 'table', sheets } : null;
}

async function readSpreadsheet(file) {
  const XLSX = await import('xlsx');
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, dense: true });
  return sheetsFromBook(XLSX, book);
}

function readVcf(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const rows = [['Name', 'Phone', 'Email', 'Organisation']];
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const get = key => [...card.matchAll(new RegExp(`^${key}[^:\\n]*:(.*)$`, 'gim'))].map(m => m[1].trim());
    const name = get('FN')[0] || (get('N')[0] || '').split(';').filter(Boolean).reverse().join(' ');
    const phones = get('TEL');
    if (!phones.length) continue;
    rows.push([name, phones.join(' / '), get('EMAIL')[0] || '', (get('ORG')[0] || '').replace(/;/g, ' ').trim()]);
  }
  const table = analyseTable(rows);
  return table ? { kind: 'table', sheets: [{ name: 'Contacts', table }] } : null;
}

// Minimal .zip reader for .docx (word/document.xml), using the browser's built-in inflate.
async function readZipEntry(buffer, wanted) {
  const view = new DataView(buffer);
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(buffer, p + 46, nameLength));
    if (name === wanted) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const bytes = new Uint8Array(buffer, start, size);
      if (method === 0) return decoder.decode(bytes);
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    }
    p += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

async function readDocx(file) {
  const xml = await readZipEntry(await file.arrayBuffer(), 'word/document.xml');
  if (!xml) throw new Error('This Word file could not be opened.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const textOf = node => [...node.getElementsByTagName('w:t')].map(t => t.textContent).join('');
  const tableRows = [...doc.getElementsByTagName('w:tr')].map(tr => [...tr.getElementsByTagName('w:tc')].map(textOf));
  if (tableRows.length >= 2) {
    const table = analyseTable(tableRows);
    if (table && table.mapping.phone >= 0) return { kind: 'table', sheets: [{ name: 'Word table', table }] };
  }
  const text = [...doc.getElementsByTagName('w:p')].map(textOf).join('\n');
  return { kind: 'lines', leads: leadsFromLines(text) };
}

let ocrWorker;
async function ocr(image, onStatus) {
  if (!ocrWorker) {
    onStatus?.('Loading text recognition…');
    await new Promise((resolve, reject) => {
      if (window.Tesseract) return resolve();
      const s = document.createElement('script');
      s.src = '/vendor/tesseract.min.js'; s.onload = resolve; s.onerror = () => reject(new Error('Text recognition failed to load.'));
      document.head.append(s);
    });
    const asset = name => new URL('/vendor/' + name, location.origin).href;
    ocrWorker = window.Tesseract.createWorker('eng', 1, {
      workerPath: asset('worker.min.js'), workerBlobURL: false, corePath: asset('tesseract-core-lstm.js'), langPath: asset(''),
    });
  }
  return (await (await ocrWorker).recognize(image)).data.text;
}

async function readPdf(file, onStatus) {
  onStatus?.('Opening PDF…');
  const reader = await importUrl(new URL('/vendor/pdf.min.mjs', location.origin).href);
  reader.GlobalWorkerOptions.workerSrc = new URL('/vendor/pdf.worker.min.mjs', location.origin).href;
  let pdf;
  try {
    pdf = await reader.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  } catch (error) {
    throw new Error(error?.name === 'PasswordException' ? 'This PDF needs a password. Choose an unlocked copy.' : 'This PDF could not be opened.');
  }
  const pages = [];
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      onStatus?.(`Reading page ${n} of ${pdf.numPages}…`);
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const rows = [];
      for (const item of content.items.filter(i => i.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
        const last = rows.at(-1);
        if (last && Math.abs(last[0].transform[5] - item.transform[5]) < Math.max(2, item.height * 0.45)) last.push(item);
        else rows.push([item]);
      }
      let text = rows.map(r => r.sort((a, b) => a.transform[4] - b.transform[4]).map(i => i.str.trim()).join(' ')).join('\n');
      if (!findNumbers(text).length) {
        onStatus?.(`Page ${n} of ${pdf.numPages} is scanned · recognising text…`);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2.5, 2400 / Math.max(base.width, base.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        text = await ocr(canvas, onStatus);
        canvas.width = canvas.height = 0;
      }
      pages.push(text);
      page.cleanup();
    }
  } finally {
    await pdf.destroy();
  }
  return { kind: 'lines', leads: leadsFromLines(pages.join('\n')) };
}

export async function readFile(file, onStatus) {
  const name = file.name.toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() : '';
  if (['xlsx', 'xls', 'xlsm', 'xlsb', 'ods', 'csv', 'tsv'].includes(ext)) { onStatus?.('Reading spreadsheet…'); return readSpreadsheet(file); }
  if (ext === 'pdf' || file.type === 'application/pdf') return readPdf(file, onStatus);
  if (file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext)) {
    onStatus?.('Recognising text in the photo…');
    return { kind: 'lines', leads: leadsFromLines(await ocr(file, onStatus)) };
  }
  if (ext === 'vcf') return readVcf(await file.text());
  if (ext === 'docx') { onStatus?.('Reading Word file…'); return readDocx(file); }
  if (ext === 'doc') throw new Error('Old .doc files are not supported. Save it as .docx or PDF and try again.');
  if (file.type.startsWith('text/') || ['txt', 'text', ''].includes(ext)) return analyseText(await file.text());
  throw new Error('This file type is not supported yet. Use Excel, CSV, PDF, a photo, .vcf contacts or .docx.');
}
