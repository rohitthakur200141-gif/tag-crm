# TAG CRM landing pages: prompts for ChatGPT

How to use this file:
0. Paste **Part 0 (SEO, GEO and AEO rules)** into ChatGPT first and ask it to keep these rules for every page that follows.
1. Paste **Part 1 (master prompt)**. It builds the main page and the shared design.
2. Then paste **Part 2 (industry page prompt)** once for each industry in **Part 3**, changing only the industry brief at the bottom.
3. Finally paste **Part 4 (basic pages)**. Razorpay will not switch on live payments without these pages.

Before anything else: the current site asks visitors to "Log in with ChatGPT". Customers can't see it. Make the site public in ChatGPT's site settings, or host it elsewhere.

---

## Part 0: SEO, GEO and AEO rules (paste first; every page must follow them)

```
You are an SEO strategist and content writer for TAG CRM, a calling CRM for Indian sales teams (Taskaura Global).
Every page you write must be planned SEO-first: choose the search intent and keywords BEFORE writing any copy, then write the copy around them.
Keep these rules for every page I ask for in this chat.

1. KEYWORD PLAN FIRST (show it before the page)
- For each page give: primary keyword, 5 to 10 secondary keywords, 5 question keywords ("how", "which", "best", "price"), 3 Hindi or Hinglish queries, and the search intent (commercial, informational, comparison).
- Use Indian wording: "CRM software India", "telecalling CRM", "calling CRM for sales team", "lead management software", "real estate CRM India", "CRM with WhatsApp integration", "IndiaMART lead CRM", "CRM in Hindi", "best CRM for small business in India", "CRM price per user".
- Never invent search volumes or rankings. If volume matters, write "check in Google Keyword Planner / Search Console" next to it.
- One primary keyword per page; no two pages may target the same primary keyword (avoid cannibalisation).

2. ON-PAGE SEO
- Title tag ≤ 60 characters with the primary keyword first and "TAG CRM" at the end. Meta description 140 to 155 characters with a negative hook and a call to action.
- One H1 containing the primary keyword. H2s that match question keywords. Primary keyword in the first 100 words.
- Short URL slugs in lowercase with hyphens (/industries/real-estate-crm, /pricing, /features/whatsapp-crm).
- Image file names and alt text describe the image with a keyword where natural (e.g. "real-estate-crm-site-visit-calendar.webp"). Images in WebP, width and height set, lazy-loaded below the fold.
- Internal links: every page links to Pricing, Features, the 3 most related industry pages and back to Home, with descriptive anchor text (not "click here").
- External links only to authoritative sources (e.g. TRAI DND, DPDP Act text) with rel="noopener".
- Canonical tag on every page. Breadcrumbs on all inner pages.

3. TECHNICAL SEO
- Core Web Vitals: LCP under 2.5 s on 4G, CLS under 0.1, INP under 200 ms. No layout shift from fonts or images. Inline critical CSS; defer scripts.
- Mobile-first, readable at 360 px, tap targets 44 px+.
- sitemap.xml (all pages and languages), robots.txt (allow all, link the sitemap), 404 page with links, HTTPS only, no broken links.
- Clean HTML: semantic tags (header, nav, main, article, section, footer), one H1, headings in order.
- Open Graph and Twitter card tags with a 1200x630 image per page.

4. STRUCTURED DATA (JSON-LD on every page where it fits)
- Organization (name Taskaura Global, brand TAG CRM, logo, contact point, sameAs social profiles [PLACEHOLDERS]).
- SoftwareApplication (applicationCategory BusinessApplication, operatingSystem Web/Android/iOS, offers with the real ₹ prices). No aggregateRating until there are real reviews.
- FAQPage on every page with an FAQ. BreadcrumbList on inner pages. HowTo for "how to set up" sections. WebPage/Article for blog posts with author and dates.
- Validate with Google's Rich Results Test before publishing.

5. GEO: GENERATIVE ENGINE OPTIMISATION (to be quoted by ChatGPT, Gemini, Perplexity, Google AI Overviews)
- Write clear, factual, quotable sentences that stand on their own: "TAG CRM is a calling CRM for Indian sales teams. It costs ₹999 a month for one user." Put the key fact in the first sentence of each section.
- Use consistent names everywhere: "TAG CRM", "Taskaura Global", "Ask TAG". Same prices, same features on every page.
- Include a short "What is TAG CRM?" definition block, a features list, a pricing table and a comparison table on the main page: AI tools quote tables and lists.
- Add /llms.txt at the site root: a plain-text summary of TAG CRM (what it is, who it is for, features, prices, coming-soon items, links to key pages).
- Cite sources for any law or regulation statement (DPDP Act 2023, TRAI DND/DLT).
- Show expertise (E-E-A-T): an About page with the real founder and company details, author names on articles, last-updated dates, contact details, privacy and security pages.

6. AEO: ANSWER ENGINE OPTIMISATION (featured snippets, People Also Ask, voice search)
- For each question keyword, an H2 or H3 phrased as the question, then a direct answer of 40 to 60 words in the first paragraph, then detail.
- Use numbered steps for "how to" questions and short tables for "which/best/price" questions.
- Write for spoken questions too: "Which CRM is best for real estate in India?", "How do I stop missing follow-up calls?"

7. MULTILINGUAL AND LOCAL
- English (en-IN) first, with Hindi (hi-IN) versions of Home, Pricing and the top 5 industry pages; later Marathi, Gujarati, Tamil, Telugu, Kannada, Bengali, Malayalam, Punjabi.
- Use hreflang tags (en-IN, hi-IN, ...) and a separate URL per language (/hi/, /ta/ ...). Translate properly, don't machine-paste; keep keywords natural in each language.
- City pages only if there is real local content (e.g. /real-estate-crm-pune with Pune portals and examples). No thin copy-paste city pages.

8. CONTENT PLAN (blog / resources, after the main pages)
- Build topic clusters around each industry page: 5 articles per industry answering real questions (e.g. "How to follow up real estate leads after a site visit", "IndiaMART lead management: call within 5 minutes", "DND rules for telecallers in India"). Each article links to its industry page.
- Comparison and alternative pages written honestly (e.g. "Excel vs CRM for telecalling"). Don't name or attack competitors unless facts are accurate and sourced.
- Lead magnets: free call-script templates, follow-up checklist, EMI calculator page (already a product feature).

9. TONE
- Negative hook (loss-aversion) in headings and intros, but the facts must stay calm and accurate. No fake statistics, reviews, customer counts or awards.

10. AFTER LAUNCH (list these for me as tasks)
- Google Search Console and Bing Webmaster Tools: verify, submit sitemap.
- Google Business Profile for Taskaura Global.
- Listings on SaaS directories (G2, Capterra, GetApp, SoftwareSuggest, Techjockey) with the same name, description and prices.
- Real customer reviews and case studies as soon as there are customers; then add review schema.
```

