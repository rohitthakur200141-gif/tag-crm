import 'server-only';
import { query } from './db';

// Google Gemini for Ask TAG, used when GEMINI_API_KEY is set and there is no Anthropic key.
//
// FREE KEYS: Google may use what is sent on its free tier to improve its products, people may read it, and its terms
// say not to send personal information. So unless GEMINI_PAID=1 (the key's Google project has billing on):
//   - in the chat, names, phone numbers and emails are swapped for codes (makeVeil) and swapped back in the CRM;
//   - call notes are left out;
//   - the lead buttons (Brief me, Tidy my notes, Write WhatsApp), which need the whole lead, stay on built-in rules.
const KEY = () => (process.env.GEMINI_API_KEY || '').trim();
const BASE = () => (process.env.GEMINI_API_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, '');
const MODEL = () => (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.8-flash';
export const geminiConfigured = () => Boolean(KEY());
export const geminiPaid = () => process.env.GEMINI_PAID === '1';

export class GeminiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Gemini's schema support is smaller than JSON Schema's: leave out what it doesn't need.
function plainSchema(s) {
  if (Array.isArray(s)) return s.map(plainSchema);
  if (!s || typeof s !== 'object') return s;
  return Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'additionalProperties').map(([k, v]) => [k, plainSchema(v)]));
}

// One request. Returns the reply message as Gemini sent it; it must go back unchanged after tool calls
// (it carries the signatures Gemini 3 and newer need).
async function complete({ system, messages, tools, schema, maxTokens }) {
  let response;
  try {
    response = await fetch(BASE() + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY()}` },
      signal: AbortSignal.timeout(45_000),
      body: JSON.stringify({
        model: MODEL(), max_tokens: maxTokens, reasoning_effort: 'low',
        messages: [{ role: 'system', content: system }, ...messages],
        ...(tools ? { tool_choice: 'auto', tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: plainSchema(t.input_schema) } })) } : {}),
        ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'answer', schema: plainSchema(schema) } } } : {}),
      }),
    });
  } catch (error) {
    throw new GeminiError(0, error?.name === 'TimeoutError' ? 'Gemini took too long.' : 'Could not reach Gemini.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = (Array.isArray(body) ? body[0] : body)?.error?.message ?? 'Request refused.';
    throw new GeminiError(response.status, String(detail).slice(0, 300));
  }
  const message = body?.choices?.[0]?.message;
  if (!message) throw new GeminiError(response.status, 'Gemini sent an empty answer.');
  return message;
}

// One question, one answer (JSON when a schema is given). Null when it fails, so callers use their fallback.
export async function askGemini({ system, messages, schema, maxTokens }) {
  try {
    const answer = String((await complete({ system, messages, schema, maxTokens: maxTokens + 2000 })).content ?? '').trim();
    if (!answer) return null;
    return schema ? JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, '')) : answer;
  } catch (error) {
    console.error('Gemini request failed:', error?.status ?? '', error?.message ?? error);
    return null;
  }
}

// The chat, with tools. runTool(name, input) does the work. veil (or null) hides people from a free key.
export async function chatGemini({ system, history, tools, runTool, veil }) {
  const messages = history.map(m => ({ role: m.role, content: veil ? veil.text(m.content) : m.content }));
  const rules = veil ? `\n- To protect privacy, people, phone numbers and emails are shown as codes such as Person_1, Number_2 or Email_3. Use these codes exactly as written, in your tool calls and in your answers, in every language. Never explain or mention them.` : '';
  for (let turn = 0; turn < 8; turn++) {
    const message = await complete({ system: system + rules, messages, tools, maxTokens: 4000 });
    const calls = message.tool_calls ?? [];
    if (!calls.length) {
      const reply = String(message.content ?? '').trim();
      return (veil ? veil.reveal(reply) : reply) || null;
    }
    messages.push(message);
    for (const call of calls) {
      let output;
      try {
        const input = JSON.parse(call.function?.arguments || '{}');
        output = await runTool(call.function?.name, veil ? veil.revealAll(input) : input);
      } catch (e) { console.error(e); output = { error: 'That did not work.' }; }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(veil ? veil.data(output) : output) });
    }
  }
  return 'Sorry, that took too many steps. Please try again in simpler words.';
}

// ---------- hiding people from a free key ----------

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/gu;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;
const CODE = /\b(Person|Number|Email)_(\d+)\b/gi;
const NAME_KEYS = new Set(['name', 'lead', 'leadName', 'assignedTo']);
const DROP_KEYS = new Set(['lastNote']);
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function makeVeil(names = []) {
  const codes = new Map(); // "person:rahul mehta" → Person_1
  const values = [];
  const words = new Set();
  let pattern = null;

  const hide = (kind, value) => {
    const key = `${kind}:${value.toLowerCase()}`;
    if (!codes.has(key)) { values.push(value); codes.set(key, `${kind}_${values.length}`); }
    return codes.get(key);
  };
  const know = name => {
    for (const w of String(name ?? '').split(/[\s,()]+/)) if (w.length > 2 && !words.has(w.toLowerCase())) { words.add(w.toLowerCase()); pattern = null; }
  };
  names.forEach(know);

  // "Call Rahul Mehta on 98765 43210" → "Call Person_1 on Number_2"
  const text = value => {
    let t = String(value ?? '').replace(EMAIL, m => hide('Email', m));
    t = t.replace(PHONE, m => (m.replace(/\D/g, '').length >= 10 && !/^\d{4}-\d{2}-\d{2}/.test(m) ? hide('Number', m) : m));
    if (!words.size) return t;
    if (!pattern) {
      const any = [...words].sort((a, b) => b.length - a.length).map(escape).join('|');
      pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(?:${any})(?:\\s+(?:${any}))*(?![\\p{L}\\p{M}\\p{N}_])`, 'giu');
    }
    return t.replace(pattern, m => hide('Person', m));
  };
  const reveal = value => String(value ?? '').replace(CODE, (m, kind, n) => values[n - 1] ?? m);
  const walk = (x, fn, key) => (Array.isArray(x) ? x.map(v => walk(v, fn, key))
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v, fn, k)]))
      : fn(x, key));

  return {
    text, reveal,
    revealAll: x => walk(x, v => (typeof v === 'string' ? reveal(v) : v)),
    // A tool's answer: learn the names in it first, then hide them everywhere (also inside task titles and reminders).
    data: x => {
      walk(x, (v, k) => { if (typeof v === 'string' && NAME_KEYS.has(k)) know(v); });
      return walk(x, (v, k) => {
        if (typeof v !== 'string' || !v) return v;
        if (DROP_KEYS.has(k)) return undefined;
        if (k === 'id') return v;
        if (NAME_KEYS.has(k)) return hide('Person', v);
        if (k === 'phone') return hide('Number', v);
        return text(v);
      });
    },
  };
}

export async function teamNames(user) {
  const { rows } = await query('SELECT name FROM users WHERE company_id = $1', [user.companyId]);
  return rows.map(r => r.name);
}
