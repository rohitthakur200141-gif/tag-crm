import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Authenticator-app codes (TOTP, RFC 6238): 6 digits that change every 30 seconds.
// Works with Google Authenticator, Microsoft Authenticator, Authy and others.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(text) {
  const clean = String(text).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', unbase32(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const n = (mac.readUInt32BE(offset) & 0x7fffffff) % 1e6;
  return String(n).padStart(6, '0');
}

export const stepNow = () => Math.floor(Date.now() / 30000);

// The step a code matches (allowing 30 seconds of clock drift either way), or null.
// A step at or before lastStep was already used, so it is refused.
export function matchCode(secret, code, lastStep = null) {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c) || !secret) return null;
  const now = stepNow();
  for (const step of [now, now - 1, now + 1]) {
    if (lastStep != null && step <= Number(lastStep)) continue;
    const want = codeAt(secret, step);
    if (timingSafeEqual(Buffer.from(want), Buffer.from(c))) return step;
  }
  return null;
}

export const otpauthUrl = (secret, email, issuer = 'TAG CRM') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

// Recovery codes: for when the phone is lost. Each works once. Only hashes are stored.
const hashCode = code => createHash('sha256').update(String(code).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
export function newRecoveryCodes(n = 8) {
  const codes = Array.from({ length: n }, () => {
    const raw = base32(randomBytes(7)).toLowerCase().slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
  return { codes, hashes: codes.map(hashCode) };
}
// The stored hashes left after using `code`, or null if it isn't one of them.
export function useRecoveryCode(hashes, code) {
  const h = hashCode(code);
  if (!/^[a-z2-7]{10}$/.test(String(code).toLowerCase().replace(/[^a-z0-9]/g, '')) || !Array.isArray(hashes) || !hashes.includes(h)) return null;
  return hashes.filter(x => x !== h);
}
