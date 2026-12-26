# TAG CRM: handoff for the next Claude session

> **How to use this file on a new computer.** Follow "Set up on another computer" just below, open the CRM folder in Claude Code, and send this as your first message:
>
> *"Read HANDOFF.md, README.md and AGENTS.md in this folder fully before doing anything. Then run the project, confirm it works, and tell me what is pending."*
>
> Chats stay on the computer where they were made. This file is what carries the work over.

---

## 0. Where we are now (26 December 2026)

**All 11 groups are built and pushed.** There are two projects, both on GitHub, branch `main`. **Both repos are PUBLIC.**

| Project | GitHub | Address |
|---|---|---|
| CRM (this one) | `rohitthakur200141-gif/tag-crm` | app.thetagcrm.com |
| Marketing website | `rohitthakur200141-gif/tag-crm-website` | thetagcrm.com |

### Set up on another computer
1. Install Node.js 22+ and Git.
2. Download both, side by side:
   ```bash
   git clone https://github.com/rohitthakur200141-gif/tag-crm.git
   git clone https://github.com/rohitthakur200141-gif/tag-crm-website.git TAG-CRM-front
   ```
3. Run `npm install` in each folder.
4. The owner copies the CRM's `.env.local` from the old computer by hand (USB or AirDrop). It is not on GitHub and must never be. Without it the CRM still runs, but Google sign-in and emailed codes don't.
5. For Ask TAG's own voice run `npm run get-voice` in the CRM (see DEPLOY.md, "Ask TAG's voice").
6. Start the CRM with `npm run dev` (port 3000). Start the website with `NEXT_PUBLIC_APP_URL=http://localhost:3000 npm run dev -- -p 3001`.

