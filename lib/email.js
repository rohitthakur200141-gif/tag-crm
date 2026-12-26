import 'server-only';
import nodemailer from 'nodemailer';

// Sends email in one of two ways:
// 1. Resend (https://resend.com): RESEND_API_KEY and EMAIL_FROM (e.g. "TAG CRM <no-reply@yourdomain.com>", on a domain
//    verified in Resend). Used when both ways are set.
// 2. An ordinary mailbox such as Titan or Gmail: SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS (or SMTP_PASS_B64).
//    `npm run set-mailbox` tests and saves these. Mailboxes have small sending limits, so this way carries only our own
//    emails (codes, resets, receipts), never messages to leads, which could use up the limit and block sign-in codes.
// Without them, emails are written to the server log in development (or with EMAIL_LOG=1) so
// links can still be tested; in production nothing is sent and an error is logged.

const resendReady = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
const mailboxPassword = () => process.env.SMTP_PASS || Buffer.from(process.env.SMTP_PASS_B64 ?? '', 'base64').toString();
const mailboxReady = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && mailboxPassword());

export const emailConfigured = () => resendReady() || mailboxReady();
export const leadEmailConfigured = resendReady;

let mailbox;
async function sendFromMailbox({ to, subject, html, text }) {
  const port = Number(process.env.SMTP_PORT) || 465;
  mailbox ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port !== 587, requireTLS: port === 587,
    auth: { user: process.env.SMTP_USER, pass: mailboxPassword() },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
  });
  // Mail services refuse a sender that isn't the mailbox itself, so only the name comes from EMAIL_FROM.
  const name = process.env.EMAIL_FROM?.match(/^\s*"?([^"<]*?)"?\s*</)?.[1] || 'TAG CRM';
  await mailbox.sendMail({ from: { name, address: process.env.SMTP_USER }, to, subject, html, text });
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// What our own emails have in common. inside: the part under the heading.
const frame = (heading, inside) => `<!doctype html><html><body style="margin:0;background:#e8f1fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#14181d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#1844b5;padding:18px 28px;color:#ffffff;font-weight:800;font-size:18px;letter-spacing:.02em">TAG CRM</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px">${esc(heading)}</h1>
${inside}
</td></tr></table>
<p style="font-size:12px;color:#687a97;margin-top:16px">TAG CRM by Taskaura Global</p>
</td></tr></table></body></html>`;

// A simple branded email with one button.
export function buttonEmail({ heading, intro, button, url, outro }) {
  const html = frame(heading, `<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#2d3543">${esc(intro)}</p>
<a href="${esc(url)}" style="display:inline-block;background:#2056c4;color:#ffffff;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:10px;font-size:15px">${esc(button)}</a>
<p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#4d5d76">${esc(outro)}</p>
<p style="margin:16px 0 0;font-size:12px;color:#687a97;word-break:break-all">If the button doesn’t work, copy this link into your browser:<br>${esc(url)}</p>`);
  const text = `${heading}\n\n${intro}\n\n${button}: ${url}\n\n${outro}\n\nTAG CRM by Taskaura Global`;
  return { html, text };
}

// The same with a code to type in, shown large.
export function codeEmail({ heading, intro, code, outro }) {
  const html = frame(heading, `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#2d3543">${esc(intro)}</p>
<p style="margin:0 0 18px;font-size:34px;font-weight:800;letter-spacing:.3em">${esc(code)}</p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#4d5d76">${esc(outro)}</p>`);
  const text = `${heading}\n\n${intro}\n\nYour code: ${code}\n\n${outro}\n\nTAG CRM by Taskaura Global`;
  return { html, text };
}

// toLead: a message to a customer's lead (see the note at the top).
export async function sendEmail({ to, subject, html, text, toLead = false }) {
  if (!(toLead ? leadEmailConfigured() : emailConfigured())) {
    if (process.env.NODE_ENV !== 'production' || process.env.EMAIL_LOG === '1') {
      console.info(`\n[email not sent: email is not set up]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
      return { ok: true, logged: true };
    }
    console.error('Email is not set up. Set RESEND_API_KEY and EMAIL_FROM, or run npm run set-mailbox.');
    return { ok: false };
  }
  try {
    if (!resendReady()) {
      await sendFromMailbox({ to, subject, html, text });
      return { ok: true };
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error('Email failed:', response.status, await response.text().catch(() => ''));
      return { ok: false };
    }
    return { ok: true };
  } catch (error) {
    console.error('Email failed:', error?.message ?? error);
    return { ok: false };
  }
}
