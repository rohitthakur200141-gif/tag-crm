# TAG CRM: handoff for the next Claude session

> **How to use this file.** Unzip the project, open the folder in Claude Code (desktop app → Code, or `claude` in a terminal inside the folder), and send this as your first message:
>
> *"Read HANDOFF.md, README.md and AGENTS.md in this folder fully before doing anything. Then run the project, confirm it works, and wait for me to say which group to start."*
>
> Then say, for example, **"Start group 5"**. Everything Claude needs is below.

---

## 1. What this product is

**TAG CRM** ("TAG" = Taskaura Global; the assistant is the 3D robot **Ask TAG**) is a SaaS calling CRM for sales teams in India. It started for real estate and is now made for **any business that works leads**: SaaS, education, insurance, loans, agencies, real estate and others.

The owner (not a developer) builds it feature by feature with Claude. Work is done in **numbered groups** from an agreed 48-item list. **Groups 1–4 are done. Groups 5–11 are left. Hosting on AWS is deliberately last.**

### How the owner likes to work (follow this)
- Plain, simple English. No jargon in messages to them. Short summaries of what changed and what they can now do.
- Do one group at a time. When a group is finished and tested, summarise it, then ask: *"Shall I start group N?"*
- **Test everything yourself** (API with curl, screens in a browser on laptop **and** phone width) before saying it's done. Never ask the owner to test for you.
- If something must happen outside the app (an account at Meta, a DLT registration, etc.), say so clearly and honestly. Never pretend an integration works live when it can only be tested after hosting.
- Don't change the design language: white and sapphire glass, like the marketing website (see **Design: Porcelain & Sapphire** in section 4), and the existing CSS classes. The robot stays as it is.
- Deployment (AWS + own domain) is to be done **at the very end**, only when the owner asks.

---

## 2. Run it

Needs Node.js 22+.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and create a company account. With no `DATABASE_URL`, data is stored in an embedded Postgres (PGlite) in `./.data`. Delete that folder to start over. All settings are listed in `.env.example`; copy it to `.env.local` to set keys (Anthropic, Razorpay, Resend, ElevenLabs). Everything works without keys: AI falls back to rules, emails print in the server log, and payments show a test checkout.

**Check it's healthy:** `curl localhost:3000/api/health` returns `{"ok":true,"db":"up",…}`.

---

## 3. Stack and rules you must know (read before writing code)

- **Next.js 16.5 App Router + React 19, plain JavaScript (`.js` / `.jsx`), no TypeScript, no Tailwind.** One CSS file, `app/globals.css`. Add new styles at the end, reusing existing classes (`card`, `card-head`, `card-pad`, `btn`, `btn-primary`, `btn-sm`, `btn-ghost`, `btn-danger`, `badge`, `segmented`, `filter-bar`, `table-wrap`, `grid`, `notice`, `hint`, `stack`, `row-gap`, `grow`, `form-grid`, `field`, `label`, `input`, `select`, `modal`…).
- **This Next.js has breaking changes compared with older versions.** Read the docs in `node_modules/next/dist/docs/` before using any Next API. `params` and `searchParams` are **async** (`await params`). There is no `middleware.js` in use.
- **Database:** `lib/db.js` exports `query(sql, params)` and `transaction(async q => …)`. It uses Postgres via `pg` when `DATABASE_URL` is set, otherwise PGlite (`PGLITE_DIR` overrides the folder).
- **Schema:** `lib/schema.sql` runs **on every start** and must stay idempotent. Never edit old blocks. **Append** a new block (`-- v20: …`) using `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE … ADD COLUMN IF NOT EXISTS`. The last block is **v19** (greeting_clips). v18 (leads consent/DND/anonymised_at, dnd_numbers, users totp_* and recovery_codes, companies.security/privacy, auth_tokens kind login2fa). v17: projects, towers, units, partners, site_visits, bookings, companies.realty. v16: push. v15: after-sale tables. v14: roles/teams/permissions/audit; v13: stage_changes, summary. The leads trigger `leads_stage_stamp` is redefined in v11, v12 and v13; the last one wins, so change it only by adding a new block. Every table has `company_id`, and every query must filter by the signed-in user's company.
- **API routes:** wrap every handler in `route(handler, options)` from `lib/api.js`:
  - `auth: 'user' | 'admin' | 'owner' | 'none'`; `requires: 'active' | 'team'`; `anyPlan: true` for read-only routes that must still work after a plan ends; `upload: true` for multipart.
  - The handler receives `{ request, user, params }`, with `params` already awaited.
  - **Writes must be JSON from the same site**, otherwise the request is blocked with 403. Use `readBody(request)`, `json(data)`, `fail(message, status)`, `text(value, max)`, `parseDate`, `cleanPhone`, `phoneKey`.
  - **Route files may only export HTTP handlers** (`GET`, `POST`…). Put shared helpers in `lib/`.
  - Public endpoints that outsiders call (like `/api/in/[token]`, and `/api/in`, which takes the same token as an API key in `X-API-Key` or `Authorization: Bearer`; both share `lib/lead-intake.js`) are plain handlers **without** `route()`, because they must accept form posts and other sites.
- **Browser calls:** `api(path, { method, body })` from `app/components/ui.jsx` always sends JSON and throws `Error(message)` on failure. Also in `ui.jsx`: `useSession()` (the signed-in user, with `user.access` = plan/features), `useToast()`, `Modal`, `Empty`, `Avatar` (sizes `xs`, `sm`, `lg`), `StatusPill`, `useStages`, `isAdmin`, `relativeTime`, `rupees`.
- **User object** (`lib/auth.js` → `currentUser()`): id, name, email, role (`owner` | `admin` | `agent`), companyId, companyName, industry, stages, fields, dealStages, lostReasons, timeZone, hasLogo, access `{ plan, active, daysLeft, features: { calling, team } }`.
- **Industries** (`lib/industries.js`, shared by server and browser): `setupOf(user)` → `{ industry, label, stages, fields, terms }`. Each stage has a **type** (`new`, `positive`, `meeting`, `later`, `noanswer`, `won`, `lost`, `invalid`). Logic must use types, never stage names. `CLOSED_TYPES = won, lost, invalid`. **Closed leads stay in the call queue and drop to the bottom**; they do not leave it.
- **Deals** (`lib/deals.js` shared, `lib/sales.js` server-only): `money(n, short)` and `parseMoney("2.5 lakh")`. Agents see deals they own, or whose lead is assigned to them.
- **Leads in automatically** (`lib/capture.js`, `lib/assign.js`, `lib/webhooks.js`, `lib/sources.js`): `captureLeads(source, items)` saves leads from any source, and `pickAssignee(ctx, lead)` applies auto-assign rules. Call `fireWebhooks(companyId, event, data)` after something happens (it runs after the response through `after()` and never throws). **When you add new events (group 5+), add them to `WEBHOOK_EVENTS`.**
- **Plans** (`lib/plans.js`): Trial (5 days, Team features; schema v26 sets the default), Calling (1 user), Team (per user). Gate team features with `user.access.features.team`.
- **Icons:** `<Icon name="…" />` from `app/components/icons.jsx`. Add new ones there as small inline SVG paths.
- **Navigation:** `app/components/shell.jsx` has these sections:
  - Calling: Call queue, Follow-ups, All leads, Tasks, Import, Lead sources (admins), Brochures
  - Messaging: Templates, Automations (admins)
  - Sales: Deals, Accounts, Reports
  - Manage: Team, Plan & billing, Settings

  Sign out is a labelled button below the plan box in the sidebar, plus a Sign out card at the bottom of Settings for phones.