---

## Part 1: master prompt (main landing page)

```
You are a senior conversion copywriter and front-end designer. Build the main marketing website for TAG CRM.

ABOUT THE PRODUCT (use only these facts; never invent features, numbers, customers, awards or reviews)
- TAG CRM by Taskaura Global: a calling CRM for Indian sales teams that sell on the phone.
- Callers get a call queue ranked by AI ("who to call first"), tap to call from their own phone and SIM (or from a laptop via Phone Link / scan to dial), and a quick "How did it go?" after every call with outcome, notes and next callback.
- Import leads from anything: Excel, CSV, PDF (even scanned), photos of lists, phone contacts (.vcf), Word files, or paste thousands at once. Duplicate numbers are caught.
- Leads arrive by themselves from: website enquiry form, Facebook/Instagram lead ads, Google Ads lead forms, IndiaMART, JustDial, property portals, Google Sheets/Forms, Zapier/Make/Pabbly and an API. New leads are shared out automatically (round robin or rules).
- Ask TAG: a 3D robot assistant. It speaks a morning plan, reminds you of callbacks by voice, answers "who should I call?", "which follow-ups did I miss?", "what's my pipeline this month?", writes a brief before each call and a WhatsApp follow-up after it.
- Follow-ups never slip: callbacks, reminders, tasks and phone notifications. Response-time alert if a new lead isn't called in time.
- WhatsApp (one tap, or WhatsApp Business API with approved templates), email and SMS (DLT) templates, automations ("when X happens, do Y") and drip messages that stop when the lead replies.
- Deals pipeline, monthly targets, forecasts, reports (calls, connect rate, sources, conversions, profit and loss), Excel downloads, daily/weekly email summary.
- Team control: owner, admin, manager, agent roles; managers see their team; hide customer numbers from callers; activity log; daily call targets; live "who is calling now".
- One login works on one phone and one computer only, so a paid seat can't be shared by a whole team.
- GPS check-in for site visits and meetings: the salesperson taps "I've arrived"; the manager sees time, place and how long they stayed. Location is taken only on that tap, never tracked in the background.
- After the sale: GST quotations and invoices, payment schedules with reminders and receipts, onboarding checklist, documents, support tickets, renewals.
- Customer portal: one private link per customer with their payment schedule, receipts, quotes, invoices, documents, appointments and a "need help" button.
- Real estate extras: inventory grid (projects, towers, units), unit holds, site visits calendar, channel partners and commission, booking form, EMI calculator.
- Security and law: two-step sign-in, DPDP Act consent records, DND list and warnings, data export and erase, data retention.
- Works in the browser on laptop and phone; installs like an app on phones with notifications.
- Indian languages: Hindi, Marathi, Gujarati, Tamil, Telugu, Kannada, Bengali, Malayalam, Punjabi and English (rolling out; say "now in Indian languages", not "fully translated").
- Coming soon (label clearly as "Coming soon", never as available): dialer inside the CRM, call recording with AI call summaries in Hindi and English, company number shown to leads, live portal integrations for 99acres/MagicBricks/Housing.
- Pricing (₹, per month; the full price, no GST is added):
  - Solitaire (1 user): ₹999/month, or ₹799/month billed yearly.
  - Imperial (2 to 200 users): ₹1,199 per user/month, or ₹999 per user/month billed yearly. 10% off the whole bill for 6 or more users.
  - Business: Coming soon. Button: "Talk to us".
  - 5-day free trial with every Imperial feature. No card needed.

TONE: "NEGATIVE HOOK" (loss-aversion) COPY
- Open every section with the pain the reader is losing money to, then the fix. Example pattern: "Your leads aren't cold. Your follow-up is." / "Every missed callback is a deal you paid for and gave away."
- Speak to an Indian business owner or sales manager. Simple English, short sentences, ₹, lakh/crore, WhatsApp, IST.
- Be sharp but never insulting, never fear-mongering about law or safety, never attack a named competitor.
- No fake numbers. If a statistic would help, write it as a question the reader can check ("How many of last month's leads got a second call?") or as a clearly labelled example ("Example: 300 leads x 5% lost = 15 deals").
- No fake testimonials, logos, ratings or "trusted by 10,000 teams". Leave a clearly marked empty "Customer stories" block for real ones later.

PAGE STRUCTURE (one long page)
1. Top bar: logo, links (Features, Industries, Pricing, FAQ), language switch, "Sign in", primary button "Start free trial".
2. Hero: negative hook headline + one-line promise + two buttons ("Start 5-day free trial", "See how it works") + a product mock (call queue card with "Call first" lead, Ask TAG robot bubble). Under it: "No card needed · Set up in 10 minutes · Works on your phone".
3. "Where your money leaks" section: 4 to 6 pain cards (leads not called in 5 minutes, callbacks forgotten, leads stuck in Excel/WhatsApp, no idea who called whom, staff sharing one login, field visits you can't verify). Each card: the pain, what it costs, the TAG fix.
4. How it works in 3 steps: Import or connect leads → call in the right order → follow up automatically.
5. Feature blocks (alternating image/text), each with a negative hook title: Call queue and tap-to-call; Ask TAG robot; Leads arrive by themselves; WhatsApp and automations; Team control and one-login-one-phone; GPS check-in; After the sale and customer portal; Reports.
6. "Built for your business" grid: 16 industry tiles linking to /industries/<slug> (list below).
7. Comparison table: "Excel + WhatsApp + diary" vs "Generic foreign CRM" vs "TAG CRM" (rows: phone calling, Indian lead sources, WhatsApp, GST invoices, Hindi and Indian languages, price in ₹, setup time). Don't name competitors.
8. Pricing: the 3 plans above with a monthly/yearly switch and a seat slider for Imperial that shows the total in ₹ (apply 10% off at 6+ seats).
9. Security and privacy strip: two-step sign-in, DPDP consent, DND, data stays yours (export any time), one phone + one computer per login.
10. FAQ (8 to 10): Do I need a new phone number? Does it work on Android and iPhone? Is my data safe and can I export it? What happens after the trial? Can my team share one login? (No, and why.) Does it record calls? (Coming soon.) Do you support Hindi? Do you charge GST? How do leads from Facebook/IndiaMART come in?
11. Final call to action with the strongest negative hook ("Tomorrow's leads will go cold the same way. Unless you start today.").
12. Footer: company name Taskaura Global, address placeholder, support email and WhatsApp placeholders, links to Privacy Policy, Terms, Refund & Cancellation, Contact, Industries, Pricing.

DESIGN
- Brand colours: burgundy #5e0b22 / #7a1630, gold #c9a04e, pearl white #f6f5f8, charcoal text. No blue, no beige.
- Headings in Sora, body in Plus Jakarta Sans. Rounded cards, soft shadows, pill buttons with a light gold shimmer on the main button.
- Mobile-first: perfect at 360 px wide, no sideways scroll, thumb-sized buttons, sticky "Start free trial" bar on phones.
- Fast: no heavy video in the hero, lazy-load images, compress everything.
- Accessible: real text (not text in images), alt text, good contrast, visible focus.

TECHNICAL
- Every "Start free trial" and "Sign in" button links to placeholders: APP_URL/signup and APP_URL/login (I will replace APP_URL with my CRM address).
- SEO: unique title and meta description per page, Open Graph image, schema.org SoftwareApplication with the prices above, clean URLs (/pricing, /industries/real-estate ...), sitemap.xml, robots.txt.
- Add Google Analytics / Meta Pixel placeholders, commented out, with a cookie notice that defaults to "essential only".
- Include a contact form (name, phone, business type, message) with a DPDP consent tick-box: "I agree to be contacted about TAG CRM" plus a link to the privacy policy.

OUTPUT
Give me the complete page code, then list every placeholder I must fill (address, phone, email, APP_URL, analytics IDs, screenshots).
```

