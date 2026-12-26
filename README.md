# TAG CRM

Calling workspace for sales teams: import leads (paste or PDF/OCR), tap to call, log the outcome and notes, schedule follow-ups.

## Run locally
Install Node.js 22+, then:

```
npm install
npm run dev
```

Open http://localhost:3000, choose **Create your company account**, and sign in.
With no `DATABASE_URL` set, data goes to an embedded Postgres in `./.data` (nothing to install). Delete that folder to start over.

## Production

See **[DEPLOY.md](DEPLOY.md)** for putting it online step by step (hosting, database, domain, email, backups).
Set `DATABASE_URL` to a hosted Postgres (Supabase, Neon, RDS…), then `npm run build` and `npm start`.
Tables are created automatically on first start from `lib/schema.sql`. Serve over HTTPS (session cookies are `Secure` in production).
See `.env.example` for every setting.

## Plans and payments
Plans live in `lib/plans.js` (prices, seat limits, features). New companies get a 5-day trial with all Imperial features. The names customers see are in `PLAN_NAMES`; in the code and the database the plans keep their old ids (`calling`, `team`, `business`). A plan lasts 28 days (`PLAN_DAYS`), or a year when paid yearly.
- **Solitaire** (`calling`) ₹999 for 28 days (₹799/month paid yearly), 1 user: calling queue, all import types, notes, follow-ups.
- **Imperial** (`team`) ₹1,199 per user for 28 days (₹999 paid yearly): adds teammates, lead assignment and the manager view. 6 or more users get 10% off the whole bill.
- **Premium**: extra features built on request. Customers book an appointment with our expert (`/api/expert` emails `SUPPORT_EMAIL`).
- **Expert services** (`SERVICES` in `lib/plans.js`, menu: Manage): automation, website (from ₹41,000), app, software, Meta ads (from ₹21,000 a month).
When a plan ends, leads stay visible but calling and importing pause, and teammates are locked out until renewal.

Checkout uses Cashfree when `CASHFREE_APP_ID` and `CASHFREE_SECRET_KEY` are set (`lib/cashfree.js`), or Razorpay when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are; each payment is a one-off order that extends the plan by 28 days or a year.

**Auto-pay** (`AUTOPAY=1`, `lib/autopay.js`): new companies set up Cashfree auto-pay to begin the 5-day trial, pay nothing that day, get an email about 2 days before the trial ends, and are charged the day after it, then every 28 days. They can cancel any time in Plan & billing. Off by default, because Cashfree must activate it first (DEPLOY.md). Without keys, development shows a test checkout that charges nothing.

## Importing
Files are read in the browser (`app/components/lead-parser.js`): Excel/ODS/CSV, PDF (scanned pages via OCR), photos (OCR), `.vcf` contacts, `.docx`, and pasted text from Excel, WhatsApp or notes. Columns are matched automatically and can be changed; extra columns are kept as lead details.

## How it is organised
- `lib/schema.sql` – every table (companies, users, sessions, leads, call_logs, reminders, properties, deals, accounts, targets, lead_sources, captures, webhooks…). Runs on every start and is idempotent: only ever append `ALTER … IF NOT EXISTS` / `CREATE … IF NOT EXISTS`. Every row carries `company_id`.
- `lib/db.js` – Postgres connection (hosted via `pg`, or embedded PGlite locally).
- `lib/auth.js` – scrypt password hashing, database-backed sessions in an httpOnly cookie.
- `lib/api.js` – route wrapper (sign-in / admin checks, same-origin check for writes), phone helpers.
- `app/api/…` – auth, leads, import, call logs, team.
- `app/(app)/` – signed-in pages: calling queue, import, team, billing. `app/pricing` – public pricing page.
- `app/components/` – app shell, shared UI, plan cards, and the lead file parser.

## Roles
- **Owner / admin**: see every lead in the company, assign leads, add teammates.
- **Agent**: sees and calls only leads assigned to them.
- **You, the owner of TAG CRM**: the admin panel at `/admin`, across every company. See below.