**Not on GitHub, so not on the new computer:** `.env.local`, `.data` (the local database with the owner's real data), `models` (voice files) and `.claude/launch.json` (dev-server shortcuts; make a new one with the right folder paths).

**Using two computers:** work on one at a time. `git pull` before starting, push when finished.

### Latest work
- **Admin panel (`/admin`)** for the owner of TAG CRM, across every company, and **new plan names** (section 4, last entry).
- **CRM:** Google sign-in, Ask TAG's own voice (Kokoro, Indian woman), Start/Stop voice, and the daily plan spoken by itself once a day.
- **Website:** 30 industry pages in English and Hindi, "Why a CRM" sections and guide page, real CRM screens with example customers, an early-customer offer, search-engine work, the TaskAura Global footer, and shorter pages (`public/compact.css`, loaded last).
- **Phone layout the owner chose:** business name on top, then the ball, then the heading, text and buttons.

### Pending (owner or technician, not code)
- Website: pull, keep `.env.production.local`, `npm ci`, `npm run build`, `npm run check`, upload everything in `out/`. Then submit the sitemap in Google Search Console.
- CRM: update the live server, point `app.thetagcrm.com` to it, and set up Resend so sign-in codes arrive (DEPLOY.md).
- Google sign-in: publish the app in Google Cloud and create a new client secret before going live.
- Accountant to confirm that GST is not needed yet.
- Check on a real phone: Listen button, free-setup form, sign-in, page scrolling. So far these were only tested in a browser at phone size.
- Real customer reviews and logos: the website sections are ready but hidden until there are real ones (`content/proof.mjs`).

### Decisions already made (don't ask again)
- Domain is **thetagcrm.com**. The owner sometimes says "tagcrm.com"; that belongs to someone else.
- Free trial is **5 days**. A paid plan lasts **28 days** (yearly: 1 year). With `AUTOPAY=1` the trial needs Cashfree auto-pay first (`lib/autopay.js`; DEPLOY.md, "Auto-pay for the free trial"). No GST for now. Automation is a paid add-on at a one-time price.
- The look is **glass on soft white, raised in 3D**, on every page of the CRM and the website (the owner's choice, Dec 2026). The accent colour stays the brand **blue**, not the orange of the owner's video. **Keep to this one accent:** a colour for every kind of button was tried on 26 December 2026, and the owner took it back the same day: too colourful.
- Plan names are **Solitaire** (one person), **Imperial** (teams) and **Premium** (built on request). The owner asked for luxury names instead of "Calling" and "Team" (26 Dec 2026). The ids in the code and the database stay `calling`, `team` and `business`. Names live in `PLAN_NAMES` (`lib/plans.js`) and `planNames` (website, `pricing.mjs`): change both.
- The admin panel shows customers' own leads only as **numbers**, never names or phone numbers: that data belongs to the customers (DPDP).
- A new company must give a **mobile number** at sign-up, **without an OTP** (the owner's choice, 26 Dec 2026).
- **No invented reviews, client numbers or company logos.** The owner agreed to the honest early-customer offer instead.
- **Every finished change goes to GitHub first** (test it, check for secrets, commit and push). **Then always ask the owner before putting it on the live server.** Never update the server without a yes for that change.
- Never test on the owner's data in `.data`. Use a throwaway `PGLITE_DIR` with `RESEND_API_KEY=` empty.
- Before every push, check the changes for keys and passwords.

---

## 1. What this product is

**TAG CRM** ("TAG" = Taskaura Global; the assistant is the 3D robot **Ask TAG**) is a SaaS calling CRM for sales teams in India. It started for real estate and is now made for **any business that works leads**: SaaS, education, insurance, loans, agencies, real estate and others.

The owner (not a developer) builds it feature by feature with Claude. Work is done in **numbered groups** from an agreed 48-item list. **All 11 groups are done.**

### How the owner likes to work (follow this)
- Plain, simple English. No jargon in messages to them. Short summaries of what changed and what they can now do.
- **Test everything yourself** (API with curl, screens in a browser on laptop **and** phone width) before saying it's done. Never ask the owner to test for you.
- If something must happen outside the app (an account at Meta, a DLT registration, etc.), say so clearly and honestly. Never pretend an integration works live when it can only be tested after hosting.
- Don't change the design language: clear glass on soft white, raised in 3D, the same on the marketing website (see **Design: Glass** in section 4), and the existing CSS classes. The robot stays as it is.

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
- **Schema:** `lib/schema.sql` runs **on every start** and must stay idempotent. Never edit old blocks. **Append** a new block (`-- vNN: …`, the next number) using `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE … ADD COLUMN IF NOT EXISTS`. For the last block, look at the end of the file (v30 or later). v19: greeting_clips. v18 (leads consent/DND/anonymised_at, dnd_numbers, users totp_* and recovery_codes, companies.security/privacy, auth_tokens kind login2fa). v17: projects, towers, units, partners, site_visits, bookings, companies.realty. v16: push. v15: after-sale tables. v14: roles/teams/permissions/audit; v13: stage_changes, summary. The leads trigger `leads_stage_stamp` is redefined in v11, v12 and v13; the last one wins, so change it only by adding a new block. Every table has `company_id`, and every query must filter by the signed-in user's company.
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
- **Leads in automatically** (`lib/capture.js`, `lib/assign.js`, `lib/webhooks.js`, `lib/sources.js`): `captureLeads(source, items)` saves leads from any source, and `pickAssignee(ctx, lead)` applies auto-assign rules. Call `fireWebhooks(companyId, event, data)` after something happens (it runs after the response through `after()` and never throws). **When you add new events, add them to `WEBHOOK_EVENTS`.**
- **Plans** (`lib/plans.js`): Trial (5 days, Imperial features; schema v26 sets the default), Solitaire (id `calling`, 1 user), Imperial (id `team`, per user). Names customers see: `PLAN_NAMES`, and `planNames` in the website's `pricing.mjs`. Gate team features with `user.access.features.team`.
- **Icons:** `<Icon name="…" />` from `app/components/icons.jsx`. Add new ones there as small inline SVG paths.
- **Navigation:** `app/components/shell.jsx` has these sections:
  - Calling: Call queue, Follow-ups, All leads, Tasks, Import, Brochures
  - Connect apps (admins): Lead sources, Facebook & Instagram (`/sources?app=facebook`), WhatsApp, email & SMS (`/channels`)
  - Messaging: Templates, Automations (admins)
  - Sales: Deals, Accounts, Reports
  - Manage: Team, Plan & billing, Settings

  Sign out is a labelled button below the plan box in the sidebar, plus a Sign out card at the bottom of Settings for phones.
- **Phone layout:** at ≤980px the sidebar becomes a horizontal top bar showing icons only. Every page must have **no sideways overflow at 375px width**. Check `document.documentElement.scrollWidth === innerWidth`.
- **Wording:** Indian context. ₹, lakh/crore, IST, WhatsApp-first, +91 numbers.

### Safety and privacy rules
- Never test on the owner's real data (`./.data`). Use a throwaway database: `PGLITE_DIR=/tmp/tag-test npx next start -p 3123` after `npx next build`.
- Never put API keys in code or on GitHub. Keys go only in `.env.local` (git-ignored).
- Keep every query scoped to `company_id`. Check that another company gets 404, and an agent gets 403 where admins only are allowed.
- Remove `public/samples` before launch.

### How to test (this is how every group was verified)
1. Run `npx next build` (must pass with no errors).
2. Start a test server:
   ```bash
   EMAIL_LOG=1 PAYMENTS_TEST_MODE=1 ALLOW_PRIVATE_WEBHOOKS=1 PGLITE_DIR=/tmp/tag-test npx next start -p 3123
   ```
3. Create two companies (for example a real-estate one with an owner and an agent, and a SaaS one), sign in with curl cookie jars, and test each API, including the "should fail" cases.
4. Check the screens in a browser at desktop width and at 375×812. Look for overflow, squeezed inputs and misaligned buttons.
5. Stop the test server. Leave the owner's `npm run dev` running.

---

## 4. What is already built

**Core:**
- Company sign-up and sign-in, with scrypt passwords, database sessions and an httpOnly cookie. Sign-up asks for company, business type, name, mobile number, email and password; with Google, all but the last two. The number is compulsory and not checked with a code (`lib/phone.js`, saved in `users.phone`: customers see it on what that person shares, and it is used for payments).
- Roles: owner, admin, agent. Team page and seat-based plans.
- **Cashfree** checkout for plans (`lib/cashfree.js`, `/api/hooks/cashfree`, 25 Dec 2026), or Razorpay when there are no Cashfree keys; with a test mode. Setup: DEPLOY.md "Payments with Cashfree".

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
- **Channels** per company (`lib/channels.js`, Connect apps → WhatsApp, email & SMS, admins): WhatsApp Cloud API, email via the company's Resend key, SMS via MSG91 (DLT), cloud telephony (Exotel, Twilio). Secrets are stored in `channels.secrets` and never sent to the browser.
- **Templates** (`/templates`, `lib/templates.js`, `lib/placeholders.js`): `{first_name}`, `{agent}`, any lead field like `{project}`. WhatsApp templates carry the Meta-approved name; `params` map placeholders to `{{1}}`…; SMS carry the MSG91/DLT id.
- **Sending** (`lib/messaging.js` → `sendToLead`): every message is stored in `messages` and shown on the lead screen. WhatsApp without the API = one-tap wa.me, recorded as `manual`. Free-text WhatsApp only inside the 24-hour window. Without a provider in development, email/SMS are written to the log (`logged`).
- **Replies:** `/api/hooks/whatsapp/[token]` (Meta webhook, signature checked with the app secret): stores replies, unknown numbers become leads, delivery/read statuses update, drips stop.
- **Automations** (`lib/automations.js`, `/automations`): triggers lead_created (not file imports), stage_changed, no_answer N, callback_missed, idle N days, replied, deal_won/lost. Actions: send template, task, assign, tag, move stage, alert admins, start drip. `fireAutomations` runs after the response; `automation_hits` makes time-based rules run once per occasion; chains stop 3 deep. Every run is logged in `automation_runs`. **Paid add-on (v27):** nothing runs, and the page shows prices (`SERVICES` in `lib/plans.js`, `expert-services.jsx`), until `companies.automations_on` is true; `route({ requires: 'automation' })` guards the APIs. Switched on by hand after payment (DEPLOY.md). Templates stay free, with ready-made ones in `lib/starter-templates.js`.
- **Drips** (`sequences`, `enrollments`): claimed with SKIP LOCKED so two runs never double-send; stop on reply / stage change.
- **Scheduler** (`lib/scheduler.js`): a production server runs it every minute by itself (`instrumentation.js` → `startClock`), also when nobody has the CRM open. With `CRON_SECRET` a cron on `/api/cron/tick` does it instead. In development it runs at most once a minute from `/api/ai/alerts`, which open pages call. Every job runs on its own, so one failing job never stops the others. **Set `SCHEDULER=off` for any copy of real data**, or the copy sends messages to real people.
- **Tasks** (`/tasks`, `lib/tasks.js`, lead screen): due tasks pop up in Ask TAG alerts with a Done button.
- **Cloud calling** (`lib/telephony.js`): "Call via Exotel/Twilio" rings the salesperson's phone (Profile mobile) then the lead; `/api/hooks/telephony/[token]` saves duration and recording (Twilio signature checked); recordings play through `/api/calls/[id]/recording`.
- Not built (say so if asked): Knowlarity and MyOperator; receiving email replies (needs inbound email); live tests of WhatsApp, MSG91, Exotel and Twilio need real accounts and a hosted address.

**Group 6 (reports and dashboards), done:**
- `/reports` has tabs (`reports-page.jsx`): Sales & profit (month, `lib/reports.js`), Calls, Leads & sources, Pipeline (date range + person, `lib/analytics.js`, `/api/reports/calls|leads|pipeline`), Team now (`/api/reports/live`, admins on Imperial, refreshes every 30 s). Each tab downloads to Excel. `rangeAndScope` in `lib/reports.js` enforces: admins see anyone, others only themselves (403 for someone else).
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
- A backup of the original source is on the Desktop: `TAG-CRM-source-2026-12-12.zip`. The project has been in git since 16 December 2026.

**Group 9 (phone app), done:**
- Installable PWA: `app/manifest.js`, icons `public/app-icon-*.png` (logo on navy; `app/apple-icon.png` is still the original white one), `public/sw.js` (offline screen `public/offline.html`, push display, tap opens the lead; it never caches pages or API answers). `next.config.mjs` sends `/sw.js` with no-cache.
- Push: `web-push` package, `lib/push.js` (keys from VAPID_* env or generated once into `app_settings`), routes `/api/push/key|subscribe|test`. New leads push at once (capture + WhatsApp inbound); due reminders, tasks and callbacks push from the scheduler tick (`processPush`, each once). Needs https in production; iPhones only after Add to Home Screen.
- Client: `app/components/pwa.jsx` (`startPwa`, `useInstall`, `usePush`), Settings → Phone app & notifications, a one-time install tip on the call queue on phones.
- Brochures page: **Add brochure** (new property per PDF, or attach to one in the library), **Add property**, and **Get link** (page with everything, or only the PDF at `/p/<token>/f/<file>`; the link isn't tied to a lead).
- **Several properties in one link** (24 Dec 2026): tick up to 20 on the Brochures page or from a lead, star the recommended ones, send one link `/picks/<code>`. One `property_shares` row per property, joined by `bundle`, so opens are counted for each.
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

**Design: Glass on soft white, in 3D (current, the same on the marketing website), done:** the shapes come from a video the owner sent; the owner then asked for glass everywhere, premium and glossy. Cards, buttons, tiles and icons are clear glass over a soft sky: bright upper edge, a reflection, light coming out at the bottom. The main button of each part is blue glass. Pressed-in parts (fields, tracks, the chosen item) are hollows. No dark mode. All of it is in `app/soft.css`, loaded after `globals.css`: use its tokens in new parts (`--pane`, `--window`, `--pill`, `--tile`, `--orb`, `--blue-glass` for faces, `--up*` for raised, `--in*` for pressed in) and `--spark` / `--spark-ink` for the accent colour.
- **All features of a plan open in a small window** (`FeaturesWindow` in `app/components/plan-cards.jsx`), never in a drop-down: the owner found the long card too big. It must fit without scrolling and close with the cross, Esc and a tap outside. The words are `more` in `lib/plans.js`; the website has the same lists in `content/features.mjs`, in English and Hindi, so change both.
- **Real blur (`--frost`) only where something sharp is behind:** top bar, windows, small menus, the sign-in card. The rest is painted glass, so pages stay quick (60 frames a second on a laptop, also with a processor four times slower at phone size). Solid panels for people who ask their device for less transparency, and for browsers without blur.
- **Light under the mouse, tilt of the tiles, ring where a button is pressed:** `app/components/glass-light.jsx` sets the numbers, `soft.css` draws them (`--shine`). Off when the device asks for less motion.
- Charts have the same gloss (`Gloss` in `app/components/charts.jsx`). Their colours did not change.
- Checked in Chrome and in Safari's engine, laptop and phone size. Not yet on a real iPhone or Android phone.
- **Sign-in:** one field at a time, a ring with an arc around a fingerprint (a picture only, nothing is scanned). When the password is right the ring closes, a tick draws itself and the CRM opens. Sign in and Sign up share one card (`app/auth-switch.jsx`, `app/auth-pages.jsx`, `app/auth-form.jsx`).
- **The whole sign-in card must fit on the screen without scrolling** (the owner asked for this). The logo is in the middle above it (also the owner's wish), the language in the corner of the screen. Its sizes follow the screen's height: write them as `calc(17 * var(--fit))`, never as plain px. An error shows in the place of the subtitle, so the card keeps its height. After a change, check every step WITH the Google button (it shows only when both Google keys are set) at 1440×750, 1366×625, 390×664 and 360×560, also in Tamil and Malayalam: their words are the longest.
- **Sign-out:** the same, backwards. Every sign-out button uses `useSignOut()` from `app/components/sign-out.jsx`. It says goodbye only after the server has really signed them out.
- Both go straight through, without the show, when the device asks for less motion. A wrong address shows `app/not-found.jsx`.
- The phone pictures on the website (`public/screens`) show this look: take new ones when the CRM's look changes.

**(History) Design: Porcelain & Sapphire, done; its layout still applies under the glass:** white/pale-blue surfaces, ink `#101d38`, brand `#2056c4`, system fonts (no Google fonts). The old token names stay, so `--gold-grad` is now the sapphire gradient and `--on-gold` is white. The theme layer is at the end of `app/globals.css`. Stage colours (`lib/industries.js`) and the robot were left alone.
- **Blue ball** (`app/components/blue-ball.jsx`, canvas, no library): behind the page header on every signed-in page, on sign-in and on `/pricing`. It turns into a growth chart for a few seconds on Analytics and Reports. Capped at 30 fps, stops when hidden, off-screen or with reduced motion. Switch: Settings → Alerts and motion on this device (saved per browser as `tag.ball.still`).
- Emails, customer portal, property page and offline page used the same colours (all but the emails now have the glass look).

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

**Marketing website, connected:** a separate static Next.js project at `~/Desktop/TAG-CRM-front` (30 industry pages, English + Hindi; its README explains it). Domain: **thetagcrm.com** (Hostinger; tagcrm.com belongs to someone else). Website on www.thetagcrm.com, this CRM on app.thetagcrm.com, hosting planned on AWS Mumbai.
- Website → CRM: `NEXT_PUBLIC_APP_URL` links "Start free trial" to `/signup?industry=<key>&lang=<code>` and "Sign in" to `/login?lang=`. `app/signup/page.jsx` preselects the business type; `pageLang(user, asked)` takes the language; the language picker drops `?lang=`. Doctor and dermatology map to healthcare.
- Demo requests: `NEXT_PUBLIC_LEAD_URL` = a "Website form" lead source (`/api/in/<token>`) in the owner's own CRM account; consent is recorded.
- Prices live in both `lib/plans.js` and the website's `pricing.mjs`: change both. Round-robin sharing is listed under Imperial (it already works there), no longer Business (now called Premium, built on request).
- Policy pages need the owner's business details in the website's `business.mjs`. Tested with both running on a throwaway database: 150 link checks, 10 enquiry checks, a full sign-up, laptop and 375 px.

**Plan payments can't get lost, done:** `applyPayment(orderId, paymentId, via)` in `lib/billing.js` is the only place a plan starts (locked payment row, so once only). Three ways in: the browser (`/api/billing/confirm`), Razorpay's webhook (`/api/hooks/razorpay`, `RAZORPAY_WEBHOOK_SECRET`), and our own check (`catchUpPayments`: scheduler tick, opening Plan & billing, and after the payment window closes), which asks Razorpay about unfinished orders for 7 days, less often each time (schema v25). Amount, currency, order and "captured" must match. Whoever paid gets an email unless their browser finished normally. Setup steps: DEPLOY.md "Razorpay webhook". `RAZORPAY_API_URL` points at a pretend Razorpay for tests. Tested: 24 checks with a pretend Razorpay plus the billing page; not yet with a real Razorpay account.
- No GST for now (owner’s decision, Dec 2026: the company isn’t registered). Checkout charges the plan price and the website says it is the full price. Their accountant is to confirm the ₹20 lakh limit and reverse charge on foreign software.

**Admin panel, done:** `/admin`, schema v33 and v34. For the owner of TAG CRM, across all companies; English only. What each page does: README, "Admin panel".
- **Who gets in:** the main admin with two things only (owner's decision, 26 Dec 2026: no email confirmation, no CRM login first): the panel's own password, then an OTP by email. `lib/admin-door.js`, page `app/admin/door.jsx`, address `/api/admin/door`, schema **v34** (`admin_sessions`; the password's hash is in `app_settings`). `ADMIN_EMAILS` only says where the OTPs go; each address gets its own OTP, so the log knows who it was. The password is chosen on the page the first time, or after "Forgot password?", and is saved only once the OTP was right; that closes the panel everywhere else. Open for 12 hours per browser. Limits: 5 wrong OTPs, 3 emails each time, 20 tries in 15 minutes per address, 12 OTPs an hour, 10 new passwords a day.
- **Helpers** (`users.platform_admin`, let in by a main admin) come in with their own login: confirmed email and two-step sign-in (`lib/platform.js`).
- `currentAdmin()` says who is using the panel. Every `/api/admin/*` address asks it by itself (`auth: 'platform'` in `lib/api.js`), because layouts don't run again when moving between pages. With `npm run dev` and no email set up, the page shows the OTP itself.
- **Code:** screens in `app/admin/` (`parts.jsx` = shared pieces, `admin.css`), addresses in `app/api/admin/`, numbers in `lib/admin-stats.js`, lists and actions in `lib/admin.js`, names in `lib/admin-kinds.js`.
- **Who was active:** `lib/activity.js` writes one row per person per day in `user_days` (about how many minutes, and which hours), at most once in 5 minutes, and not for background requests (`background` in `lib/api.js`). Days before v33 are filled in from sign-ins and calls. Everything is counted in India time.
- **Blocking a company** (`companies.blocked_at`): everyone is signed out, sign-in says the account is closed, public forms and customer pages close, nothing is sent for them, and auto-pay is cancelled. Leads that still arrive are kept. Deleting needs a block first and the exact name; what they paid is kept in `payments_kept`, so totals stay right.
- **Payments by hand** go through `applyPayment` like all others, once only, even when the form is sent twice.
- **Enquiries** (`enquiries`): `/api/expert` now also saves every request from the website and the CRM, so none is lost when email doesn't work.
- **Message to all customers** (`lib/notice.js`): a line at the top of every CRM, off by default, closed once per device.
- **Log:** everything done in the panel is in `admin_log`; what touches a company is also in that company's own activity log as "TAG CRM support".
- Tested on made-up data: 293 checks of rules and buttons, 509 numbers counted again from the raw rows, 110 checks by pressing the real buttons and at six screen sizes, and in Safari's engine.

**Small open items (do them when they fit):**
- Live tests of Facebook, Google, IndiaMART and portals can only happen after hosting, because they need a public URL.

---

## 5. What is left

Groups 5–11 are built (see section 4). What remains is the pending list in section 0. The old group-by-group plan is in this file's git history.

---

## 6. Map of the code

```
app/
  layout.jsx, globals.css, soft.css (the look: glass), login/ signup/ forgot/ reset/ verify/ pricing/   public pages
  p/[token]/        public property/brochure page
  picks/[bundle]/   public page for several properties sent together
  f/[token]/        public website enquiry form (group 4)
  (app)/            signed-in pages (layout checks the session)
    page.jsx + calling.jsx    call queue + lead screen (LeadPanel)
    dialing.jsx, lead-fields.jsx, lead-tags.jsx, share.jsx, deal-editor.jsx
    leads/ import/ brochures/ deals/ accounts/ sources/ team/ billing/ settings/
  admin/            the admin panel for the owner of TAG CRM (every company)
  api/              JSON API (see README for each area)
    in/[token]      public lead intake (no session, CORS open)
  components/       shell (nav), ui (helpers), icons, assistant + robot (Ask TAG), lead-parser, voice, plan-cards
lib/
  schema.sql  db.js  auth.js  api.js  plans.js  billing.js  email.js  tokens.js  site.js  client-ip.js
  industries.js (stages/fields/terms)  leads.js  properties.js  serve-file.js  ai.js  agent.js
  deals.js (shared)  sales.js (server)  capture.js  assign.js  webhooks.js  sources.js  source-view.js  form-source.js
  platform.js, admin-door.js (who may open /admin)  activity.js (who is active)  admin.js  admin-stats.js  admin-kinds.js  enquiries.js  notice.js
public/brand (logos)  public/vendor (PDF.js + Tesseract OCR, served locally)  public/samples (demo files: remove before launch)
sample-data/ (files to try the importer)  scripts/backup.sh  Dockerfile  DEPLOY.md  README.md  AGENTS.md
```

---

## 7. Ready-made prompts

- **Starting on a new computer:** the message at the top of this file.
- **Fixing something:** "On the <page> page, <what's wrong>. Find the cause, fix it, test it on laptop and phone, and tell me what changed."
- **Saving work:** "Commit and push."