---

## Part 2: industry page prompt (repeat for each industry)

```
Using the same design, tone and product facts as the main TAG CRM page, build an industry landing page at /industries/<SLUG>.

RULES
- Speak only to this industry, in its own words (use its word for leads, meetings and products from the brief).
- Negative hook throughout: start with what this business is losing today, then show the TAG fix.
- Only use features from the product facts; no invented numbers, customers or reviews.
- Keep pricing identical to the main page.

STRUCTURE
1. Hero: industry-specific negative hook headline, one-line promise, "Start 5-day free trial" button, a product mock using this industry's example lead and stages.
2. "What's costing you deals" – 4 pains from the brief, each with its fix.
3. "A day with TAG CRM" – morning plan by Ask TAG, the call queue, the meeting, the follow-up, the payment.
4. The 6 features that matter most for this industry (from the brief), each with a negative hook title.
5. Their lead sources (from the brief) shown as logos/text tiles.
6. Their sales stages as a simple pipeline graphic.
7. FAQ: 5 questions this industry asks.
8. Pricing summary + final call to action.
9. Links to 3 related industries and back to the main page.

SEO
- Follow every rule from Part 0. Start with the keyword plan for this page, using the keyword ideas in the brief.
- Primary keyword in the title, H1, URL and first 100 words. FAQ answers 40 to 60 words with FAQPage schema.

INDUSTRY BRIEF
<paste one brief from Part 3 here>
```