## Admin panel (`/admin`)
For the people who run TAG CRM, not for customers. It opens with its own password and then an OTP emailed to `ADMIN_EMAILS`; no TAG CRM login is needed. Helpers the main admin lets in use their own login. Setup: DEPLOY.md, "The admin panel".

| Page | What it shows and does |
|---|---|
| Overview | People, active and not active today, companies, money, enquiries, calls and leads, with graphs for today, 7, 30, 90 days or a year. Plans ending soon, new companies |
| Who is active | Any day: who opened TAG CRM, for how long, their calls, and who did not. By hour and for 30 days |
| Contacts | Everyone with a login. Search, filter, call, WhatsApp, email, copy all numbers, save to your phone (.vcf), Excel. One person: their days, devices and help buttons (password reset, new device, sign out…) |
| Companies | Plan, people, use and payments. Save a payment by hand, add days, change or end a plan, automation, private note, block, delete |
| Enquiries | Everyone who asked for something on the website or in the CRM, and contacts you add yourself |
| Payments | Money by month, every payment, auto-pay |
| What they use | Which parts of the CRM are used, busiest hours, devices, languages |
| Activity log | What happened in every company, and everything done in this panel |
| Settings and server | A message to all customers, who can open the panel, and whether email, payments and the database work |

Customers' own leads are only counted, never shown by name or number. Whoever runs the panel can't read them there.

Duplicate numbers are detected per company by the last 10 digits, so `+91 98765 43210` and `09876543210` count as one lead.
Leads saved by the earlier browser-only pilot are offered for a one-click move into the account on first sign-in.

## Sample data
`sample-data/` has files to try the importer: an Excel sheet (40 leads, plus 2 repeats and 1 row without a number), a CSV, phone contacts (.vcf), a PDF and text to paste.
All numbers are fictional (+1 212-555-01xx, a range reserved for films and tests) and emails use example.com, so nothing reaches a real person.

## No double booking
One person can't have two calls or meetings starting at the same minute. Checked for Call and Meeting tasks, callbacks and visits (`lib/busy.js`); the form names who is already booked and offers the next free time, 10 minutes at a time. Teammates can still call at the same time as each other, and two buyers can share one visit (*Take both together*). Not checked: other task types, reminders, "not picked up" retries, file imports, tasks made by automations, and leads moved to someone else in bulk.

## AI (Ask TAG)
Ask TAG is the 3D robot assistant (Three.js, built from simple shapes in `app/components/robot.jsx`).
- **AI priority score** for every lead (status, due callbacks, fresh leads, missed calls, urgency). The queue can sort by it.
- **AI co-pilot** in each lead: *Brief me*, *Tidy my notes* (also picks the outcome and callback time), *Write WhatsApp*.
- **Ask TAG** chat (bottom-right, or Ctrl/⌘+K): who to call first, what's due, hot leads, today's numbers. Tap a name to open the lead.

Without a key everything runs on built-in rules. To let Claude (model `claude-opus-5-5`) write the answers, set `ANTHROPIC_API_KEY` in `.env.local` and restart. Each AI action is one API request, billed to that key.