- **Phone layout:** at ≤980px the sidebar becomes a horizontal top bar showing icons only. Every page must have **no sideways overflow at 375px width**. Check `document.documentElement.scrollWidth === innerWidth`.
- **Wording:** Indian context. ₹, lakh/crore, IST, WhatsApp-first, +91 numbers.

### Safety and privacy rules
- Never test on the owner's real data (`./.data`). Use a throwaway database: `PGLITE_DIR=/tmp/tag-test npx next start -p 3123` after `npx next build`.
- Never put API keys in code or in the zip. Keys go only in `.env.local` (git-ignored).
- Keep every query scoped to `company_id`. Check that another company gets 404, and an agent gets 403 where admins only are allowed.
- Remove `public/samples` before launch.

### How to test (this is how groups 1–4 were verified)
1. Run `npx next build` (must pass with no errors).
2. Start a test server:
   ```bash
   EMAIL_LOG=1 PAYMENTS_TEST_MODE=1 ALLOW_PRIVATE_WEBHOOKS=1 PGLITE_DIR=/tmp/tag-test npx next start -p 3123
   ```
3. Create two companies (for example a real-estate one with an owner and an agent, and a SaaS one), sign in with curl cookie jars, and test each API, including the "should fail" cases.
4. Check the screens in a browser at desktop width and at 375×812. Look for overflow, squeezed inputs and misaligned buttons.
5. Stop the test server. Leave the owner's `npm run dev` running.

---

## 4. What is already built (groups 1–4 and earlier)

**Core:**
- Company sign-up and sign-in, with scrypt passwords, database sessions and an httpOnly cookie.
- Roles: owner, admin, agent. Team page and seat-based plans.
- Razorpay checkout, with a test mode.

**Calling:**
- Call queue with an AI priority score.
- Tap-to-call screen: outcome, notes, callback time and history.
- Follow-ups.
- Ask TAG, the 3D robot: chat, today's plan, voice, reminders, morning briefing, and lead brief / tidy notes / WhatsApp draft. It uses Claude when `ANTHROPIC_API_KEY` is set, otherwise rules.

**Import:**
- File types: Excel, CSV, PDF (including scanned pages via OCR), photos via OCR, .vcf contacts, .docx, and pasted text.
- Columns are matched automatically. Duplicates are matched on the last 10 digits of the phone number.

**Brochures:**
- A property or product library, with WhatsApp sharing and a public page `/p/<token>` that tracks opens.

**Group 1:**
- Forgot password and email verification (through Resend).
- Settings page (profile, password, company, logo, time zone, alerts).
- Excel/CSV export.
- All leads page with filters and bulk actions.
- Tags and source on each lead.
- Find and merge duplicates.
- Deploy preparation: Dockerfile, DEPLOY.md, `/api/health`, `scripts/backup.sh`.

**Group 2:**
- Custom lead stages, each with a type.
- Custom lead fields.
- An industry template chosen at sign-up.
- Words that change by industry, and a catalog that works for any industry.

**Group 3:**
- Deals in ₹, linked to a lead and/or account.
- Pipeline board with drag and drop, plus a list view.
- Won/lost with lost reasons.
- Monthly targets and forecast per salesperson.
- Accounts (B2B companies, with contacts and a "Works at" line).
- Settings → Deal pipeline.

**Group 4:**
- Lead sources:
  - website form `/f/<token>` with embed code
  - Facebook/Instagram lead ads
  - Google Ads lead forms
  - IndiaMART (push, or pull with "Fetch now")
  - JustDial
  - property portals
  - Zapier/Make/Pabbly
  - Google Sheets/Forms through Apps Script
  - a plain API
- Repeat enquiries are recorded instead of duplicated.
- A recent-activity log for each source.
- Auto-assign: all to the owner, or round robin, with rules first. Import can also "share out automatically".
- Outgoing signed webhooks.

**Reports, profit and loss (first part of group 6):**
- `/reports` page and `GET /api/reports?month=YYYY-MM&person=<id>|all` (`lib/reports.js`). Shows sales, deals won, costs, expenses, profit/loss, leads converted, win rate, calls and target for a month, plus 12-month growth charts (hand-drawn SVG in `app/components/charts.jsx`, with a table view) and an Excel download.
- **Who sees what:** owners and admins see the whole company, a per-person table, or any one person. Everyone else only ever gets their own numbers (asking for someone else returns 403).
- Money is counted when a deal is **won**, by its owner. Profit = won value − deal costs − expenses.
- Deals have an optional **cost** (`deals.cost`). **Expenses** (`/api/expenses`, `/api/expenses/[id]`): admins add them for anyone or the whole company; others add and delete only their own.
- "Converted" = leads now in a won-type stage whose stage changed that month (`leads.stage_changed_at`, set by a database trigger on every stage change).
- Fixed: the sidebar crashed every page for non-admin teammates (an admin-only link was `false`).