---

## Part 3: industry briefs (16)

Each brief gives the slug, words, pains, key features, lead sources and stages. The stages and words match what the CRM shows for that business type.

Keyword ideas per industry (starting points; ChatGPT must check and expand them, never invent volumes):
| Industry | Primary keyword | Other ideas |
|---|---|---|
| Real estate | real estate CRM India | property CRM, CRM for builders, CRM for channel partners, site visit management software, real estate lead management |
| SaaS | CRM for SaaS sales team | demo booking CRM, B2B lead management India, inside sales CRM |
| Education | CRM for coaching institutes | admission CRM, education lead management, counselling CRM, CRM for colleges |
| Insurance | CRM for insurance agents | insurance renewal reminder software, POSP CRM, insurance lead management |
| Loans & finance | CRM for DSA | loan lead management software, CRM for loan agents, DSA lead tracking |
| Agency | CRM for agencies India | proposal tracking software, client follow-up CRM |
| Healthcare | clinic CRM India | patient enquiry management, appointment reminder software, hospital lead CRM |
| Social media agency | CRM for digital marketing agency | lead management for marketing agency |
| Tech services | CRM for IT company | IT services lead management, software company CRM |
| Fitness | gym CRM software | gym lead management, membership renewal reminder, fitness studio CRM |
| Travel | travel agency CRM | tour package lead management, CRM for travel agents India |
| Automobile | CRM for car dealers | automobile dealership CRM, test drive management software |
| Interiors | CRM for interior designers | interior design lead management, quotation software for interiors |
| Recruitment | recruitment CRM India | staffing agency CRM, candidate calling software |
| Solar | solar CRM software | solar lead management, CRM for solar installers India |
| Other | telecalling CRM | calling CRM, CRM for small business India, lead management software India |


