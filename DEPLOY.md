# Putting TAG CRM online

TAG CRM runs on your computer today. To let customers use it, you need five things. Each needs an
account in **your** name (they hold your customers' data and your bills).

| What | Suggested | About the cost |
|---|---|---|
| 1. Hosting (runs the app) | [Railway](https://railway.app) or [Render](https://render.com) | ₹500–2,000 a month to start |
| 2. Database (Postgres) | Railway Postgres (same place) or [Neon](https://neon.tech) | Free to start, then ~₹1,500/month |
| 3. Web address | Any registrar (GoDaddy, Hostinger, Namecheap…), e.g. `crm.taskauraglobal.com` | ~₹800–1,200 a year |
| 4. Email sending | [Resend](https://resend.com) | Free up to 3,000 emails a month |
| 5. Backups + uptime alerts | Host's daily backups + `scripts/backup.sh`, [UptimeRobot](https://uptimerobot.com) | Free to a few hundred ₹ |

> **Not Vercel (for now).** Vercel limits uploads to about 4.5 MB per request, and brochures can be up to 25 MB.
> Railway and Render run the included `Dockerfile` with no such limit.

## Step by step (Railway)

1. Sign up at railway.app and create a **New Project → Deploy from GitHub repo** (push this folder to a
   private GitHub repo first), or **Deploy from local** with the Railway CLI. Railway finds the `Dockerfile`.
2. In the same project click **New → Database → PostgreSQL**. Railway gives you `DATABASE_URL`.
3. In the app's **Variables**, set:
   ```
   DATABASE_URL      = (from step 2, use the reference ${{Postgres.DATABASE_URL}})
   APP_URL           = https://crm.yourdomain.com
   RESEND_API_KEY    = re_...
   EMAIL_FROM        = TAG CRM <no-reply@yourdomain.com>
   ANTHROPIC_API_KEY = (optional, makes Ask TAG smarter)
   CASHFREE_APP_ID / CASHFREE_SECRET_KEY = (live keys when you start charging, see "Payments with Cashfree" below)
   ```
   Tables are created automatically on first start.
4. **Settings → Networking → Custom domain**: add `crm.yourdomain.com`. Railway shows a CNAME record; add it
   at your domain registrar. HTTPS is set up for you.
5. **Resend**: add your domain, add the DNS records it shows (SPF/DKIM), wait for "Verified".
   Without this, password reset emails can't be sent.
6. Open `https://crm.yourdomain.com/api/health`. You should see `"ok": true, "email": true, "appUrl": true`.
7. **UptimeRobot**: add a monitor for that `/api/health` address so you get an alert if the site goes down.

## thetagcrm.com: website and CRM on one server

**Each needs its own address.** Both projects use `/` as their front page (the website's industry chooser, the CRM's
call queue). On one shared address, one always hides the other: after sign-in the CRM sends people to `/` and they get
the website, and pointing `/` at the CRM makes the website disappear.

| Address | Shows |
|---|---|
| `thetagcrm.com` | The website (`out/` of `tag-crm-website`) |
| `app.thetagcrm.com` | The CRM (this project) |

Do it in this order. The website keeps working throughout.

1. **DNS (Hostinger → Domains → thetagcrm.com → DNS):** add type `A`, name `app`, pointing to the same server IP as
   `thetagcrm.com`. Wait until `dig +short app.thetagcrm.com` shows the IP.
2. **nginx, the CRM:** back up the current config. Save PART 1 of `deploy/nginx-thetagcrm.conf` as
   `/etc/nginx/sites-available/app.thetagcrm.com` and link it in `sites-enabled`. Then:
   `sudo nginx -t && sudo systemctl reload nginx && sudo certbot --nginx -d app.thetagcrm.com`
3. **CRM settings:** set `APP_URL=https://app.thetagcrm.com` and restart the CRM.
4. **Check:** `https://app.thetagcrm.com/api/health` shows `"ok":true`, and signing in opens the call queue.
5. **Website:** in its `.env.production.local` set `NEXT_PUBLIC_SITE_URL=https://thetagcrm.com`,
   `NEXT_PUBLIC_APP_URL=https://app.thetagcrm.com` and `NEXT_PUBLIC_LEAD_URL` (a "Website form" lead source address from
   the CRM). Then `npm ci && npm run build && npm run check`, and publish the new `out/`.
6. **nginx, the website:** put PART 2 in the existing `thetagcrm.com` block, then `sudo nginx -t && sudo systemctl reload nginx`.

**Do not skip: the one-time device reset.** Each login remembers its phone and computer, and a new address looks like a
new device, which needs an emailed code. If email (Resend) isn't working yet (`"email":false` in `/api/health`), that
locks **everyone** out, owner included. So right after step 4's health check and before anyone signs in, take a database
backup and run this once. It removes only the remembered devices; users, leads and passwords stay:

```sql
BEGIN;
DELETE FROM device_events;
DELETE FROM user_devices;
COMMIT;
```

Everyone then signs in once more on the new address, and their device is remembered again. Phones that installed the app
should install it again from the new address.

## Backups

- Turn on the database's own daily backups (Railway: Postgres → Backups; Neon keeps history automatically).
- Also keep a copy somewhere else: run `scripts/backup.sh` every night (Railway cron service, or any
  computer with `pg_dump`) and copy the files to Google Drive or S3. It keeps 14 days.
- Restore: `gunzip -c tag-crm-DATE.sql.gz | psql "$DATABASE_URL"`. Test a restore once before launch.
- **Restore check, once a month:** load last night's backup into a spare, empty database and check the row counts:
  `RESTORE_URL=postgres://…spare… scripts/restore-check.sh backups/tag-crm-DATE.sql.gz`. A backup you have never
  restored is only a hope. Write the date of each check in a note; auditors and enterprise customers ask for it.
- On AWS RDS: automated backups are on by default (7 days; raise to 14–35). Also take a manual snapshot before
  every big update. Restore check there: "Restore to point in time" into a new instance, look, then delete it.

## Safety and data law (Group 11)

- **Rate limits** (sign-in, sign-up, password reset, public forms, webhooks) are kept in each server's memory. That
  is fine for one server. With two or more servers behind a load balancer, move them to Redis (ElastiCache) or
  add AWS WAF rate rules, or each server counts separately.
- **Two-step sign-in** codes depend on the server's clock. Keep NTP on (default on AWS).
- **Privacy:** the nightly tick also removes old lost leads when a company turns that on (Settings → Privacy and DND).
  The server runs this every minute by itself, like drips and reminders (see `CRON_SECRET` in `.env.example` for more than one server).
- Put a privacy policy page on your website and link it from the enquiry form's notice. The DPDP Act also expects
  a named contact for privacy requests: add one to the policy.

## Files (brochures, photos, logos)

These are stored inside the database today, so database backups include them. That's simple and fine
for the first few hundred companies. When the database passes roughly 20–30 GB, move files to cloud
storage (Cloudflare R2 or AWS S3) to keep the database small and fast.

## Before the first real customer

- [ ] `APP_URL` set, `/api/health` shows email and appUrl true
- [ ] Sign up, verify email, forgot password: all three emails arrive
- [ ] Cashfree live keys set and `PAYMENTS_TEST_MODE` removed, one real ₹ payment tested and refunded
- [ ] Tested by closing the page right after paying: the plan still starts
- [ ] Remove `public/samples` (demo files)
- [ ] Backups on, one restore tested
- [ ] Owner account uses two-step sign-in (Settings → Two-step sign-in)
- [ ] Privacy policy page live, with a contact for data requests

## The admin panel (`/admin`)

For the owner of TAG CRM, not for customers: every company, person, payment and enquiry in one place, with graphs.

1. In the server's `.env` set `ADMIN_EMAILS` to your own email address, then restart the CRM. The OTPs go there, so sending
   email must work.
2. Open `https://<your CRM address>/admin` and choose the admin password: one you don't use anywhere else. Type the OTP from
   the email. The password counts only after that, so nobody else can choose it.
3. From then on: the password, then the OTP. The panel stays open in that browser for 12 hours, or until you sign out.

Forgotten the password? "Forgot password?" on that page lets you choose a new one, again with an OTP. This also closes the
panel on every other device. If you get an OTP you didn't ask for, someone knows your password: choose a new one.

To let someone help you, open them in Contacts → "Let them open this panel". They use their own TAG CRM login, and it works
only while they use two-step sign-in. They can't make other helpers, delete a company or change a main admin.

It never shows the names or numbers of your customers' own leads, only how many there are. Every download and change is
written in its activity log.

## Switching on automation (paid add-on)

Automation isn't part of any plan. A company sees prices and a "Get a quote" button until it's switched on. After they have
paid: admin panel → Companies → the company → **Automation (paid extra)**. Switched off again, their rules are kept.

What the CRM runs by itself: WhatsApp (needs their WhatsApp Business connection and templates approved by Meta), email,
SMS, tasks, tags and alerts. **Instagram replies are not built into the CRM**: set them up with an outside tool such as
Make, and send the leads in through Lead sources.

## Device limit (one phone and one computer per login)

Each login works on one phone and one computer. A new device needs a code emailed to the person, and each
login can change phone (and computer) 3 times in 30 days. When a customer has really lost their devices and
hit the limit: admin panel → Contacts → the person → **Allow a new device**.

They can then sign in on the new device with an emailed code. Email sending must work for this
feature: without it, nobody can move to a new phone.

## Payments with Cashfree

1. In the Cashfree dashboard finish the business checks (KYC), then **Developers → Whitelisting**: add `https://<your CRM address>`.
   They look for Contact, Terms, Refunds and prices in ₹ on the site.
2. **Developers → API Keys** (live, not test): copy the App ID and Secret Key into the server's `.env` as `CASHFREE_APP_ID` and `CASHFREE_SECRET_KEY`.
3. Remove `PAYMENTS_TEST_MODE` from `.env` and restart. The "Test mode" mark on Plan & billing goes away.
4. Pay once for real, check that the plan starts, and refund it in the Cashfree dashboard.

No webhook has to be set up: every order carries the address `/api/hooks/cashfree`, signed with the same Secret Key.
A plan starts only after Cashfree itself says the order is paid in full. As a safety net, the scheduler and the Plan & billing
page ask about unfinished orders for 7 days. **Test keys** work on a live server only while `PAYMENTS_TEST_MODE=1`: anyone can
"pay" with a public test card, so don't leave that on once you have customers.

## Auto-pay for the free trial (Cashfree)

With `AUTOPAY=1`, a new company must approve auto-pay before the 5 free days begin. Turn it on only when all of this is ready:

1. Ask Cashfree support to **activate Subscriptions with UPI AutoPay** (cards and bank account too) on the live account. It isn't on by default. Ask about its charges.
2. Email sending works (`npm run set-mailbox` or Resend) and `APP_URL` is set. Nobody is charged unless the reminder email went out first.
3. `CRON_SECRET` is set and a cron calls `/api/cron/tick` every minute:
   `* * * * * curl -fsS -m 55 -H "Authorization: Bearer <CRON_SECRET>" http://127.0.0.1:3000/api/cron/tick >/dev/null`
4. Set `AUTOPAY=1` in `.env` and restart. If keys, email or `CRON_SECRET` are missing, it stays off and the log says which.
5. Optional, for faster updates: in Cashfree **Developers → Webhooks**, add `https://<your CRM address>/api/hooks/cashfree` for the Subscription events. Without it the CRM asks Cashfree itself.

Each payment: email about 2 days before, request to the bank the day before, money taken around noon. The plan stays on for up to 2 more days while the
bank finishes. If the payment fails, auto-pay stops, the customer is told by email and can pay by hand. Banks allow auto-pay below ₹15,000, so bigger teams and yearly plans pay by hand.
Switching `AUTOPAY` off later: people who hadn't started get the normal 5-day trial, and approvals already given keep working.

## Razorpay webhook, if you use Razorpay instead (starts the plan even if the customer closes the page)

1. Make a long random secret and set it as `RAZORPAY_WEBHOOK_SECRET` on the server.
2. In the Razorpay Dashboard open **Account & Settings → Webhooks → Add**. Address: `https://<your CRM address>/api/hooks/razorpay`.
   Secret: the same one. Events: `payment.captured` and `order.paid`. Test mode and live mode each need their own webhook.
3. Keep **automatic capture** on in Razorpay's payment settings. A payment that is only "authorised" is returned to the customer.
4. Test: pay, and close the page before it returns. The plan should start within a minute and an email should arrive.

As a second safety net, the scheduler (`/api/cron/tick`) and the Plan & billing page ask Razorpay about unfinished orders for 7 days.

## Emails without Resend (an ordinary mailbox)

Free if you already have a mailbox. On the server, in the CRM folder: `npm run set-mailbox`, then `pm2 restart tag-crm`.
It asks for the address and password, tests them and saves them in `.env`. In Titan, first allow other apps to use the
mailbox; for Gmail use an app password. `/api/health` then shows `"email": true`. Only our own emails (codes, resets,
receipts) go this way. Mailboxes allow a limited number of emails an hour, so move to Resend as the CRM grows.

## Continue with Google

Free. Without both keys the button is hidden and everything else works as before.

1. In [Google Cloud](https://console.cloud.google.com/auth/clients) create a client of type **Web application**. Under
   "Authorised redirect URIs" add `https://thetagcrm.com/api/auth/google/callback` (the live `APP_URL` + that path; if the
   CRM moves to `app.thetagcrm.com`, add that one as well, or Google shows `redirect_uri_mismatch`) and,
   for testing, `http://localhost:3000/api/auth/google/callback`. They must match exactly.
2. Under **Audience**, click **Publish app**, or only listed test users can sign in.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `APP_URL`, then restart. `/api/health` shows `"google": true`.

People who come through Google need no emailed code on a new phone or computer, but the limit (one phone, one computer,
3 changes in 30 days) still counts. An authenticator code is still asked for if they use two-step sign-in. An owner whose
email was never confirmed presses one button the first time; their old password then stops working unless they type it there.

## Ask TAG's voice

Ask TAG speaks English with the same voice as the website's Listen button (Kokoro-82M, free, Apache 2.0). It runs
inside the CRM, so there is no monthly cost and nothing spoken is sent to another company.

1. After pulling the new code: `ONNXRUNTIME_NODE_INSTALL=skip npm ci` (skips a large download for graphics cards).
2. Once per server: `npm run get-voice` (93 MB, into `models/voice`, which is not in git).
3. `npm run build`, restart, and check that `/api/health` shows `"voice":true`.

It needs about 500 MB of free memory while in use, and a normal Linux such as Ubuntu or Debian (not Alpine). One
sentence is made at a time; when many people are waiting, or if the voice can't start, browsers use their own voice.
On a server with less memory set `TAG_VOICE=off`. Hindi and the other languages use the browser's voice.
