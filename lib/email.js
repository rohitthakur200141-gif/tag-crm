import 'server-only';

// Sends email through Resend (https://resend.com). Set RESEND_API_KEY and EMAIL_FROM
// (e.g. "TAG CRM <no-reply@yourdomain.com>", on a domain verified in Resend).
// Without them, emails are written to the server log in development (or with EMAIL_LOG=1) so
// links can still be tested; in production nothing is sent and an error is logged.

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// A simple branded email with one button.
export function buttonEmail({ heading, intro, button, url, outro }) {
  const html = `<!doctype html><html><body style="margin:0;background:#f5f3ee;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1b1a17">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#141a24;padding:18px 28px;color:#c9a04e;font-weight:800;font-size:18px;letter-spacing:.02em">TAG CRM</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px">${esc(heading)}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#3d3a33">${esc(intro)}</p>
<a href="${esc(url)}" style="display:inline-block;background:#e4a92c;color:#4a0819;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:10px;font-size:15px">${esc(button)}</a>
<p style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#6b6658">${esc(outro)}</p>
<p style="margin:16px 0 0;font-size:12px;color:#8a8475;word-break:break-all">If the button doesn’t work, copy this link into your browser:<br>${esc(url)}</p>
</td></tr></table>
<p style="font-size:12px;color:#8a8475;margin-top:16px">TAG CRM by Taskaura Global</p>
</td></tr></table></body></html>`;
  const text = `${heading}\n\n${intro}\n\n${button}: ${url}\n\n${outro}\n\nTAG CRM by Taskaura Global`;
  return { html, text };
}

export async function sendEmail({ to, subject, html, text }) {
  if (!emailConfigured()) {
    if (process.env.NODE_ENV !== 'production' || process.env.EMAIL_LOG === '1') {
      console.info(`\n[email not sent: RESEND_API_KEY is not set]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
      return { ok: true, logged: true };
    }
    console.error('Email is not set up. Set RESEND_API_KEY and EMAIL_FROM to send emails.');
    return { ok: false };
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text }),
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