**1. Real estate** – slug `real-estate`
- Words: leads = buyers; meeting = site visit; products = projects and units.
- Hook: "Your buyer visited three projects this weekend. You called on Monday."
- Pains: portal leads called hours late; site visits booked but buyers don't turn up; channel partners' leads and commissions in notebooks; no idea which flat is on hold for whom.
- Features: lead capture from portals, Facebook and your website; site visits with WhatsApp confirmation and reminders; GPS check-in at the site; inventory grid with holds; booking form and payment schedule; channel partner commissions; customer portal for buyers; EMI calculator.
- Lead sources: 99acres, MagicBricks, Housing (via portal emails/forwarding today; live integration coming soon), Facebook/Instagram ads, Google Ads, website, walk-ins.
- Stages: New → Interested → Site visit booked → Negotiation → Booked / Lost.

**2. Software / SaaS** – slug `saas`
- Words: meeting = demo; products = products & plans.
- Hook: "You paid for the click. Your sales team never booked the demo."
- Pains: trial users never called; demos forgotten; renewals noticed after they lapse; quotes and invoices in Word.
- Features: Google Ads/website lead capture, round-robin, demo calendar, response-time alerts, GST quotes/invoices, renewal reminders, reports by source.
- Stages: New → Interested → Demo booked → Trial → Negotiation → Won / Lost.

**3. Education** – slug `education`
- Words: leads = students/parents; meeting = counselling session; products = courses.
- Hook: "Admissions close in 30 days. Half your enquiries haven't heard back."
- Pains: hundreds of enquiries in season, callers can't keep up; parents call back and nobody remembers; fee instalments chased by hand.
- Features: bulk import, call queue, counselling calendar, WhatsApp templates, fee instalments with reminders and receipts, Hindi and regional languages for counsellors.

**4. Insurance** – slug `insurance`
- Words: products = plans; meeting = meeting.
- Hook: "The policy didn't lapse. Your reminder did."
- Pains: renewals missed; leads compared quotes and bought elsewhere; DND numbers called by mistake.
- Features: renewal reminders (30/7/1 days), DND list and warnings, consent records (DPDP), quotes, follow-up automations.

**5. Loans & finance (DSAs)** – slug `loans-finance`
- Words: products = loan products.
- Hook: "Your applicant got a call from another DSA first."
- Pains: documents chased over WhatsApp; no status per file; leads shared among agents with no record.
- Features: document checklist, deal stages per file, number masking, activity log, EMI calculator, response-time alerts.

**6. Agency & services** – slug `agency`
- Words: meeting = discovery call; products = services.
- Hook: "Your proposal is still 'under review'. For three weeks."
- Features: proposal/quote tracking with accept/decline link, follow-up drips, invoices and payments, customer portal.

**7. Clinic & healthcare** – slug `healthcare`
- Words: leads = patients; meeting = appointment; products = treatments & packages.
- Hook: "The patient enquired about treatment. Then booked with the clinic that called back."
- Features: appointments with WhatsApp reminders, treatment packages, payment plans, consent records. Note: GST 0% default for healthcare invoices.
- Careful: no medical claims, no patient data examples with real names.

**8. Social media agency** – slug `social-media-agency`
- Words: meeting = discovery call; products = packages.
- Hook: "You generate leads for clients. Your own leads go cold."
- Features: lead forms, package catalog, proposals, monthly retainer invoices, renewals.

**9. Tech & IT services** – slug `tech-services`
- Words: meeting = requirement call; products = services & portfolio.
- Hook: "The requirement call happened. The follow-up didn't."
- Features: requirement-call calendar, quotes, milestone payment schedules, support tickets, customer portal.

**10. Gym & fitness** – slug `fitness`
- Words: meeting = trial session; products = memberships.
- Hook: "They took a free trial. Nobody asked them to join."
- Features: trial session booking with reminders, membership renewals, WhatsApp follow-ups, walk-in lead capture via phone.

