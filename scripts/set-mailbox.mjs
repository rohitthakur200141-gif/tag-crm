// Lets the CRM send sign-in codes and password resets from an ordinary mailbox: npm run set-mailbox
// Asks for the address and password, signs in once to test them, and only then saves them in .env (or .env.local).
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import nodemailer from 'nodemailer';

const FILE = existsSync('.env') ? '.env' : '.env.local';
const lines = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
const queue = [], waiting = [];
lines.on('line', l => (waiting.length ? waiting.shift()(l) : queue.push(l)));
let hidden = false;
const write = lines._writeToOutput?.bind(lines);
if (write) lines._writeToOutput = s => { if (!hidden) write(s); };
const ask = async (question, hide) => {
  process.stdout.write(question);
  hidden = Boolean(hide);
  const answer = queue.length ? queue.shift() : await new Promise(r => waiting.push(r));
  hidden = false;
  if (hide) process.stdout.write('\n');
  return answer.trim();
};
const stop = message => { console.error(message + ' Nothing was changed.'); process.exit(1); };

const user = await ask('Mailbox address (for example support@yourcompany.com): ');
if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(user)) stop('That is not an email address.');
const host = process.env.SMTP_HOST || (/@(gmail|googlemail)\.com$/i.test(user) ? 'smtp.gmail.com' : 'smtp.titan.email');
const port = Number(process.env.SMTP_PORT) || 465;
const pass = await ask('Password (nothing shows while you type or paste): ', true);
if (!pass) stop('No password was given.');

console.log(`Checking with ${host}…`);
try {
  await nodemailer.createTransport({ host, port, secure: port !== 587, requireTLS: port === 587, auth: { user, pass }, connectionTimeout: 15000 }).verify();
} catch (e) {
  stop(e?.code === 'EAUTH'
    ? 'The mail service refused this address or password. Check them, and that other apps are allowed to use this mailbox.'
    : 'Could not reach the mail service: ' + (e?.message ?? e) + '.');
}

// Base64 only so that $, # and quotes in a password can't break the settings file. It is not a protection.
const values = { SMTP_HOST: host, SMTP_PORT: port, SMTP_USER: user, SMTP_PASS_B64: Buffer.from(pass).toString('base64') };
const kept = (existsSync(FILE) ? readFileSync(FILE, 'utf8') : '').split('\n').filter(l => !/^SMTP_(HOST|PORT|USER|PASS|PASS_B64)=/.test(l)).join('\n').trimEnd();
writeFileSync(FILE + '.new', kept + '\n' + Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
renameSync(FILE + '.new', FILE);
console.log(`Works. Saved in ${FILE}. Restart the CRM to start sending emails.`);
process.exit(0);
