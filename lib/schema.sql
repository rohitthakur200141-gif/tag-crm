-- TAG CRM schema. Every business table carries company_id so each customer's data stays separate.

CREATE TABLE IF NOT EXISTS companies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name           text NOT NULL,
  email          text NOT NULL UNIQUE,
  password_hash  text NOT NULL,
  role           text NOT NULL DEFAULT 'agent' CHECK (role IN ('owner', 'admin', 'agent')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_company_idx ON users (company_id);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS leads (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  assigned_to   uuid REFERENCES users(id) ON DELETE SET NULL,
  name          text NOT NULL,
  phone         text NOT NULL,
  phone_key     text NOT NULL,
  status        text NOT NULL DEFAULT 'New',
  next_call_at  timestamptz,
  source        text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, phone_key)
);
CREATE INDEX IF NOT EXISTS leads_queue_idx ON leads (company_id, assigned_to, created_at);
CREATE INDEX IF NOT EXISTS leads_due_idx ON leads (company_id, next_call_at);

CREATE TABLE IF NOT EXISTS call_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id       uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  status        text NOT NULL,
  notes         text NOT NULL DEFAULT '',
  next_call_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS call_logs_lead_idx ON call_logs (lead_id, created_at DESC);

-- v2: plans and billing ------------------------------------------------------
ALTER TABLE companies ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'trial';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS seats integer NOT NULL DEFAULT 5;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days');

CREATE TABLE IF NOT EXISTS payments (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id              uuid REFERENCES users(id) ON DELETE SET NULL,
  provider             text NOT NULL,
  provider_order_id    text NOT NULL UNIQUE,
  provider_payment_id  text,
  plan                 text NOT NULL,
  seats                integer NOT NULL,
  period               text NOT NULL CHECK (period IN ('month', 'year')),
  amount_paise         integer NOT NULL,
  status               text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  paid_at              timestamptz
);
CREATE INDEX IF NOT EXISTS payments_company_idx ON payments (company_id, created_at DESC);

-- v2: richer leads from spreadsheets ------------------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS call_logs_company_day_idx ON call_logs (company_id, created_at);

-- v3: keep leads in the order they were imported ------------------------------
ALTER TABLE leads ADD COLUMN IF NOT EXISTS seq bigserial;