**Google Gemini instead:** set `GEMINI_API_KEY` (from [Google AI Studio](https://aistudio.google.com/apikey)) and leave `ANTHROPIC_API_KEY` empty. Code: `lib/gemini.js`. On a free key Google may use and read what is sent, so in the chat known names, phone numbers and emails are swapped for codes and call notes are left out, and *Brief me*, *Tidy my notes* and *Write WhatsApp* stay on built-in rules. A name that is not in the CRM can't be recognised, so it is sent as typed, and report totals are sent too. For real customers turn on billing in Google and set `GEMINI_PAID=1`. When the free limit is reached, the built-in rules answer.

**Switched off for now:** the chat bot (robot button, chat window, spoken daily plan) is off in `lib/features.js`. Set `CHAT_BOT = true` to bring it back. Reminder, task and call pop-ups, lead scores and the AI buttons on a lead still work.

### Ask TAG as an assistant (reminders, today's plan, voice)

- **Today tab**: missed callbacks (call these first), calls due today, site visits, reminders, best new leads and, for managers, who on the team is calling right now.
- **Ask tab**: type or use the mic. It can take actions:
  - "Remind me to call Rahul at 5 pm"
  - "Book a site visit with Aarav tomorrow 11 am"
  - "Call Ananya back on Monday evening"
  - "Who did I miss?" / "Is anyone calling?"
  When two leads share a name, add the last digits of the number ("Aarav 0100").
- **Morning briefing**: the first time you open the CRM each day, Ask TAG reads out your plan (after your first click, since browsers need that before a page can speak). You can switch it off in the panel's settings.
- **Alerts**: reminders and callbacks pop up and are spoken when they're due. Desktop alerts can be turned on in settings.
- **Voice**: run `npm run get-voice` once and Ask TAG speaks English with its own voice (Kokoro-82M, free, made on your server, nothing is sent out). Without it, or in other languages, it uses the most natural voice the browser has. To use your own voice, clone it in ElevenLabs and set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`. Spoken text is then sent to ElevenLabs.

### Brochures (property library and WhatsApp sharing)

- **Brochures** page: add a property with its type, price, location, Google Maps link, highlights, description, any number of brochure PDFs and photos.
- **Upload many brochures** (or drop PDFs on the page): one property per PDF. Ask TAG reads each brochure to fill in BHK, price, location and highlights (better with `ANTHROPIC_API_KEY`), and uses the first page as the cover.
- **Keep it**: long term, or short term until a date. When the date passes, the listing moves to "Ended", can't be shared, and its links show "no longer available".
- **Share**: pick a lead, type a number, or choose the chat in WhatsApp. The message has a time-based greeting, the highlights, your signature and a link to a property page (photos, brochure download, map, call/WhatsApp buttons). On phones, "Send PDF too" attaches the brochure file itself.
- **Several at once**: tick two or more (up to 20) on the Brochures page, or in "Send brochure" on the call screen, and star the ones you recommend. The customer gets one link (`/picks/<code>`) with all of them, recommended ones first; each opens its own page. Opens are counted for every property separately. Code: `app/api/properties/share`, `app/picks`, `property_shares.bundle`.
- **Linked to leads**: "Send brochure" on the call screen; each lead shows the brochures sent, by whom, and how many times the buyer opened the page (link previews and your own team's views are not counted).
- Files are stored in the database (PDF up to 25 MB, photos shrunk before upload). Set `APP_URL` in production so links point to your public address.

### Account basics

- **Forgot password**: the sign-in page sends a one-time reset link (works for 1 hour, once). Resetting signs out all other devices.
- **Email verification**: new accounts get a verification email; a banner reminds people until they verify.
- **Settings** (`/settings`): your name and mobile, change password, company name, logo (shown in the menu and on brochure pages) and time zone (owners and admins), alerts on this device, and data export.
- Emails go through Resend (`RESEND_API_KEY`, `EMAIL_FROM`), or through an ordinary mailbox (`npm run set-mailbox`), which carries codes, resets and receipts but not messages to leads. Without either, they are printed in the server log during development. In production `APP_URL` is required so links in emails can't be pointed elsewhere.

### All leads, tags, export and duplicates

- **All leads** (`/leads`): search by name, number, email, tag or any detail; filter by status, source, tag, person and callback.
- **Bulk actions**: select leads (or all that match), then change status, add or remove a tag, set the source, assign (Imperial plan), WhatsApp them one chat after another, export, merge, or delete (admins).
- **Tags and source** on every lead (lead screen and import). A "Source" or "Tags" column in an imported file is read automatically.
- **Export** to Excel or CSV from All leads or Settings, even after a plan ends.
- **Find duplicates**: leads with the same email or full name; pick which to keep and merge. Calls, reminders and sent brochures move over, and the old numbers are remembered so re-importing them doesn't bring the duplicate back.
- `GET /api/health` reports whether the database is up, for uptime monitors.

### Any industry: stages, fields and words

- Sign-up asks for a mobile number (compulsory, no code is sent), also with Google. Accounts made before this are not asked.
- At sign-up a company picks its industry: Real estate, Software/SaaS, Education, Insurance, Loans & finance, Agency & services, or Other. Templates live in `lib/industries.js`.
- Each industry brings its own **lead stages** (each stage has a *type*: new, positive, meeting, later, noanswer, won, lost, invalid, so scoring and reminders work whatever the stage is called), **lead fields** (Budget, Course, Company size…) and **words** ("site visit" vs "demo", "Brochures" vs "Catalog").
- Owners can change all of it in **Settings → Pipeline**: rename, reorder, add or remove stages (leads move with them), add custom fields (text, number, choice list, date), or switch industry.
- Won / lost / wrong-number leads stay in the call queue but score low, so they drop to the bottom.

### Deals, pipeline board and forecast (`/deals`)

- A **deal** has a name, value in ₹ (type "2.5 lakh", "1.2 cr", "45k"), stage, expected close date, owner, and is linked to a lead and/or an account.
- **Board**: drag deals between stages (each stage has a % chance of closing). Won / Lost columns show the last 30 days. **List** view with Open/Won/Lost tabs and sorting.
- **Won** moves the lead to the company's first "won" stage. **Lost** asks for a reason from the company's list (plus a note). Lost deals can be reopened.
- **Forecast**: per person per month: target, won, likely (value × stage chance for deals due that month), progress bar; owners set monthly targets inline. Also why deals were lost, and overdue / undated deals.
- Deal stages, chances and lost reasons per company: **Settings → Deal pipeline**. Templates per industry in `lib/deals.js`.
- Admins see every deal; others see deals they own or whose lead is assigned to them.

### Accounts (companies you sell to) (`/accounts`)

- An account is a company with its contacts (leads) and deals. Each lead has a **Works at** line (account + job title).
- Importing a file with a Company/Organisation column and a Designation/Job title column creates and links accounts automatically. Exports include "Works at" and "Job title".

### Lead sources: leads come in by themselves (`/sources`, owners and admins)

Every source gets a secret address `/api/in/<token>`; leads posted there land in the call queue within seconds. Tools that ask for an API key (Make, Pabbly) can instead post to `/api/in` with the same token in an `X-API-Key` header (or `Authorization: Bearer <token>`).
- **Website form**: a hosted form page `/f/<token>` (shareable link, QR, `?embed=1` for an iframe) or your own HTML form. Spam trap field `_hp`. UTM tags are kept.
- **Facebook & Instagram lead ads** (Meta webhook + Page access token; checks `X-Hub-Signature-256` with the app secret), **Google Ads lead forms** (webhook + key), **IndiaMART** (push, or pull with CRM key via "Fetch now"), **JustDial**, **portals** (99acres, MagicBricks, Housing…), **Zapier / Make / Pabbly**, **Google Sheets & Forms** (Apps Script shown in the app), and a plain **API** (JSON or form fields, one lead or `{"leads":[…]}` up to 500).
- Fields are recognised by name (name / first+last, phone / mobile, email, company, job title); everything else is kept as lead details and fills custom fields with the same name.
- A phone number that's already a lead is not added again: that lead is marked "Enquired again" and moved up for a callback.
- Each source has a **Recent** log (new / already a lead / skipped / problem), can be switched off, labelled, tagged, given to one person, or given a new address.
- **Who gets new leads**: all to the owner, or take turns between chosen people, with rules first ("if City has Baner → Amit"). Imports can also "Share out automatically". Sharing among a team needs the Imperial plan.
- **Outgoing webhooks**: TAG CRM POSTs JSON to your URL on `lead.created`, `leads.imported`, `lead.stage_changed`, `deal.won`, `deal.lost`, signed in `X-Tag-Signature` (`sha256=` HMAC of the body with the webhook's secret). HTTPS only; private-network addresses are refused (set `ALLOW_PRIVATE_WEBHOOKS=1` only for local testing).