**Group 5 (messaging and automations), done:**
- **Channels** per company (`lib/channels.js`, Settings → Messaging & calling, admins): WhatsApp Cloud API, email via the company's Resend key, SMS via MSG91 (DLT), cloud telephony (Exotel, Twilio). Secrets are stored in `channels.secrets` and never sent to the browser.
- **Templates** (`/templates`, `lib/templates.js`, `lib/placeholders.js`): `{first_name}`, `{agent}`, any lead field like `{project}`. WhatsApp templates carry the Meta-approved name; `params` map placeholders to `{{1}}`…; SMS carry the MSG91/DLT id.
- **Sending** (`lib/messaging.js` → `sendToLead`): every message is stored in `messages` and shown on the lead screen. WhatsApp without the API = one-tap wa.me, recorded as `manual`. Free-text WhatsApp only inside the 24-hour window. Without a provider in development, email/SMS are written to the log (`logged`).
- **Replies:** `/api/hooks/whatsapp/[token]` (Meta webhook, signature checked with the app secret): stores replies, unknown numbers become leads, delivery/read statuses update, drips stop.
- **Automations** (`lib/automations.js`, `/automations`): triggers lead_created (not file imports), stage_changed, no_answer N, callback_missed, idle N days, replied, deal_won/lost. Actions: send template, task, assign, tag, move stage, alert admins, start drip. `fireAutomations` runs after the response; `automation_hits` makes time-based rules run once per occasion; chains stop 3 deep. Every run is logged in `automation_runs`. **Paid add-on (v27):** nothing runs, and the page shows prices (`AUTOMATION` in `lib/plans.js`, `automation-addon.jsx`), until `companies.automations_on` is true; `route({ requires: 'automation' })` guards the APIs. Switched on by hand after payment (DEPLOY.md). Templates stay free, with ready-made ones in `lib/starter-templates.js`.
- **Drips** (`sequences`, `enrollments`): claimed with SKIP LOCKED so two runs never double-send; stop on reply / stage change.
- **Scheduler** (`lib/scheduler.js`): `/api/cron/tick` with `CRON_SECRET`, or (no secret) at most once a minute from `/api/ai/alerts`, which open pages call every minute.
- **Tasks** (`/tasks`, `lib/tasks.js`, lead screen): due tasks pop up in Ask TAG alerts with a Done button.
- **Cloud calling** (`lib/telephony.js`): "Call via Exotel/Twilio" rings the salesperson's phone (Profile mobile) then the lead; `/api/hooks/telephony/[token]` saves duration and recording (Twilio signature checked); recordings play through `/api/calls/[id]/recording`.
- Not built (say so if asked): Knowlarity and MyOperator; receiving email replies (needs inbound email); live tests of WhatsApp, MSG91, Exotel and Twilio need real accounts and a hosted address.

**Group 6 (reports and dashboards), done:**
- `/reports` has tabs (`reports-page.jsx`): Sales & profit (month, `lib/reports.js`), Calls, Leads & sources, Pipeline (date range + person, `lib/analytics.js`, `/api/reports/calls|leads|pipeline`), Team now (`/api/reports/live`, admins on Team, refreshes every 30 s). Each tab downloads to Excel. `rangeAndScope` in `lib/reports.js` enforces: admins see anyone, others only themselves (403 for someone else).
- Funnel = leads that got at least that far through the forward stages (new → positive → meeting → won); other outcomes listed apart. Stage-to-stage uses `stage_changes` (history only from v13 on).
- Email summary (`lib/summary.js`, Settings → Email summary, `/api/company/summary`): daily (yesterday) or weekly (Mondays, last 7 days) at a chosen local hour, to owners and admins, once per day (claimed with `summary_sent_on`). Runs from the scheduler tick.
- Ask TAG answers report questions: `get_report` tool for Claude, `lib/ask-reports.js` for the built-in rules.
- Deals export: `/api/deals/export` (button on Deals).
- Layout fix: `.stack` now has `grid-template-columns: minmax(0, 1fr)`, so wide tables scroll inside their card instead of widening the page on phones. **Check phone width with `innerWidth === 375`** (not only scrollWidth): a too-wide element widens the layout viewport and hides from scrollWidth.