-- v4: reminders set by people or by Ask TAG ---------------------------------
CREATE TABLE IF NOT EXISTS reminders (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id     uuid REFERENCES leads(id) ON DELETE CASCADE,
  text        text NOT NULL,
  due_at      timestamptz NOT NULL,
  done_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reminders_open_idx ON reminders (user_id, due_at) WHERE done_at IS NULL;

-- v5: how long a call lasted (measured from tapping Call to coming back to the CRM)
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS duration_sec integer;

-- v6: property library (brochures, photos, features, location) and WhatsApp shares -------
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;

CREATE TABLE IF NOT EXISTS properties (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  name          text NOT NULL,
  kind          text NOT NULL DEFAULT '',
  price         text NOT NULL DEFAULT '',
  location      text NOT NULL DEFAULT '',
  map_url       text NOT NULL DEFAULT '',
  features      jsonb NOT NULL DEFAULT '[]',
  description   text NOT NULL DEFAULT '',
  keep_until    timestamptz,
  cover_file_id uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS properties_company_idx ON properties (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS property_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('brochure', 'image')),
  name        text NOT NULL,
  mime        text NOT NULL,
  size        integer NOT NULL,
  data        bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_files_idx ON property_files (property_id, created_at);

CREATE TABLE IF NOT EXISTS property_shares (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token          text NOT NULL UNIQUE,
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  property_id    uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  lead_id        uuid REFERENCES leads(id) ON DELETE SET NULL,
  user_id        uuid REFERENCES users(id) ON DELETE SET NULL,
  phone          text,
  sent_at        timestamptz,
  opens          integer NOT NULL DEFAULT 0,
  last_opened_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_shares_lead_idx ON property_shares (lead_id, created_at DESC);

-- v7: account basics (email verification, password reset, company settings, tags) ----
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('reset', 'verify')),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_tokens_user_idx ON auth_tokens (user_id, kind);
ALTER TABLE companies ADD COLUMN IF NOT EXISTS time_zone text NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo bytea;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_mime text;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_updated_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS tags jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Numbers of leads merged into this one, so re-importing them doesn't bring the duplicate back.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS alt_keys text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS leads_alt_keys_idx ON leads USING gin (alt_keys);

-- v8: industries: each company's stages, custom fields and wording -------------
-- NULL stages/fields = the template's (or, for companies made before templates, the original stages).
ALTER TABLE companies ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS stages jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS fields jsonb;

-- v9: deals, pipeline, targets, accounts (the companies you sell to) ----------
-- NULL deal_stages / lost_reasons = the industry template's.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS deal_stages jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS lost_reasons jsonb;

CREATE TABLE IF NOT EXISTS accounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name        text NOT NULL,
  website     text,
  phone       text,
  city        text,
  notes       text NOT NULL DEFAULT '',
  owner_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_name_idx ON accounts (company_id, lower(name));
ALTER TABLE leads ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS job_title text;
CREATE INDEX IF NOT EXISTS leads_account_idx ON leads (account_id);

CREATE TABLE IF NOT EXISTS deals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id         uuid REFERENCES leads(id) ON DELETE SET NULL,
  account_id      uuid REFERENCES accounts(id) ON DELETE SET NULL,
  owner_id        uuid REFERENCES users(id) ON DELETE SET NULL,
  title           text NOT NULL,
  value           numeric(14, 2) NOT NULL DEFAULT 0,
  stage           text NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost')),
  lost_reason     text,
  lost_note       text,
  expected_close  date,
  closed_at       timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deals_company_idx ON deals (company_id, status, closed_at);
CREATE INDEX IF NOT EXISTS deals_lead_idx ON deals (lead_id);
CREATE INDEX IF NOT EXISTS deals_account_idx ON deals (account_id);

-- Monthly sales target per person; month is the first day of the month.
CREATE TABLE IF NOT EXISTS targets (
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month       date NOT NULL,
  amount      numeric(14, 2) NOT NULL,
  PRIMARY KEY (user_id, month)
);

-- v10: getting leads in automatically ------------------------------------------
-- A lead source: a website form, an ad platform, a portal, Zapier, Google Sheets or the API.
-- Leads arrive at /api/in/<token>; the token is the secret, so it is long and random.
CREATE TABLE IF NOT EXISTS lead_sources (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind         text NOT NULL,
  name         text NOT NULL,
  token        text NOT NULL UNIQUE,
  source       text,
  tags         jsonb NOT NULL DEFAULT '[]'::jsonb,
  assign_to    uuid REFERENCES users(id) ON DELETE SET NULL,
  settings     jsonb NOT NULL DEFAULT '{}'::jsonb,
  secrets      jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled      boolean NOT NULL DEFAULT true,
  received     integer NOT NULL DEFAULT 0,
  last_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_sources_company_idx ON lead_sources (company_id);

-- What arrived at each source recently, so a broken connection is easy to spot.
CREATE TABLE IF NOT EXISTS captures (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  source_id   uuid NOT NULL REFERENCES lead_sources(id) ON DELETE CASCADE,
  outcome     text NOT NULL,
  lead_id     uuid REFERENCES leads(id) ON DELETE SET NULL,
  name        text,
  detail      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS captures_source_idx ON captures (source_id, created_at DESC);

-- Auto-assign: 'owner' (everything to the account owner), 'round_robin' (share among a pool),
-- plus optional rules tried first: [{ field, value, userId }].
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assign_mode text NOT NULL DEFAULT 'owner';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assign_pool jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assign_rules jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assign_cursor integer NOT NULL DEFAULT 0;

-- Outgoing webhooks: TAG CRM tells another system when something happens.
CREATE TABLE IF NOT EXISTS webhooks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  url         text NOT NULL,
  events      jsonb NOT NULL DEFAULT '[]'::jsonb,
  secret      text NOT NULL,
  enabled     boolean NOT NULL DEFAULT true,
  last_status integer,
  last_error  text,
  last_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhooks_company_idx ON webhooks (company_id);

-- v11: reports, profit and loss -------------------------------------------------
-- What a won deal cost the company (purchase cost, partner commission…), so profit = value − cost.
ALTER TABLE deals ADD COLUMN IF NOT EXISTS cost numeric(14, 2) NOT NULL DEFAULT 0;

-- Money spent: for one person (their salary, travel, ads they ran) or the whole company (user_id NULL).
CREATE TABLE IF NOT EXISTS expenses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  category    text NOT NULL,
  amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
  spent_on    date NOT NULL,
  note        text NOT NULL DEFAULT '',
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_company_idx ON expenses (company_id, spent_on);

-- When a lead last moved to another stage, so "converted this month" can be counted.
-- Kept by a trigger, so every place that changes a lead's stage records it.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS stage_changed_at timestamptz;
UPDATE leads SET stage_changed_at = updated_at WHERE stage_changed_at IS NULL;
CREATE OR REPLACE FUNCTION leads_stage_stamp() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.stage_changed_at := now();
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS leads_stage_stamp ON leads;
CREATE TRIGGER leads_stage_stamp BEFORE INSERT OR UPDATE OF status ON leads FOR EACH ROW EXECUTE FUNCTION leads_stage_stamp();
CREATE INDEX IF NOT EXISTS leads_stage_changed_idx ON leads (company_id, stage_changed_at);

-- v12: messaging, templates, automations, drip sequences, tasks, cloud telephony ---------
-- A company's connection to each outside service. Secrets never go to the browser.
-- inbound_token is the secret part of the address the service calls back (replies, call results).
CREATE TABLE IF NOT EXISTS channels (
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind           text NOT NULL CHECK (kind IN ('whatsapp', 'email', 'sms', 'telephony')),
  settings       jsonb NOT NULL DEFAULT '{}'::jsonb,
  secrets        jsonb NOT NULL DEFAULT '{}'::jsonb,
  inbound_token  text UNIQUE,
  enabled        boolean NOT NULL DEFAULT true,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, kind)
);

-- Reusable messages with {placeholders}. For WhatsApp, wa_name is the Meta-approved template
-- and params lists which placeholders fill its {{1}}, {{2}}…; for SMS, dlt_id is the DLT/flow id.
CREATE TABLE IF NOT EXISTS templates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  channel     text NOT NULL CHECK (channel IN ('whatsapp', 'email', 'sms')),
  name        text NOT NULL,
  subject     text NOT NULL DEFAULT '',
  body        text NOT NULL,
  wa_name     text,
  wa_language text NOT NULL DEFAULT 'en',
  params      jsonb NOT NULL DEFAULT '[]'::jsonb,
  dlt_id      text,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS templates_company_idx ON templates (company_id, channel);

-- Every message to or from a lead, on any channel.
CREATE TABLE IF NOT EXISTS messages (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id       uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  channel       text NOT NULL,
  direction     text NOT NULL CHECK (direction IN ('out', 'in')),
  template_id   uuid REFERENCES templates(id) ON DELETE SET NULL,
  subject       text,
  body          text NOT NULL DEFAULT '',
  to_address    text,
  status        text NOT NULL,
  error         text,
  provider_id   text,
  automation_id uuid,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_lead_idx ON messages (lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_provider_idx ON messages (provider_id) WHERE provider_id IS NOT NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_reply_at timestamptz;

-- A to-do for one person, optionally about a lead or a deal.
CREATE TABLE IF NOT EXISTS tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  lead_id     uuid REFERENCES leads(id) ON DELETE CASCADE,
  deal_id     uuid REFERENCES deals(id) ON DELETE SET NULL,
  kind        text NOT NULL DEFAULT 'call',
  title       text NOT NULL,
  due_at      timestamptz NOT NULL,
  done_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_open_idx ON tasks (user_id, due_at) WHERE done_at IS NULL;
CREATE INDEX IF NOT EXISTS tasks_lead_idx ON tasks (lead_id);

-- "When X happens, do Y". trigger: { type, … }; actions: [{ type, … }].
CREATE TABLE IF NOT EXISTS automations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name        text NOT NULL,
  enabled     boolean NOT NULL DEFAULT true,
  trigger     jsonb NOT NULL,
  actions     jsonb NOT NULL DEFAULT '[]'::jsonb,
  runs        integer NOT NULL DEFAULT 0,
  last_run_at timestamptz,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS automations_company_idx ON automations (company_id) WHERE enabled;
-- One row per (rule, lead, occasion), so a rule never runs twice for the same thing.
CREATE TABLE IF NOT EXISTS automation_hits (
  automation_id uuid NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  lead_id       uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  key           text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (automation_id, lead_id, key)
);
-- What each rule did recently, so a broken one is easy to spot.
CREATE TABLE IF NOT EXISTS automation_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  automation_id uuid REFERENCES automations(id) ON DELETE CASCADE,
  sequence_id   uuid,
  lead_id       uuid REFERENCES leads(id) ON DELETE SET NULL,
  ok            boolean NOT NULL,
  detail        text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS automation_runs_idx ON automation_runs (company_id, created_at DESC);

-- Drip sequences: messages on day 0 / 2 / 5…, stopped when the lead replies or changes stage.
CREATE TABLE IF NOT EXISTS sequences (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name          text NOT NULL,
  enabled       boolean NOT NULL DEFAULT true,
  steps         jsonb NOT NULL DEFAULT '[]'::jsonb,
  stop_on_reply boolean NOT NULL DEFAULT true,
  stop_on_stage boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS enrollments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sequence_id  uuid NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  lead_id      uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  step         integer NOT NULL DEFAULT 0,
  next_at      timestamptz,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'done', 'stopped')),
  stop_reason  text,
  started_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sequence_id, lead_id)
);
CREATE INDEX IF NOT EXISTS enrollments_due_idx ON enrollments (next_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS enrollments_lead_idx ON enrollments (lead_id) WHERE status = 'active';

-- Calls placed through a cloud telephony provider (Exotel, Twilio), with duration and recording.
CREATE TABLE IF NOT EXISTS phone_calls (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id          uuid REFERENCES leads(id) ON DELETE CASCADE,
  user_id          uuid REFERENCES users(id) ON DELETE SET NULL,
  provider         text NOT NULL,
  provider_call_id text UNIQUE,
  status           text NOT NULL DEFAULT 'started',
  duration_sec     integer,
  recording_url    text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  ended_at         timestamptz
);
CREATE INDEX IF NOT EXISTS phone_calls_lead_idx ON phone_calls (lead_id, created_at DESC);

-- A lead's stage change also stops its drip sequences that ask for that (replaces the v11 function).
CREATE OR REPLACE FUNCTION leads_stage_stamp() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.stage_changed_at := now();
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE enrollments e SET status = 'stopped', stop_reason = 'Stage changed to ' || NEW.status, next_at = NULL
      FROM sequences s
     WHERE s.id = e.sequence_id AND s.stop_on_stage AND e.lead_id = NEW.id AND e.status = 'active';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- v13: reports and dashboards ----------------------------------------------------
-- Every stage change, for stage-to-stage conversion reports. Kept by the leads trigger, so every path records it.
CREATE TABLE IF NOT EXISTS stage_changes (
  id          bigserial PRIMARY KEY,
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id     uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  from_stage  text,
  to_stage    text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stage_changes_company_idx ON stage_changes (company_id, created_at);
CREATE INDEX IF NOT EXISTS stage_changes_lead_idx ON stage_changes (lead_id);
CREATE INDEX IF NOT EXISTS call_logs_user_day_idx ON call_logs (user_id, created_at);
CREATE INDEX IF NOT EXISTS leads_company_created_idx ON leads (company_id, created_at);

-- The daily or weekly email summary to owners and admins.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS summary_mode text NOT NULL DEFAULT 'off';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS summary_hour integer NOT NULL DEFAULT 9;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS summary_sent_on date;

-- The stage trigger, now also recording history (replaces the v12 function).
CREATE OR REPLACE FUNCTION leads_stage_stamp() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.stage_changed_at := now();
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    UPDATE enrollments e SET status = 'stopped', stop_reason = 'Stage changed to ' || NEW.status, next_at = NULL
      FROM sequences s
     WHERE s.id = e.sequence_id AND s.stop_on_stage AND e.lead_id = NEW.id AND e.status = 'active';
    INSERT INTO stage_changes (company_id, lead_id, from_stage, to_stage) VALUES (NEW.company_id, NEW.id, OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- v14: team control: managers and teams, permissions, deactivation, sessions, audit log, response-time alerts, call targets
-- Roles: owner, admin, manager (sees the teams they lead), agent.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('owner', 'admin', 'manager', 'agent'));
-- Switches that override the role's defaults: { export, delete, seePhones, editOthersDeals }.
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_call_target integer;

CREATE TABLE IF NOT EXISTS teams (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name        text NOT NULL,
  manager_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS teams_name_idx ON teams (company_id, lower(name));
ALTER TABLE users ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams(id) ON DELETE SET NULL;

-- Where and when each login is, so people can see their sessions and sign out everywhere.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip text;

-- Who did what: exports, deletes, reassignments, settings and team changes, sign-ins, phone numbers revealed.
CREATE TABLE IF NOT EXISTS audit_log (
  id          bigserial PRIMARY KEY,
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name   text,
  action      text NOT NULL,
  detail      text NOT NULL DEFAULT '',
  target_id   text,
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_company_idx ON audit_log (company_id, created_at DESC);

-- Response-time alerts: a new lead nobody has called within N minutes alerts its manager and the admins.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS sla_minutes integer;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sla_alerted_at timestamptz;

-- v15: after the sale: quotations, GST invoices, payments and instalments, checklist, documents, tickets, renewals
-- The company's billing details: { legalName, gstin, pan, address, state (GST state code), phone, email,
--   bankName, accountName, accountNumber, ifsc, branch, upi, terms, quotePrefix, invoicePrefix, receiptPrefix }
ALTER TABLE companies ADD COLUMN IF NOT EXISTS billing jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Running numbers per company, kind (quote / invoice / receipt) and financial year ("2026-27").
CREATE TABLE IF NOT EXISTS doc_counters (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  fy         text NOT NULL,
  next       integer NOT NULL DEFAULT 1,
  PRIMARY KEY (company_id, kind, fy)
);

-- Quotations and invoices share one table: kind = 'quote' | 'invoice'.
-- items: [{ name, hsn, qty, unit, rate, discount (%), gst (%) }]; totals are worked out when saved.
-- Quotes: draft → sent → accepted / rejected. Invoices: draft → issued (numbered) → cancelled; paid comes from payments.
CREATE TABLE IF NOT EXISTS documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('quote', 'invoice')),
  deal_id      uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  quote_id     uuid REFERENCES documents(id) ON DELETE SET NULL,
  number       text,
  status       text NOT NULL DEFAULT 'draft',
  issue_date   date NOT NULL DEFAULT CURRENT_DATE,
  due_date     date,
  customer     jsonb NOT NULL DEFAULT '{}'::jsonb,
  items        jsonb NOT NULL DEFAULT '[]'::jsonb,
  totals       jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes        text NOT NULL DEFAULT '',
  terms        text NOT NULL DEFAULT '',
  token        text UNIQUE,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  sent_at      timestamptz,
  decided_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_deal_idx ON documents (deal_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS documents_number_idx ON documents (company_id, kind, number) WHERE number IS NOT NULL;

-- The collection schedule of a deal (very common in real estate): what is due when.
CREATE TABLE IF NOT EXISTS instalments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deal_id     uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  name        text NOT NULL,
  due_date    date NOT NULL,
  amount      numeric(14, 2) NOT NULL CHECK (amount > 0),
  alerts      text[] NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS instalments_deal_idx ON instalments (deal_id, due_date);

-- Money received, optionally against an instalment or an invoice. Each gets a receipt number.
CREATE TABLE IF NOT EXISTS payments_in (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deal_id        uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  instalment_id  uuid REFERENCES instalments(id) ON DELETE SET NULL,
  invoice_id     uuid REFERENCES documents(id) ON DELETE SET NULL,
  amount         numeric(14, 2) NOT NULL CHECK (amount > 0),
  paid_on        date NOT NULL,
  mode           text NOT NULL,
  reference      text NOT NULL DEFAULT '',
  note           text NOT NULL DEFAULT '',
  receipt_number text,
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_in_deal_idx ON payments_in (deal_id, paid_on);
CREATE INDEX IF NOT EXISTS payments_in_company_idx ON payments_in (company_id, paid_on);

-- After the sale: an onboarding checklist, documents (KYC, agreement…) and support tickets.
CREATE TABLE IF NOT EXISTS deal_tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deal_id     uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  text        text NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  done_at     timestamptz,
  done_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_tasks_deal_idx ON deal_tasks (deal_id, position);

CREATE TABLE IF NOT EXISTS deal_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deal_id     uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  kind        text NOT NULL DEFAULT 'Other',
  name        text NOT NULL,
  mime        text NOT NULL,
  size        integer NOT NULL,
  data        bytea NOT NULL,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_files_deal_idx ON deal_files (deal_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tickets (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  number       integer NOT NULL,
  deal_id      uuid REFERENCES deals(id) ON DELETE CASCADE,
  lead_id      uuid REFERENCES leads(id) ON DELETE SET NULL,
  subject      text NOT NULL,
  description  text NOT NULL DEFAULT '',
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting', 'closed')),
  priority     text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  assigned_to  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  closed_at    timestamptz,
  UNIQUE (company_id, number)
);
CREATE INDEX IF NOT EXISTS tickets_company_idx ON tickets (company_id, status, updated_at DESC);
CREATE TABLE IF NOT EXISTS ticket_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ticket_notes_idx ON ticket_notes (ticket_id, created_at);

-- Renewals (insurance, SaaS…): when a won deal renews, and which reminders already went out.
ALTER TABLE deals ADD COLUMN IF NOT EXISTS renewal_date date;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS renewal_alerts text[] NOT NULL DEFAULT '{}';

-- v16: phone app: push notifications ---------------------------------------------
-- One row per phone or browser that allowed notifications.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  last_ok_at  timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);
-- Server-wide settings TAG CRM makes for itself (the push signing keys when none are set in the environment).
CREATE TABLE IF NOT EXISTS app_settings (
  key    text PRIMARY KEY,
  value  jsonb NOT NULL
);
-- So each reminder, task and callback is pushed once.
ALTER TABLE reminders ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS callback_pushed_for timestamptz;

-- v17: real estate: inventory (projects → towers → units), site visits, channel partners, bookings
CREATE TABLE IF NOT EXISTS projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name        text NOT NULL,
  location    text NOT NULL DEFAULT '',
  rera        text NOT NULL DEFAULT '',
  notes       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_name_idx ON projects (company_id, lower(name));
CREATE TABLE IF NOT EXISTS towers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name        text NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS towers_name_idx ON towers (project_id, lower(name));
-- A hold ends by itself at hold_until (or when its lead is deleted); queries treat it as available from then.
CREATE TABLE IF NOT EXISTS units (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tower_id      uuid NOT NULL REFERENCES towers(id) ON DELETE CASCADE,
  floor         integer NOT NULL,
  number        text NOT NULL,
  kind          text NOT NULL DEFAULT '',
  carpet        numeric(10, 2),
  price         numeric(14, 2),
  facing        text NOT NULL DEFAULT '',
  note          text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'hold', 'booked', 'sold', 'blocked')),
  hold_lead_id  uuid REFERENCES leads(id) ON DELETE SET NULL,
  hold_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  hold_until    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tower_id, number)
);
CREATE INDEX IF NOT EXISTS units_project_idx ON units (project_id, tower_id, floor);
CREATE INDEX IF NOT EXISTS units_hold_idx ON units (hold_until) WHERE status = 'hold';

CREATE TABLE IF NOT EXISTS partners (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name            text NOT NULL,
  firm            text NOT NULL DEFAULT '',
  phone           text NOT NULL DEFAULT '',
  email           text NOT NULL DEFAULT '',
  rera            text NOT NULL DEFAULT '',
  commission_pct  numeric(5, 2) NOT NULL DEFAULT 2,
  active          boolean NOT NULL DEFAULT true,
  notes           text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partners_company_idx ON partners (company_id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS partner_id uuid REFERENCES partners(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS leads_partner_idx ON leads (partner_id) WHERE partner_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS leads_project_idx ON leads (project_id) WHERE project_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS site_visits (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id           uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  project_id        uuid REFERENCES projects(id) ON DELETE SET NULL,
  user_id           uuid REFERENCES users(id) ON DELETE SET NULL,
  scheduled_at      timestamptz NOT NULL,
  pickup            boolean NOT NULL DEFAULT false,
  pickup_address    text NOT NULL DEFAULT '',
  status            text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'done', 'no_show', 'cancelled')),
  outcome           text,
  notes             text NOT NULL DEFAULT '',
  confirm_sent_at   timestamptz,
  reminder_sent_at  timestamptz,
  done_at           timestamptz,
  created_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS site_visits_company_idx ON site_visits (company_id, scheduled_at);
CREATE INDEX IF NOT EXISTS site_visits_lead_idx ON site_visits (lead_id, scheduled_at DESC);

-- unit: what was booked, kept as it was on the day (the PDF stays right if the unit is edited later).
-- price: { basic, plc, parking, club, other, otherLabel, gstPct, stampPct, registration }.
CREATE TABLE IF NOT EXISTS bookings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  number              text NOT NULL,
  deal_id             uuid NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  unit_id             uuid REFERENCES units(id) ON DELETE SET NULL,
  lead_id             uuid REFERENCES leads(id) ON DELETE SET NULL,
  project_id          uuid REFERENCES projects(id) ON DELETE SET NULL,
  partner_id          uuid REFERENCES partners(id) ON DELETE SET NULL,
  booking_date        date NOT NULL,
  buyers              jsonb NOT NULL DEFAULT '[]'::jsonb,
  unit                jsonb NOT NULL DEFAULT '{}'::jsonb,
  price               jsonb NOT NULL DEFAULT '{}'::jsonb,
  total               numeric(14, 2) NOT NULL,
  commission_pct      numeric(5, 2) NOT NULL DEFAULT 0,
  commission_amount   numeric(14, 2) NOT NULL DEFAULT 0,
  commission_paid_at  timestamptz,
  notes               text NOT NULL DEFAULT '',
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancelled_at        timestamptz,
  cancel_reason       text,
  created_by          uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_number_idx ON bookings (company_id, number);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_unit_active_idx ON bookings (unit_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bookings_company_idx ON bookings (company_id, booking_date);
CREATE INDEX IF NOT EXISTS bookings_deal_idx ON bookings (deal_id);
-- Site visit settings: { reminderHours, confirmTemplateId, reminderTemplateId }.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS realty jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ===== v18: Group 11, safety and data law =====
-- Consent (India's DPDP Act): whether the person agreed to be contacted, how, and when. NULL = not recorded.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent text;
ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_consent_check;
ALTER TABLE leads ADD CONSTRAINT leads_consent_check CHECK (consent IS NULL OR consent IN ('given', 'withdrawn'));
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_source text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS consent_at timestamptz;
-- Do Not Disturb (TRAI NDNC): set by hand or by matching the company's scrub list.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS dnd boolean NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS dnd_source text;
-- Old lost leads whose personal details were removed under the retention setting: hidden from lists, still counted in reports.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS anonymised_at timestamptz;
CREATE INDEX IF NOT EXISTS leads_dnd_idx ON leads (company_id) WHERE dnd;
CREATE TABLE IF NOT EXISTS dnd_numbers (
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  phone_key   text NOT NULL,
  added_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, phone_key)
);
-- Two-step sign-in with an authenticator app. totp_secret is set while setting up; totp_enabled_at once confirmed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step bigint;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_codes jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Company rules: security { require2fa: off|admins|everyone, passwordMin, passwordMix }
-- privacy { notice, retentionMonths, retentionAction: off|anonymise|delete, retentionRanOn }
ALTER TABLE companies ADD COLUMN IF NOT EXISTS security jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS privacy jsonb NOT NULL DEFAULT '{}'::jsonb;
-- A short-lived ticket between the password step and the authenticator-code step of signing in.
ALTER TABLE auth_tokens DROP CONSTRAINT IF EXISTS auth_tokens_kind_check;
ALTER TABLE auth_tokens ADD CONSTRAINT auth_tokens_kind_check CHECK (kind IN ('reset', 'verify', 'login2fa'));

-- ===== v19: the robot's greeting clips =====
-- Recordings an admin uploads (or records in the browser) that Ask TAG plays before reading the day's plan.
-- slot: morning (before 12), afternoon (12–5 PM), evening (after 5 PM), any (used when a time of day has none).
CREATE TABLE IF NOT EXISTS greeting_clips (
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  slot        text NOT NULL CHECK (slot IN ('morning', 'afternoon', 'evening', 'any')),
  mime        text NOT NULL,
  data        bytea NOT NULL,
  size        integer NOT NULL,
  seconds     numeric(5, 1),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (company_id, slot)
);

-- ===== v20: one phone and one computer per login =====
-- Each person may use TAG CRM on one phone and one computer. A device is a browser, known by a long-lived
-- cookie (tag_device; only its hash is stored). Changing to a new phone or computer needs a code emailed to
-- the person, and is allowed 3 times in 30 days (lib/devices.js). Removing a device signs it out (sessions cascade).
CREATE TABLE IF NOT EXISTS user_devices (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('phone', 'computer')),
  device_hash   text NOT NULL,
  user_agent    text,
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);
-- History of devices: first (the free first phone/computer), switch (a change with an emailed code: counts
-- towards the limit), removed (signed out by the person or an admin).
CREATE TABLE IF NOT EXISTS device_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('phone', 'computer')),
  event       text NOT NULL CHECK (event IN ('first', 'switch', 'removed')),
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_events_user_idx ON device_events (user_id, kind, created_at);
-- A pending change to a new device: the ticket the browser holds, and the hash of the emailed 6-digit code.
CREATE TABLE IF NOT EXISTS device_challenges (
  ticket_hash  text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('phone', 'computer')),
  device_hash  text NOT NULL,
  code_hash    text NOT NULL,
  tries        integer NOT NULL DEFAULT 0,
  sends        integer NOT NULL DEFAULT 1,
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_challenges_user_idx ON device_challenges (user_id);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_id uuid REFERENCES user_devices(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS sessions_device_idx ON sessions (device_id);
-- Logins from before devices existed: they sign in once more, which records their phone or computer.
DELETE FROM sessions WHERE device_id IS NULL;

-- ===== v21: GPS check-in for visits and meetings =====
-- companies.field: { on, required, radius } (lib/field-kinds.js). Location is taken only when the person taps
-- "I've arrived" or "Leaving" on a visit they host: never in the background.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS field jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Where a project is on the map, and (optionally) where one visit or meeting is.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lat double precision;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS lng double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS place_lat double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS place_lng double precision;
-- The check-in and check-out: time, position, how accurate the phone said it was (metres), and how far from the pin.
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrived_at timestamptz;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrived_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrive_lat double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrive_lng double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrive_accuracy real;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS arrive_distance integer;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS left_at timestamptz;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS leave_lat double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS leave_lng double precision;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS leave_accuracy real;
ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS leave_distance integer;

-- ===== v22: customer portal =====
-- One private link per deal (lib/portal.js): the customer sees their booking or purchase, payment schedule and
-- receipts, quotes and invoices, shared documents, appointments and support requests. No password: the long random
-- token is the key; optionally a 6-digit code emailed to the customer is asked for first (require_code).
CREATE TABLE IF NOT EXISTS portals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deal_id       uuid NOT NULL UNIQUE REFERENCES deals(id) ON DELETE CASCADE,
  token         text NOT NULL UNIQUE,
  active        boolean NOT NULL DEFAULT true,
  require_code  boolean NOT NULL DEFAULT false,
  opens         integer NOT NULL DEFAULT 0,
  opened_at     timestamptz,
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portals_company_idx ON portals (company_id);
-- Every visit and action in a portal, for the company to see.
CREATE TABLE IF NOT EXISTS portal_views (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portal_id   uuid NOT NULL REFERENCES portals(id) ON DELETE CASCADE,
  action      text NOT NULL DEFAULT 'open',
  detail      text,
  ip          text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS portal_views_portal_idx ON portal_views (portal_id, created_at DESC);
-- The emailed code (one at a time per portal) and the browsers that passed it.
CREATE TABLE IF NOT EXISTS portal_codes (
  portal_id   uuid PRIMARY KEY REFERENCES portals(id) ON DELETE CASCADE,
  code_hash   text NOT NULL,
  tries       integer NOT NULL DEFAULT 0,
  sends       integer NOT NULL DEFAULT 1,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS portal_sessions (
  token_hash  text PRIMARY KEY,
  portal_id   uuid NOT NULL REFERENCES portals(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- Deal documents the team chose to show in the portal, and support requests the customer raised there.
ALTER TABLE deal_files ADD COLUMN IF NOT EXISTS in_portal boolean NOT NULL DEFAULT false;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'team';

-- ===== v23: languages =====
-- The language each person uses TAG CRM in (lib/i18n/languages.js). NULL = the one picked on the sign-in page, else English.
ALTER TABLE users ADD COLUMN IF NOT EXISTS language text;

-- ===== v24: 7-day free trial =====
-- New companies get 7 days (lib/plans.js TRIAL_DAYS). Companies already on a trial keep the end date they had.
ALTER TABLE companies ALTER COLUMN plan_expires_at SET DEFAULT (now() + interval '7 days');

-- ===== v25: payments that finish without the customer's browser =====
-- via: how we learnt it was paid (browser, webhook, check). checked_at and checks: our own look-ups of unfinished
-- orders at Razorpay, spaced further apart each time (lib/billing.js: catchUpPayments).
ALTER TABLE payments ADD COLUMN IF NOT EXISTS via text;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS checked_at timestamptz;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS checks integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS payments_open_idx ON payments (created_at) WHERE status = 'created' AND provider = 'razorpay';

-- ===== v26: 5-day free trial =====
-- New companies get 5 days (lib/plans.js TRIAL_DAYS). Companies already on a trial keep the end date they had.
ALTER TABLE companies ALTER COLUMN plan_expires_at SET DEFAULT (now() + interval '5 days');

-- ===== v27: automation is a paid add-on =====
-- Off for every company until our team switches it on after payment (DEPLOY.md, "Switching on automation").
-- Rules and drips made earlier are kept, but nothing runs while this is off.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS automations_on boolean NOT NULL DEFAULT false;

-- ===== v28: chance of converting =====
-- The caller's own guess, 0 to 100 (%), of the lead becoming a customer. NULL = not judged yet.
-- leads.chance is the latest guess; call_logs.chance is what it was after each call.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS chance smallint CHECK (chance BETWEEN 0 AND 100);
ALTER TABLE call_logs ADD COLUMN IF NOT EXISTS chance smallint CHECK (chance BETWEEN 0 AND 100);

-- ===== v29: second try when a call isn't picked up =====
-- next_call_at holds the first reminder (this evening), retry_at the one after it (tomorrow, same time).
-- When retry_at comes and nobody has logged a call since, it becomes next_call_at (lib/retry.js). Logging a call replaces both.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS retry_at timestamptz;
CREATE INDEX IF NOT EXISTS leads_retry_idx ON leads (retry_at) WHERE retry_at IS NOT NULL;

-- ===== v30: Continue with Google =====
-- google_sub: Google's own fixed id for the person (emails can change). password_set: false for people who joined with
-- Google and never chose a password. google_pending: someone Google has just vouched for, while they finish signing in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_set boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_idx ON users (google_sub) WHERE google_sub IS NOT NULL;
CREATE TABLE IF NOT EXISTS google_pending (
  token_hash  text PRIMARY KEY,
  sub         text NOT NULL,
  email       text NOT NULL,
  name        text NOT NULL DEFAULT '',
  google_mail boolean NOT NULL DEFAULT false,
  industry    text,
  language    text,
  passed_2fa  boolean NOT NULL DEFAULT false,
  expires_at  timestamptz NOT NULL
);

-- ===== v31: several properties in one link =====
-- One row per property as before, so opens are still counted for each. Rows sent together have the same bundle
-- (the code in /picks/<bundle>). recommended: starred by the caller. list_opens: times the list itself was opened.
ALTER TABLE property_shares ADD COLUMN IF NOT EXISTS bundle text;
ALTER TABLE property_shares ADD COLUMN IF NOT EXISTS position smallint NOT NULL DEFAULT 0;
ALTER TABLE property_shares ADD COLUMN IF NOT EXISTS recommended boolean NOT NULL DEFAULT false;
ALTER TABLE property_shares ADD COLUMN IF NOT EXISTS list_opens integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS property_shares_bundle_idx ON property_shares (bundle) WHERE bundle IS NOT NULL;

-- ===== v32: 28-day plans, and auto-pay for the free trial =====
-- trial_started_at: NULL = joined but hasn't set up auto-pay yet, so the 5 days haven't begun (lib/autopay.js).
-- grace_until: an auto-pay payment is on its way, so nothing stops while the bank finishes.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS trial_started_at timestamptz DEFAULT now();
ALTER TABLE companies ADD COLUMN IF NOT EXISTS grace_until timestamptz;
-- One row per auto-pay approval. created: not approved yet. active: we may charge. cancelled: by the customer.
-- stopped: by us (payment failed, never approved, a duplicate). reminded_for: the plan end date we last emailed about.
CREATE TABLE IF NOT EXISTS mandates (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  provider      text NOT NULL,
  provider_ref  text NOT NULL UNIQUE,
  plan          text NOT NULL,
  seats         integer NOT NULL,
  amount_paise  integer NOT NULL,
  status        text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'active', 'cancelled', 'stopped')),
  end_reason    text,
  reminded_for  timestamptz,
  reminded_at   timestamptz,
  checked_at    timestamptz,
  checks        integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  activated_at  timestamptz,
  ended_at      timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS mandates_one_active_idx ON mandates (company_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS mandates_open_idx ON mandates (created_at) WHERE status IN ('created', 'active');
-- Auto-pay charges are payments too. due_on: the day the bank takes the money. Only one may be open per approval.
ALTER TABLE payments ADD COLUMN IF NOT EXISTS mandate_id uuid REFERENCES mandates(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS due_on date;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check CHECK (status IN ('created', 'paid', 'failed'));
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_charge_idx ON payments (mandate_id) WHERE status = 'created' AND mandate_id IS NOT NULL;

-- ===== v33: the admin panel for the people who run TAG CRM (/admin, lib/platform.js) =====
-- One row per person for each day they used TAG CRM, by the clock in India (lib/activity.js). beats: five-minute spells in
-- which they did something, so beats × 5 is about how many minutes. hours: one bit for each hour (bit 9 = 9 to 10 am).
CREATE TABLE IF NOT EXISTS user_days (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  day         date NOT NULL,
  first_at    timestamptz NOT NULL DEFAULT now(),
  last_at     timestamptz NOT NULL DEFAULT now(),
  beats       integer NOT NULL DEFAULT 1,
  hours       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS user_days_day_idx ON user_days (day);
CREATE INDEX IF NOT EXISTS user_days_company_idx ON user_days (company_id, day);
-- Once: the days before this table existed, from what was recorded then (joining, signing in, calls and logged actions).
WITH first_time AS (
  INSERT INTO app_settings (key, value) VALUES ('user_days_filled', 'true') ON CONFLICT (key) DO NOTHING RETURNING key
), done AS (
  SELECT id AS user_id, created_at AS at FROM users WHERE role = 'owner'
  UNION ALL SELECT user_id, created_at FROM sessions
  UNION ALL SELECT user_id, last_seen_at FROM sessions
  UNION ALL SELECT user_id, created_at FROM device_events WHERE event <> 'removed'
  UNION ALL SELECT user_id, created_at FROM call_logs WHERE user_id IS NOT NULL
  UNION ALL SELECT user_id, created_at FROM audit_log WHERE user_id IS NOT NULL
     AND action NOT LIKE 'billing.%' AND action NOT IN ('auth.login_blocked', 'auth.device_blocked', 'privacy.retention')
)
INSERT INTO user_days (user_id, company_id, day, first_at, last_at, beats, hours)
SELECT u.id, u.company_id, (d.at AT TIME ZONE 'Asia/Kolkata')::date, min(d.at), max(d.at),
       count(DISTINCT floor(extract(epoch FROM d.at) / 300))::int, bit_or(1 << extract(hour FROM d.at AT TIME ZONE 'Asia/Kolkata')::int)
  FROM done d JOIN users u ON u.id = d.user_id
 WHERE EXISTS (SELECT 1 FROM first_time)
 GROUP BY 1, 2, 3
ON CONFLICT DO NOTHING;

-- Everyone who asked for a demo or an appointment on the website or in the CRM (app/api/expert), and contacts we save by hand.
-- day, time: when they want the appointment.
CREATE TABLE IF NOT EXISTS enquiries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source      text NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'crm', 'manual')),
  service     text NOT NULL DEFAULT '',
  name        text NOT NULL,
  phone       text NOT NULL DEFAULT '',
  email       text NOT NULL DEFAULT '',
  company     text NOT NULL DEFAULT '',
  industry    text NOT NULL DEFAULT '',
  size        text NOT NULL DEFAULT '',
  region      text NOT NULL DEFAULT '',
  page        text NOT NULL DEFAULT '',
  message     text NOT NULL DEFAULT '',
  day         date,
  time        text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'customer', 'closed')),
  note        text NOT NULL DEFAULT '',
  emailed     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS enquiries_created_idx ON enquiries (created_at DESC);

-- blocked_at: we paused this company. Nobody there can sign in, its public pages are closed and nothing is sent for it.
-- admin_note: our own note about them; they never see it.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS blocked_at timestamptz;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS blocked_reason text NOT NULL DEFAULT '';
ALTER TABLE companies ADD COLUMN IF NOT EXISTS admin_note text NOT NULL DEFAULT '';
-- People let into the admin panel by the owner of TAG CRM (who is named in ADMIN_EMAILS).
ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_admin boolean NOT NULL DEFAULT false;
-- What was done in the admin panel, kept even when the company is deleted.
CREATE TABLE IF NOT EXISTS admin_log (
  id            bigserial PRIMARY KEY,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  user_name     text NOT NULL,
  action        text NOT NULL,
  detail        text NOT NULL DEFAULT '',
  company_id    uuid,
  company_name  text NOT NULL DEFAULT '',
  ip            text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- Paid orders of companies we have deleted: the law asks us to keep records of money received.
CREATE TABLE IF NOT EXISTS payments_kept (
  id                   uuid PRIMARY KEY,
  company_name         text NOT NULL,
  provider             text NOT NULL,
  provider_order_id    text NOT NULL,
  provider_payment_id  text,
  plan                 text NOT NULL,
  seats                integer NOT NULL,
  period               text NOT NULL,
  amount_paise         integer NOT NULL,
  paid_at              timestamptz NOT NULL,
  via                  text
);
-- The panel looks across all companies by date.
CREATE INDEX IF NOT EXISTS call_logs_created_idx ON call_logs (created_at);
CREATE INDEX IF NOT EXISTS audit_log_created_idx ON audit_log (created_at DESC);

-- ===== v34: the admin panel's own door (/admin, lib/admin-door.js): its password, then an OTP by email =====
-- One row for each browser at the door. codes: the OTP sent to each main admin (email -> hash). new_password: the hash of a
-- password that is being chosen; it counts only after the OTP. opened_at: the OTP was right, so the panel is open in that
-- browser until expires_at. The password in use (its hash) is in app_settings under 'admin_password'.
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash    text PRIMARY KEY,
  email         text,
  codes         jsonb NOT NULL DEFAULT '{}'::jsonb,
  new_password  text,
  tries         integer NOT NULL DEFAULT 0,
  sends         integer NOT NULL DEFAULT 1,
  opened_at     timestamptz,
  expires_at    timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