**11. Travel & tours** – slug `travel`
- Words: meeting = consultation; products = tour packages.
- Hook: "They asked for a Goa package on Friday. They booked it on Saturday. Not with you."
- Features: package catalog shared on WhatsApp with open tracking, quotes, instalments, reminders before travel dates.

**12. Automobile dealer** – slug `automobile`
- Words: meeting = test drive; products = models & offers.
- Hook: "The test drive went well. The callback never came."
- Features: test-drive calendar with GPS check-in, model catalog, finance EMI calculator, booking and payment tracking.

**13. Interior design** – slug `interiors`
- Words: meeting = site measurement; products = designs & packages.
- Hook: "You measured the site. They hired the designer who sent the quote first."
- Features: site measurement booking with GPS check-in, GST quotes, milestone payments, design documents in the customer portal.

**14. Recruitment & staffing** – slug `recruitment`
- Words: meeting = interview.
- Hook: "The candidate accepted another offer while you were 'about to call'."
- Features: call queue, interview calendar, bulk import of CVs lists, templates, team targets.

**15. Solar & energy** – slug `solar`
- Words: meeting = site survey; products = solar packages.
- Hook: "The rooftop enquiry came in. The survey was never booked."
- Features: site survey booking with GPS check-in, package catalog, subsidy-friendly payment schedules, installation checklist, support tickets.

**16. Other sales teams** – slug `other`
- Hook: "If your team sells on the phone, your leads are leaking somewhere."
- General version of the main page.

---

## Part 4: basic pages every site needs (paste into ChatGPT)

```
In the same design, create these pages for TAG CRM by Taskaura Global. Use clear, simple English and leave [PLACEHOLDERS] for anything I must fill in.

1. /privacy – Privacy Policy for an Indian SaaS under the DPDP Act 2023: what data we collect (account, customer leads uploaded by our users, usage, payments via Razorpay), why, where it is stored, how long, who it is shared with (hosting, email, payment provider), users' rights (access, correction, erase, withdraw consent), a named Grievance Officer with email and address [PLACEHOLDER], cookies, children's data, changes.
2. /terms – Terms of Service: accounts, one login per person (one phone + one computer), acceptable use (no spam, follow TRAI/DND and DLT rules, get consent before contacting), customer data belongs to the customer, plans and billing, free trial, suspension, liability limits, governing law India, courts at [CITY].
3. /refund – Refund & Cancellation: monthly/yearly plans, cancel any time, what happens to data after cancelling, refund rules [OWNER TO DECIDE], how to request.
4. /contact – Contact: business name, address, phone/WhatsApp, support email, support hours (IST), contact form with consent tick-box.
5. /about – About Taskaura Global: why we built TAG CRM (negative hook: Indian sales teams lose deals to slow follow-up), team placeholder.
6. /security – how we protect data: two-step sign-in, encrypted passwords, backups, access logs, one phone + one computer per login, data export.
Add a note at the top of the legal pages: "Have these reviewed by a lawyer before launch."
```

---

## What the landing page usually misses (checklist)

Add:
- Public access (the page is currently behind a ChatGPT login).
- SEO basics on every page: keyword plan, title and meta description, one H1, schema (Organization, SoftwareApplication, FAQPage, BreadcrumbList), sitemap, robots.txt, llms.txt, hreflang, fast loading.
- Clear price in ₹ with GST note, trial length, "no card needed".
- Real product screenshots (call queue, Ask TAG, reports, phone view). Take them from the CRM after it's online.
- Industry pages and a "Built for your business" grid.
- Privacy Policy, Terms, Refund & Cancellation, Contact pages with a real address and email (needed for Razorpay and DPDP).
- WhatsApp chat button and phone number.
- FAQ, security section, comparison table.
- Sign in / Start free trial buttons pointing to the CRM address.
- Meta title/description, Open Graph image, sitemap, analytics with a cookie notice.

Remove or avoid:
- Any feature not built yet unless marked "Coming soon" (call recording, in-CRM dialer, live portal integrations).
- Made-up customer numbers, logos, star ratings or testimonials.
- "Call recording without announcement" wording (legal risk in India).
- Long paragraphs, stock photos of handshakes, autoplay videos.
- Promises like "100% conversion" or "never lose a lead".