**Group 7 (team control), done:**
- Roles: owner, admin, **manager**, agent. `currentUser()` adds `scope` (ids whose work you see: null = everyone for owner/admin; a manager's teams + self; agents self), `perms` (`lib/permissions.js`: export, delete, seePhones, editOthersDeals; owner/admin always all) and `sessionId`. Deactivated users can't sign in.
- **Visibility rule everywhere:** `($n OR x = ANY($m::uuid[]))` with `[seesAll(user), visibleIds(user)]` (`lib/auth.js`). Assigning to others: `assignable(user, id)` in `lib/leads.js`. Reports take `person` as an id array or null (`reportScope` in `lib/reports.js`).
- Hidden numbers: responses go through `maskLeads`/`maskLead`; the lead screen fetches the real number from `/api/leads/[id]/reveal` only when calling, WhatsApp or copying, and logs it.
- Teams (`/api/teams`), teammate edit/switch off/on/move work/sign out (`/api/team/[id]/…`, `lib/team.js`), sessions (`/api/sessions`), activity log (`lib/audit.js` → `audit(user, action, detail)`, `/api/audit`, CSV), response-time alert (`lib/sla.js`, run by the scheduler; `/api/company/sla`), daily call targets (`users.daily_call_target`, shown in stats and Team now).
- Download buttons are hidden for people without the export switch.

**Group 8 (after the sale), done:**
- **Careful:** `lib/billing.js` is the original **Razorpay** plan-payment code. GST/invoice helpers live in `lib/invoicing.js` (shared with the browser: GST states and rates, `computeTotals`, `amountInWords`, financial year). Server logic: `lib/after-sale.js`, tickets: `lib/tickets.js`.
- Deal page `/deals/[id]` with tabs: Quotes & invoices, Payments, After sale (checklist, documents, renewal), Support. Opened from the deal form ("Open deal page").
- Quotes are numbered when made; invoices are numberless drafts until **issued** (gapless `doc_counters` per company + financial year: QT/INV/RC prefixes from billing details). Issued invoices can't be edited or deleted, only cancelled by owners/admins. CGST+SGST when the customer's state equals the company's, else IGST.
- Printable A4 pages: `/print/doc/[id]`, `/print/receipt/[id]` (signed in) and the customer link `/d/[token]` (quote accept/decline via `/api/d/[token]`). PDFs come from the browser's Print → Save as PDF; no PDF library.
- Payments: instalment plans (split helper), payments with receipt numbers, Collections view on Deals (dues + renewals), "Money collected this month" on Reports. Reminders (3 days before / overdue; renewals 30/7/1/0 days) run in the scheduler tick (`processDuesAndRenewals`).
- Billing details (GSTIN, PAN, address, state, bank, UPI, prefixes, terms): Settings → Billing details, `/api/company/billing`.
- A backup of the original source is on the Desktop: `TAG-CRM-source-2026-12-12.zip`. The project is **not** in git; set that up before hosting.

**Group 9 (phone app), done:**
- Installable PWA: `app/manifest.js`, icons `public/app-icon-*.png` (logo on navy; `app/apple-icon.png` is still the original white one), `public/sw.js` (offline screen `public/offline.html`, push display, tap opens the lead; it never caches pages or API answers). `next.config.mjs` sends `/sw.js` with no-cache.
- Push: `web-push` package, `lib/push.js` (keys from VAPID_* env or generated once into `app_settings`), routes `/api/push/key|subscribe|test`. New leads push at once (capture + WhatsApp inbound); due reminders, tasks and callbacks push from the scheduler tick (`processPush`, each once). Needs https in production; iPhones only after Add to Home Screen.
- Client: `app/components/pwa.jsx` (`startPwa`, `useInstall`, `usePush`), Settings → Phone app & notifications, a one-time install tip on the call queue on phones.
- Brochures page: **Add brochure** (new property per PDF, or attach to one in the library), **Add property**, and **Get link** (page with everything, or only the PDF at `/p/<token>/f/<file>`; the link isn't tied to a lead).
- Continue with Google: `lib/google.js`, `app/api/auth/google/*`, `/login/google` (schema v30). Google → callback notes the person in `google_pending` → `finish` signs in, links an old account or makes a company (`lib/new-company.js`). Devices still limited (`finishSignIn` with `google: true`). Setup: DEPLOY.md.
- Ask TAG's daily plan (`agenda` and `briefingScript` in `lib/agent.js`) is personal: own leads (plus unassigned for owners/admins), tasks, hosted visits, reminders, tickets, and "Start here" (AI score + chance). Read out once a day per person and browser, the first time they open the CRM. Browsers that block sound wait for the first tap. Rules only, no AI cost.
- Chance of converting (`leads.chance`, 0–100 or NULL): slider in the after-call box and lead page (`app/components/chance.jsx`), kept per call in `call_logs.chance`; shown and filtered in All leads, in the Excel/CSV export and in webhooks. It is the caller's guess and does not change the AI score.
- Call not picked up: choosing a "Not reachable" stage plans two reminders, 6 PM today (`next_call_at`) and tomorrow at the same time (`leads.retry_at`); after 5 PM only tomorrow. `lib/retry.js` moves the second into `next_call_at` when it comes; logging any call replaces both.
- After-call prompt survives the app being closed mid-call (`pendingCall` in `dialing.jsx`, localStorage; no call time is saved in that case).
- Tested in a throwaway headless Chrome (real push through FCM, offline screen) and every page at 360 and 430 px. The built-in preview pane can't run service workers.
- Not built: an Android wrapper reading the phone's call log (needs a native app and Play Store listing). A Play Store listing of the PWA itself (Trusted Web Activity) is possible after hosting.

**Group 10 (real estate extras), done:** shown only when the industry is real estate (nav section "Real estate").
- Inventory `/inventory`: projects → towers (made in one go: floors × units per floor, numbered 101… / G01… / 1, 2, 3…) → units with type, carpet area, price, facing. Colour grid by status (available / on hold / booked / sold / not for sale); admins select units or whole floors and change them at once. `lib/realty.js`, `lib/realty-kinds.js` (shared), routes `/api/projects`, `/api/towers`, `/api/units`.
- Holds: any active user holds an available unit for a lead they can see for 1 day–1 week. An expired hold counts as available at once (`EFFECTIVE` SQL); the scheduler (`processRealty`) frees it and reminds whoever held it.
- Site visits `/visits`: month calendar, outcome needed list, host, pickup, outcome. Booking a visit moves the lead to the meeting stage. WhatsApp confirmation (opens their WhatsApp unless WhatsApp Business + an approved template is connected). Reminder N hours before (Settings → Site visit messages): to the host as a reminder/push, and to the buyer automatically by WhatsApp API or email when possible. Templates can use {visit_time}, {visit_project}, {visit_pickup}.
- Channel partners `/partners` (admins and managers): commission %, leads tagged on the lead screen, bookings, commission earned / paid.
- Booking form `/inventory/book?unit=&lead=`: buyers + co-applicants (PAN checked; no Aadhaar stored), price parts + GST + stamp duty/registration estimate, payment plan templates saved as the deal's instalments (must add up to the total), booking amount recorded with a receipt, partner commission on the agreement value. Wins (or makes) the deal, marks the unit booked, moves the lead to won. Numbered BK/2026-27/0001. PDF at `/print/booking/[id]`; shown on the deal page (admins can cancel: the unit goes back on sale). Deleting a deal also frees its unit.
- Lead screen "Property" section (`lead-realty.jsx`): project, partner, visits, held units, bookings, EMI.
- Reports → Projects tab: leads, visits, bookings, ₹ and units per project, plus partner table.
- EMI calculator `/emi` (also from a unit and a lead): EMI, total interest, other tenures and rates, "can they afford it" (from EMI budget or income), year-by-year; send on WhatsApp. Shown for every company (under Tools when not real estate).
- Tested: 83 API checks on a throwaway database, screens on laptop and at 360/430 px. Also fixed a date hydration warning on the report tabs (dates now drawn only in the browser).

**Group 11 (safety and data law), done:**
- Two-step sign-in (TOTP, `lib/totp.js`): Settings → Two-step sign-in (QR, 8 one-time recovery codes, switch off with password). Sign-in: password → `{twoFactor, ticket}` (a 15-minute `login2fa` auth token) → `/api/auth/login/code` (6-digit code or a recovery code; a used code/step can't be reused; 5 wrong codes end the ticket). Password reset does not sign a 2FA user in.
- Company sign-in rules (Settings → Sign-in rules, `/api/company/security`, `lib/security-rules.js` shared): require 2FA for nobody / owner+admins / everyone (you must use it yourself first); password length 8–14 and letters+numbers; common passwords always refused. Someone who must set it up sees only the setup screen (`TwoFactorGate` in the shell) and every API except `/api/profile/two-factor`, `/api/auth/*`, `/api/push/*` answers 403. Admins reset a teammate's 2FA from the Team page (`/api/team/[id]/two-factor`, POST). Team list shows a "2-step" badge.
- DPDP Act: consent per lead (given / withdrawn + source + date). Website form has a required tick-box with the company's notice (Settings → Privacy and DND; `{company}` placeholder); Facebook/Google ad-form leads are saved as agreed. Lead screen "Consent and privacy" (`lead-privacy.jsx`): record consent, "asked us to stop" (stops drips, clears callback), DND on/off (off = admin), admin: download their data (JSON file) and erase (type ERASE; deals/bookings/receipts stay for tax). WhatsApp reply "STOP" withdraws consent. `lib/privacy.js`.
- DND: `leads.dnd` by hand or from the company scrub list (`dnd_numbers`, Settings upload/paste, `/api/company/dnd`); `applyDndList` runs after import, capture and list changes. Lead screen shows a red banner; Call/WhatsApp/cloud call ask "They asked me to, continue". `sendToLead`: automatic messages (automations, drips: `automatic: true` or automationId) to DND/opted-out leads are not sent (drips stop); system messages stop only for opted-out; a person sending by hand must pass `confirmed: true` (UI tick-box), else 409 `needsConfirm`. Quotes/invoices and site-visit confirmations pass confirmed.
- Retention (Settings → Privacy and DND): old lost/wrong-number leads with no deal, booking or recent call, after 6–36 months: remove personal details (`anonymised_at`, hidden from lists/exports, counted in reports) or delete. Runs nightly in the scheduler (`processRetention`) or "Do it now".
- Activity log: full CSV download with from/to dates (up to 200,000 rows, `export.audit` logged), new privacy/security actions.
- Rate limits: every `auth: 'none'` route 120/min per IP (in `route()`), sign-in 60/15 min per IP, sign-up 10/hour, reset 20/15 min, code step 30/15 min, webhooks 300/min, cron 30/min, health 60/min, shared files 120/min (`tooMany` in `lib/tokens.js`; in memory per server, see DEPLOY.md).
- Backups: DEPLOY.md has a monthly restore check (`scripts/restore-check.sh`) and AWS RDS notes.
- Tested: 117 API checks on a throwaway database (incl. code replay, recovery codes, reset, retention, rate limits), screens on laptop and at 360/430 px.

**After Group 11: whole-CRM test and more business types, done:**
- Whole-CRM test across every business type (1,104 checks, every page and API as owner and caller): no 404s, no crashes, no server errors. Real-estate words that showed for every business now follow `setupOf(user).terms` (lead screen send button and "sent" list, profile hints, quote item example, sign-in page example).
- 16 business types in `lib/industries.js` (9 new: healthcare, social_media, tech_agency, fitness, travel, automobile, interiors, recruitment, solar), each with stages, lead fields, words, deal stages + lost reasons (`lib/deals.js`), after-sale checklist and `DEFAULT_GST` (`lib/invoicing.js`; healthcare 0%, real estate 5%, others 18%).
- The site-visits calendar is now for every business: `/visits` is titled `terms.Meetings` ("Appointments", "Demos", "Test drives"…), in the menu under Tools; non-real-estate lead screens show `lead-meetings.jsx` (book/list); project and pickup only for real estate; outcomes per business (`outcomesFor` in `lib/realty-kinds.js`); confirmation/reminder texts from `visitTexts(setup)` in `lib/realty.js`; Settings → "<Meeting> messages" for every admin.
- Switching business type in Settings keeps existing lead fields and adds the new type's fields (by design, so no lead data is lost).
- Tested: 622 checks across all 16 types (sign-up, stages, fields, pages, calendar + messages + host reminder wording, deal stages, checklist), screens at laptop and 360/430 px.

**Design: Porcelain & Sapphire (current, matches the marketing website), done:** white/pale-blue surfaces, ink `#101d38`, brand `#2056c4`, system fonts (no Google fonts). The old token names stay, so `--gold-grad` is now the sapphire gradient and `--on-gold` is white. The theme layer is at the end of `app/globals.css`. Stage colours (`lib/industries.js`) and the robot were left alone.
- **Blue ball** (`app/components/blue-ball.jsx`, canvas, no library): behind the page header on every signed-in page, on sign-in and on `/pricing`. It turns into a growth chart for a few seconds on Analytics and Reports. Capped at 30 fps, stops when hidden, off-screen or with reduced motion. Switch: Settings → Alerts and motion on this device (saved per browser as `tag.ball.still`).
- Emails, customer portal, property page and offline page use the same colours.

**Business analytics, done:** `/analytics` (menu: Sales → Analytics), data from `GET /api/analytics?from&to&person` → `lib/business.js`. 8 headline numbers against the previous period, "What stands out" (plain rules, no AI), 11 charts each with a Table button, person picker, Excel. Same permissions as Reports: people without team access see only their own numbers. Reuses the Reports calculations, so totals agree. Chart colours are `SERIES` in `app/components/charts.jsx` (checked for colour blindness; keep the order). `/deals?view=forecast|collections|list` opens that tab.

**(History) Design: Burgundy · Gold · Pearl theme (replaced Midnight & Champagne), done:** owner picked Burgundy #5e0b22/#7a1630 · Gold #c9a04e · Pearl white #f6f5f8 (no navy, no beige, no blue). Every button is 3D (raised, lifts on hover, presses on click): see the "Burgundy · Gold · Pearl: luxury layer and 3D buttons" block at the end of `app/globals.css`. Chart colours: burgundy, gold, charcoal. Tag/stage/unit colours are jewel tones.
Modern layer (latest, at the very end of `app/globals.css`): pill buttons with soft glow and a gold shimmer on primary, two-tone icons (`FILLS` in `app/components/icons.jsx`, tint via `.ic-fill`), app-style gradient icon tiles, soft borderless cards, pill tabs/chips, Sora headings (`--font-head`, replaced DM Serif Display). It overrides the earlier chunky 3D buttons.
(History:) Midnight & Champagne was the first premium theme; then Burgundy · Gold · Pearl with 3D buttons; then this modern layer.
- Tokens at the top of `app/globals.css`; a "premium layer" block at the end of the file overrides older component styles (banners, cards, tiles, empty states, buttons, menu, sign-in). Fonts via `next/font/google` in `app/layout.jsx`: Plus Jakarta Sans (`--font-ui`) and DM Serif Display (`--font-serif`, page titles and big numbers).
- Page-header illustrations: gold line art in `public/art/*.svg`, picked per section by `artFor(path)` in `app/components/shell.jsx` (sets `data-art` on `<main>`). Phones show it as a small corner emblem.
- Chart colours `SERIES` in `app/components/charts.jsx` (steel blue, champagne, garnet); stage colours refined in `lib/industries.js` (`REFINED` maps the old default shades for existing companies); initials-circle tones in `app/components/ui.jsx`.
- Phones/tablets: ≡ button + slide-in menu (`menuOpen` in shell.jsx); the old icon strip is gone.

**Robot greeting clips, done:** Settings → Robot greeting (owners/admins): upload (MP3/M4A/WAV/WebM/OGG, ≤3 MB, ≤60 s, type checked by content) or record in the browser (≤30 s) a clip for morning / afternoon / evening / any time. Stored in `greeting_clips` (schema v19), `lib/greetings.js`, routes `/api/company/greetings` and `/api/company/greetings/[slot]` (any signed-in user of the company; cached by `?v=`). `/api/ai/agenda` returns `greetingClip` for the local hour (its slot, else "any"); `playBriefing` in `app/components/assistant.jsx` plays it via `playClip` (voice.js), then speaks the plan, which then starts "<Name>, here is your plan for today." Tested: 20 API checks + browser playback.

**Deep robot voice style, done:** Ask TAG panel → gear → Voice style: Natural / Deep robot (saved per device in `tag.crm.voice`.style). `app/components/voice.js`: recorded greetings and the ElevenLabs voice play through a Web Audio chain (`playRobot`: playbackRate .84, low-shelf bass, presence peak, 42 Hz ring modulator, 8.5 ms comb, compressor, 130 ms echo); browsers that can't decode fall back to plain playback. The built-in browser voice can't take effects, so it speaks at pitch .35 and rate ×0.9. An original effect, deliberately not an imitation of any film or actor's voice.

**Using the dev server from other devices on the Wi-Fi:** `allowedDevOrigins` in `next.config.mjs` allows 192.168.*.*, 10.*.*.*, 172.*.*.* (Next.js blocks its dev scripts for other hosts otherwise, and pages then don't work). Every `<form>` has `method="post"`, so if scripts ever fail to load, typed values (passwords) are never put in the page address or the server log.

**One phone and one computer per login (stops shared passwords), done:** `lib/devices.js`, schema **v20** (`user_devices` one row per user per kind, `device_events` first/switch/removed, `device_challenges`, `sessions.device_id` → `user_devices` ON DELETE CASCADE; old sessions without a device are deleted, so everyone signs in once more after this update).
- A device = a browser, known by the long-lived httpOnly `tag_device` cookie (hash stored). Phone vs computer from the user agent (`deviceKind`; tablets count as phones).
- Every sign-in ends in `finishSignIn(user, request)` (login, 2FA code, reset, sign-up); `startSession(userId, deviceId)` now needs a device, and `currentUser()` joins `user_devices`, so removing a device signs it out at once. `user.deviceId` = this device.
- The very first phone and first computer are free. Any later one (also after removing a device) needs a 6-digit code emailed to the person (`/api/auth/login/device`, 15 min, 5 tries, 3 sends, bound to the same browser) and replaces the old one, which is signed out. At most **3 changes per kind in 30 days** (`MAX_SWITCHES`, `WINDOW_DAYS`); then sign-in on a new device is refused with the date it frees up. Deliberately no owner override: on a shared login the owner is usually the one sharing.
- Owners are emailed when a teammate changes device; activity log actions `auth.device_change`, `auth.device_blocked`, `auth.device_removed`.
- UI: sign-in form code step (`app/auth-form.jsx`), Settings → "Your phone and computer" (`settings/sessions.jsx`, `DeviceList`), Team → member panel "Phone and computer" (admins can remove; only the owner removes the owner's). APIs `/api/devices`, `/api/devices/[id]`, `/api/team/[id]/devices`.
- Known limits: the user agent can be faked by technical users; private/incognito windows and a second browser count as new devices; on iPhone the home-screen app and Safari are two separate phones.
- Support reset (lost devices, limit reached): see DEPLOY.md "Device limit".
- Tested: 44 API checks on a throwaway database (first devices, code/wrong code/resend/reuse/other browser, old device signed out, limit, admin and self removal, other company 404, owner email, reset), screens on laptop and at 375 px.

**GPS check-in for visits and meetings, done:** `lib/field.js` (server), `lib/field-kinds.js` (shared: `fieldOf`, `parsePin`, `distanceM`, `RADII`), schema **v21** (`companies.field` {on, required, radius}; `projects.lat/lng`; `site_visits.place_lat/lng`, `arrived_at/by`, `arrive_lat/lng/accuracy/distance`, `left_at`, `leave_*`).
- Settings → GPS check-in (admins, `settings/field.jsx`, `/api/company/field`): on/off, required before "done", warning distance 200 m–2 km. `user.field` is on the session.
- The person taking a visit gets "I've arrived" (from 3 h before to 12 h after the booked time) then "Leaving" (opens the outcome form) on every visit row (`CheckInButtons` in `visits/visit-ui.jsx`); `POST /api/visits/[id]/checkin` { step, lat, lng, accuracy }. The browser asks for the position only on that tap; readings worse than ±1.5 km are refused. Only the host may check in; a visit with no host gets the person who checks in.
- Map pin: the visit's own (`place`: pasted Google Maps link with coordinates, or "lat, lng"; short goo.gl links can't be read) or else its project's (Inventory → Edit project → Map location, or "I'm at the site"). Distance from the pin is stored; farther than the company's distance = "far".
- Required: an agent can't mark a visit done without a check-in (409); owners, admins and managers can.
- Managers: "In the field today" card on `/visits` (`visits/field-today.jsx`, `GET /api/visits/field?days=7|30|90`): today's visits with arrive/leave/distance/map link, and each person's check-in rate, far count and average stay.
- Visit rows show "Arrived 11:05 · 60 m from the pin · stayed 40 min · map", or "No GPS check-in" an hour after the time.
- Limits: needs https in production (browsers only give location to secure sites; localhost works); fake-GPS apps can fool it; no background tracking by design (DPDP).
- Tested: 33 API checks on a throwaway database (off/on, admin-only settings, host only, accuracy, early/late, double check-in/out, far flag, required rule, manager view, other company 404, pins and bad links), screens on laptop and at 375 px with a simulated position.

**Customer portal, done:** `lib/portal.js`, schema **v22** (`portals` one per deal with `token`, `active`, `require_code`, `opens`; `portal_views` activity; `portal_codes` + `portal_sessions` for the optional emailed code; `deal_files.in_portal`; `tickets.source` 'team' | 'portal').
- Team: deal page → **Customer page** button (`deals/[id]/portal-card.jsx`, `/api/deals/[id]/portal` GET/POST/PATCH): make the link, copy, send on WhatsApp, open, "Ask for a code from their email" (needs the lead's email), switch off/on, "Make a new link" (old one dies, unlocked browsers too), activity list (team visits aren't counted). After sale → Documents: "On customer page" tick per file (`PATCH /api/deal-files/[id]` { inPortal }).
- Customer (no sign-in) `/portal/<token>`: totals (value, paid, balance or overdue), booking with booking form (`/portal/<token>/booking`), payment schedule, payments with receipts (`/portal/<token>/receipt/<id>`), quotes and invoices (not drafts or cancelled; they open on the existing `/d/<doc token>` page where quotes can be accepted/declined), shared documents (`/portal/<token>/file/<id>`), appointments, help requests, contact with WhatsApp/call (deal owner's phone, else company billing phone).
- Help: `POST /api/portal/<token>/support` makes a ticket (source 'portal') on the deal, assigned to the deal owner, who gets a reminder at once; 5 a day per deal. Only portal-raised tickets are listed to the customer (team tickets may hold internal wording).
- Never shown: internal notes, costs, commission, team tickets, files not ticked, drafts. Every query is limited to the portal's deal and company. Public routes need JSON (no form posts) and are rate-limited.
- Not built: customers uploading files from the portal; SMS codes (email only).
- Tested: 50 checks on a throwaway database (what shows and what's hidden, files, receipts, help requests, code gate with wrong/right/reused code, off, new link, bad link, other company 404, team visits not counted), screens on laptop and at 375 px. Not yet tested with a real-estate booking (the booking card and form page).

**Languages, batch 1 of several (in progress):** 10 languages (en, hi, mr, gu, ta, te, kn, bn, ml, pa) in `lib/i18n/languages.js`. English text is the key: `useT()` from `app/components/ui.jsx` (client) or `serverT(lang)` from `lib/i18n/server.js` (server); missing words stay English. Only the user's dictionary (`lib/i18n/dicts/<code>.json`) is sent to the browser. Choice: `users.language` (schema v23), Settings → Language, cookie `tag_lang` on sign-in pages (picker on the form). Done so far: menu/shell, sign-in, sign-up, forgot, reset, verify, Settings profile/password/sign-out/language, sign-in error messages, business types. Ask TAG (Claude) replies in the language (`replyLanguageRule`); browser voice and listening use the language. Not yet: every other screen, server error messages, rule-based Ask TAG answers and the spoken morning plan (still English), emails. To add words: put English text in `t('…')`, then add translations to each dict (the numbered-list helper used is in `lib/i18n/source/`). Tested: sign-in page in all 10 languages, saving/switching language, app menu in Tamil/Hindi.

**Marketing website, connected:** a separate static Next.js project at `~/Desktop/TAG-CRM-front` (18 industry pages, English + Hindi; its README explains it). Domain: **thetagcrm.com** (Hostinger; tagcrm.com belongs to someone else). Website on www.thetagcrm.com, this CRM on app.thetagcrm.com, hosting planned on AWS Mumbai.
- Website → CRM: `NEXT_PUBLIC_APP_URL` links "Start free trial" to `/signup?industry=<key>&lang=<code>` and "Sign in" to `/login?lang=`. `app/signup/page.jsx` preselects the business type; `pageLang(user, asked)` takes the language; the language picker drops `?lang=`. Doctor and dermatology map to healthcare.
- Demo requests: `NEXT_PUBLIC_LEAD_URL` = a "Website form" lead source (`/api/in/<token>`) in the owner's own CRM account; consent is recorded.
- Prices live in both `lib/plans.js` and the website's `pricing.mjs`: change both. Round-robin sharing is listed under Team (it already works there), no longer Business.
- Policy pages need the owner's business details in the website's `business.mjs`. Tested with both running on a throwaway database: 150 link checks, 10 enquiry checks, a full sign-up, laptop and 375 px.

**Plan payments can't get lost, done:** `applyPayment(orderId, paymentId, via)` in `lib/billing.js` is the only place a plan starts (locked payment row, so once only). Three ways in: the browser (`/api/billing/confirm`), Razorpay's webhook (`/api/hooks/razorpay`, `RAZORPAY_WEBHOOK_SECRET`), and our own check (`catchUpPayments`: scheduler tick, opening Plan & billing, and after the payment window closes), which asks Razorpay about unfinished orders for 7 days, less often each time (schema v25). Amount, currency, order and "captured" must match. Whoever paid gets an email unless their browser finished normally. Setup steps: DEPLOY.md "Razorpay webhook". `RAZORPAY_API_URL` points at a pretend Razorpay for tests. Tested: 24 checks with a pretend Razorpay plus the billing page; not yet with a real Razorpay account.
- No GST for now (owner’s decision, Dec 2026: the company isn’t registered). Checkout charges the plan price and the website says it is the full price. Their accountant is to confirm the ₹20 lakh limit and reverse charge on foreign software.

**Small open items (do them when they fit):**
- Live tests of Facebook, Google, IndiaMART and portals can only happen after hosting, because they need a public URL.

---

## 5. What is left: groups 5–11 (in this order, one at a time)

These are the planned scopes. Confirm details with the owner if anything is unclear, then build, test and summarise.

### Group 5: Messaging and automations
- **WhatsApp:**
  - Keep today's one-tap `wa.me` sharing.
  - Add optional **WhatsApp Business (Cloud) API** for each company: approved templates, send from the lead screen, receive replies into the lead's timeline, and template messages for follow-ups.
  - Settings to connect the phone number ID and token.
  - Be honest that Meta business verification and template approval happen outside the app.
- **Email:** send email from a lead (through Resend or the company's SMTP), reusable templates with placeholders (`{name}`, `{project}`…), and an email history per lead.
- **SMS** (optional): through an Indian provider. India needs DLT registration, so say so clearly.
- **Templates library:** WhatsApp, email and SMS templates in one place, with placeholders filled from lead fields.
- **Automations ("When X happens, do Y"):**
  - Triggers: new lead (by source), stage changed, no answer N times, callback missed, deal won/lost, lead idle for N days.
  - Actions: send a WhatsApp/email template, create a reminder/task, assign to someone, add a tag, move stage, notify the manager.
  - Include simple **drip sequences** (day 0 / day 2 / day 5 messages that stop when the lead replies or changes stage).
  - Needs a scheduler. For now, a route that is called every minute (document a cron for later on AWS), plus processing on request in dev.
- **Tasks:** a to-do list per person, linked to leads/deals (call, meeting, send quote), with due times and the existing alerts.
- **Click-to-call with cloud telephony** (optional, per company): Exotel, Knowlarity, MyOperator or Twilio. Calls go through the provider, the call duration and recording come back to the call log, and the recording plays on the lead screen.
- Add each new event to the outgoing webhooks.

### Group 6: Reports and dashboards
- Reports page:
  - calls per person per day/week, connect rate, talk time
  - leads by source and stage (a funnel)
  - **source performance** (leads → won → ₹ per source)
  - lead age, and untouched leads
  - stage-to-stage conversion
  - deals: pipeline by stage, won/lost by month, win rate per person, average deal size, sales cycle length
- Date range and person filters. Export any report to Excel.
- A manager's live team view: who is calling now, calls today, missed callbacks per person.
- Scheduled daily/weekly email summary to owners.
- Ask TAG answers questions about pipeline and reports.
- Deals export.

### Group 7: Team control
- Finer roles: owner, admin, **manager / team lead** (sees their team only), agent. Plus permission switches: can export, can delete, can see phone numbers (masking), can edit deals of others.
- Teams or branches, with a manager for each.
- An **activity / audit log** of who did what and when (exports, deletes, reassignments, settings changes).
- Bulk reassign when someone leaves. Deactivate a user without deleting their history.
- Login sessions per user, with "sign out everywhere".
- **Response-time (SLA) alerts:** a new lead not called within N minutes alerts the manager.
- Daily call targets for each person.

### Group 8: After the sale
- **Quotations / proposals:** line items from the catalog, GST, discount, PDF with the company logo, share on WhatsApp/email, and a status (sent, accepted).
- **Invoices:** GST-compliant, with numbering per company, PDF, and payment status.
- **Payments and instalments:** collection schedule per deal (very common in real estate), reminders for upcoming and overdue dues, receipts.
- **Customer records after the sale:** onboarding checklist, documents (KYC/agreement uploads), and simple support tickets or service requests.
- Renewals (insurance/SaaS): a renewal date on won deals, with reminders before it.

### Group 9: Mobile
- **Installable app (PWA):** manifest, icons, offline shell, add to home screen, and push notifications for callbacks and new leads.
- A phone-first calling flow: after a call, prompt for the outcome as soon as the person returns to the app.
- Optional later: an Android wrapper that reads call duration from the phone's call log, which needs permissions and a Play Store listing. Say this needs native work.
- Check every page works at 360–430px width.

### Group 10: Real estate extras (shown only when the industry is real estate)
- **Inventory:** projects → towers/blocks → floors → units (type, carpet area, price, facing), with status available / on hold / booked / sold, a colour grid view, and holding a unit for a lead with an expiry.
- **Site visits:** schedule them with project, time and pickup; confirmation and reminder messages; a visit outcome; and a visits calendar.
- **Channel partners / brokers:** a partner list, leads tagged to the partner who brought them, commission per booking, and a partner-wise report.
- **Booking form:** buyer details, unit, price breakdown, a payment plan linked to the group 8 instalments, and a booking PDF.
- Project-wise reports: leads, visits, bookings and ₹ per project.

### Group 11: Compliance and security
- India's **DPDP Act 2023**: record consent and its source for each lead; on request, export or delete a person's data; a privacy notice on public forms.
- **DND / NDNC:** a flag on each lead, with warnings before calling or messaging DND numbers. Upload a scrub list.
- **Two-factor sign-in** (authenticator app TOTP), and password rules for teams.
- Data retention settings (auto-delete or archive old lost leads after N months).
- Full audit export. Backups and restore checks (link to DEPLOY.md). Rate limits on all public endpoints.

### After group 11: hosting (only when the owner says so)
- The owner wants **AWS** (starting on the free tier) plus their own domain. DEPLOY.md currently describes Railway/Render; rewrite it for AWS.
- Suggested setup:
  - AWS Lightsail or EC2 running the Dockerfile, or App Runner
  - RDS Postgres (free tier)
  - S3 for files later
  - Route 53 or the registrar's DNS for the domain
  - HTTPS via a load balancer + ACM, or Caddy/Nginx with Let's Encrypt
  - a cron (EventBridge) for automations and backups
- Then set `APP_URL`, Resend and Razorpay live keys, and test the Facebook/Google/portal webhooks live. Finally remove `public/samples`.

---

## 6. Map of the code

```
app/
  layout.jsx, globals.css, login/ signup/ forgot/ reset/ verify/ pricing/   public pages
  p/[token]/        public property/brochure page
  f/[token]/        public website enquiry form (group 4)
  (app)/            signed-in pages (layout checks the session)
    page.jsx + calling.jsx    call queue + lead screen (LeadPanel)
    dialing.jsx, lead-fields.jsx, lead-tags.jsx, share.jsx, deal-editor.jsx
    leads/ import/ brochures/ deals/ accounts/ sources/ team/ billing/ settings/
  api/              JSON API (see README for each area)
    in/[token]      public lead intake (no session, CORS open)
  components/       shell (nav), ui (helpers), icons, assistant + robot (Ask TAG), lead-parser, voice, plan-cards
lib/
  schema.sql  db.js  auth.js  api.js  plans.js  billing.js  email.js  tokens.js  site.js  client-ip.js
  industries.js (stages/fields/terms)  leads.js  properties.js  serve-file.js  ai.js  agent.js
  deals.js (shared)  sales.js (server)  capture.js  assign.js  webhooks.js  sources.js  source-view.js  form-source.js
public/brand (logos)  public/vendor (PDF.js + Tesseract OCR, served locally)  public/samples (demo files: remove before launch)
sample-data/ (files to try the importer)  scripts/backup.sh  Dockerfile  DEPLOY.md  README.md  AGENTS.md
```

---

## 7. A ready-made prompt for each group

Paste the matching line to the new Claude when you want that group:

- **Group 5:** "Start group 5 from HANDOFF.md: messaging and automations. Build it fully, following the rules in section 3, test it on API, laptop and phone, then summarise in plain English."
- **Group 6:** "Start group 6 from HANDOFF.md: reports and dashboards, including Ask TAG pipeline answers and the deals export."
- **Group 7:** "Start group 7 from HANDOFF.md: team control."
- **Group 8:** "Start group 8 from HANDOFF.md: after the sale."
- **Group 9:** "Start group 9 from HANDOFF.md: mobile app (PWA)."
- **Group 10:** "Start group 10 from HANDOFF.md: real estate extras."
- **Group 11:** "Start group 11 from HANDOFF.md: compliance and security."
- **Hosting:** "Now let's put it on AWS with my domain. Follow section 5 'After group 11' in HANDOFF.md and guide me step by step."
- **Fixing something:** "On the <page> page, <what's wrong>. Find the cause, fix it, test it on laptop and phone, and tell me what changed."
