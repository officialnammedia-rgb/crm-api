-- ============================================================================
-- Next 19 White-Label ISP Billing SaaS — Standalone PostgreSQL 16 Schema
-- Hardened Multi-Tenant Isolation:
--   1. FORCE ROW LEVEL SECURITY on every tenant & auth table.
--   2. API connects as dedicated NOSUPERUSER NOBYPASSRLS role (02-app-role.sh).
--   3. Composite (tenant_id, id) FOREIGN KEYS make cross-tenant links impossible
--      even at the database engine level.
--   4. Fail-closed policies: unset app.tenant_id returns NULL -> 0 rows visible.
--   5. Append-only audit_logs (no UPDATE/DELETE policies or grants).
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper functions reading transaction-local settings set by the API middleware
create or replace function public.current_tenant_id()
returns uuid
language sql stable
as $$
  select case
    when nullif(current_setting('app.tenant_id', true), '') is null then null
    when current_setting('app.tenant_id', true) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then current_setting('app.tenant_id', true)::uuid
    else null
  end;
$$;

create or replace function public.current_app_role()
returns text
language sql stable
as $$
  select coalesce(nullif(current_setting('app.role', true), ''), 'anon');
$$;

create or replace function public.is_superadmin()
returns boolean
language sql stable
as $$
  select public.current_app_role() = 'superadmin';
$$;

create or replace function public.is_system()
returns boolean
language sql stable
as $$
  select public.current_app_role() = 'system';
$$;

-- 1. Tenants (Registered ISP Owners)
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  tagline text not null default 'Broadband & Internet Services',
  logo_url text,
  brand_color text not null default '#1E3A5F',
  owner_name text not null,
  owner_phone text not null unique,
  owner_email text not null default '',
  support_phone text not null default '',
  support_email text not null default '',
  website text not null default '',
  address text not null default '',
  city text not null default '',
  state text not null default '',
  postal_code text not null default '',
  gst_enabled boolean not null default false,
  gstin text not null default '',
  tax_label text not null default 'GST',
  tax_rate numeric(5,2) not null default 18 check (tax_rate >= 0 and tax_rate <= 100),
  tax_inclusive boolean not null default true,
  bank_name text not null default '',
  bank_account_number text not null default '',
  bank_ifsc text not null default '',
  currency_symbol text not null default '₹',
  country_code text not null default '91',
  upi_id text not null default '',
  upi_payee_name text not null default '',
  bill_prefix text not null default 'INV',
  user_prefix text not null default 'ID',
  invoice_terms text not null default 'Computer-generated receipt. No physical signature required. Please retain for billing records.',
  next_user_number integer not null default 1001,
  next_bill_number integer not null default 1001,
  status text not null default 'active' check (status in ('trial','active','past_due','suspended')),
  saas_monthly_fee integer not null default 999,
  renewal_date date not null default (current_date + 30),
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Mandates (Optional while PAYMENTS_ENABLED=false; ready for future Razorpay)
create table if not exists public.mandates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants(id) on delete cascade,
  mandate_id text not null unique,
  provider text not null default 'manual_free_access',
  status text not null default 'active' check (status in ('pending_mandate','trial_active','active','past_due','cancelled')),
  auth_amount integer not null default 0,
  auth_paid_at timestamptz,
  upi_handle text,
  recurring_amount integer not null default 999,
  trial_starts_at date not null default current_date,
  trial_ends_at date not null default (current_date + 30),
  next_debit_date date not null default (current_date + 30),
  last_debit_at timestamptz,
  last_debit_amount integer,
  auto_debit_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. OTP Challenges (HMAC-hashed, NEVER plaintext; RLS locked to system role)
create table if not exists public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  purpose text not null check (purpose in ('login','register')),
  otp_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  resend_available_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_otp_phone_purpose on public.otp_challenges (phone, purpose, created_at desc);
create index if not exists idx_otp_challenges_expires on public.otp_challenges (expires_at);

-- 4. Phone Lockouts (brute-force protection; RLS locked to system role)
create table if not exists public.otp_lockouts (
  phone text primary key,
  locked_until timestamptz not null
);

-- 5. Zones / Areas
create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  code text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create index if not exists idx_areas_tenant on public.areas (tenant_id);

-- 6. Broadband Plans
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  speed_mbps integer not null check (speed_mbps > 0),
  price integer not null check (price >= 0),
  cycle_days integer not null default 30 check (cycle_days > 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create index if not exists idx_plans_tenant on public.plans (tenant_id);

-- 7. Collectors (OTP-only via phone)
create table if not exists public.collectors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  phone text not null,
  email text not null default '',
  code text not null,
  area_ids uuid[] not null default '{}',
  permissions jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  unsettled_cash integer not null default 0 check (unsettled_cash >= 0),
  joined_date date not null default current_date,
  last_settled_date date,
  created_at timestamptz not null default now(),
  unique (tenant_id, phone),
  unique (tenant_id, id)
);
create index if not exists idx_collectors_tenant on public.collectors (tenant_id);
create index if not exists idx_collectors_phone on public.collectors (phone);
create unique index if not exists idx_tenants_owner_email_unique
  on public.tenants (lower(owner_email))
  where owner_email <> '';
create unique index if not exists idx_collectors_tenant_email_unique
  on public.collectors (tenant_id, lower(email))
  where email <> '';
create index if not exists idx_collectors_email_lookup
  on public.collectors (lower(email))
  where email <> '';

-- 8. Subscribers / Customers (composite tenant-safe foreign keys!)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id text not null,
  name text not null,
  phone text not null default '',
  address text not null default '',
  area_id uuid,
  plan_id uuid,
  collector_id uuid,
  term_months integer not null default 1 check (term_months in (1,3,6,12)),
  monthly_amount integer not null check (monthly_amount >= 0),
  due_date date not null,
  valid_till date,
  status text not null default 'unpaid' check (status in ('paid','unpaid')),
  payment_mode text check (payment_mode in ('online','offline')),
  paid_date date,
  paid_by_collector_id uuid,
  latest_bill_id uuid,
  advance_balance integer not null default 0 check (advance_balance >= 0),
  follow_up_date date,
  follow_up_note text,
  last_reminder_sent_at timestamptz,
  last_qr_sent_at timestamptz,
  notes text,
  created_at date not null default current_date,
  unique (tenant_id, user_id),
  unique (tenant_id, id),
  foreign key (tenant_id, area_id) references public.areas(tenant_id, id) on delete set null (area_id),
  foreign key (tenant_id, plan_id) references public.plans(tenant_id, id) on delete set null (plan_id),
  foreign key (tenant_id, collector_id) references public.collectors(tenant_id, id) on delete set null (collector_id),
  foreign key (tenant_id, paid_by_collector_id) references public.collectors(tenant_id, id) on delete set null (paid_by_collector_id)
);
create index if not exists idx_customers_tenant on public.customers (tenant_id);
create index if not exists idx_customers_status on public.customers (tenant_id, status, due_date);

-- 9. Bills / Receipts (composite tenant-safe FK to customers)
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  bill_number text not null,
  customer_id uuid not null,
  customer_user_id text not null,
  customer_name text not null,
  customer_phone text not null default '',
  customer_address text not null default '',
  area_name text not null default '',
  plan_name text not null default '',
  speed_mbps integer not null default 100,
  term_months integer not null default 1 check (term_months in (1,3,6,12)),
  base_amount integer,
  discount_amount integer,
  tax_label text,
  tax_rate numeric(5,2),
  tax_amount integer,
  tax_inclusive boolean,
  amount integer not null check (amount >= 0),
  mode text not null check (mode in ('online','offline')),
  collector_id uuid,
  collector_name text not null default '',
  billing_cycle text not null default '',
  valid_from date not null,
  valid_till date not null,
  issued_date date not null default current_date,
  issued_at timestamptz not null default now(),
  status text not null default 'paid' check (status in ('paid','void')),
  whatsapp_sent_at timestamptz,
  unique (tenant_id, bill_number),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers(tenant_id, id) on delete cascade
);
create index if not exists idx_bills_tenant on public.bills (tenant_id, issued_at desc);
create index if not exists idx_bills_tenant_customer_date on public.bills (tenant_id, customer_id, issued_date desc, issued_at desc);

-- 10. Payment Ledger (composite tenant-safe FKs)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_id uuid not null,
  collector_id uuid,
  amount integer not null check (amount >= 0),
  mode text not null check (mode in ('online','offline')),
  kind text not null check (kind in ('bill','advance')),
  bill_id uuid,
  date date not null default current_date,
  timestamp timestamptz not null default now(),
  note text,
  foreign key (tenant_id, customer_id) references public.customers(tenant_id, id) on delete cascade,
  foreign key (tenant_id, bill_id) references public.bills(tenant_id, id) on delete set null (bill_id)
);
create index if not exists idx_payments_tenant on public.payments (tenant_id, timestamp desc);

-- 11. Collector Cash Settlements (composite tenant-safe FK)
create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  collector_id uuid not null,
  amount integer not null check (amount > 0),
  date date not null default current_date,
  timestamp timestamptz not null default now(),
  note text,
  foreign key (tenant_id, collector_id) references public.collectors(tenant_id, id) on delete cascade
);
create index if not exists idx_settlements_tenant on public.settlements (tenant_id, timestamp desc);

-- 12. Append-Only Security Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete set null,
  actor text not null,
  role text not null,
  event text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_tenant on public.audit_logs (tenant_id, created_at desc);
create index if not exists idx_audit_tenant_actor on public.audit_logs (tenant_id, actor, created_at desc);

-- 13. Platform Settings (single-row config for renewal UPI QR & support WhatsApp)
create table if not exists public.platform_settings (
  id integer primary key check (id = 1),
  platform_name text not null default 'Next 19',
  upi_id text not null default '',
  upi_payee_name text not null default 'Next 19',
  whatsapp_number text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.platform_settings enable row level security;
alter table public.platform_settings force row level security;
drop policy if exists platform_settings_select_all on public.platform_settings;
create policy platform_settings_select_all on public.platform_settings
  for select using (true);
drop policy if exists platform_settings_admin_write on public.platform_settings;
create policy platform_settings_admin_write on public.platform_settings
  for all using (public.is_superadmin() or public.is_system())
  with check (public.is_superadmin() or public.is_system());

-- ============================================================================
-- ENABLE & FORCE ROW LEVEL SECURITY ON EVERY TABLE (fail-closed by default!)
-- ============================================================================
alter table public.tenants enable row level security;
alter table public.tenants force row level security;
alter table public.mandates enable row level security;
alter table public.mandates force row level security;
alter table public.otp_challenges enable row level security;
alter table public.otp_challenges force row level security;
alter table public.otp_lockouts enable row level security;
alter table public.otp_lockouts force row level security;
alter table public.areas enable row level security;
alter table public.areas force row level security;
alter table public.plans enable row level security;
alter table public.plans force row level security;
alter table public.collectors enable row level security;
alter table public.collectors force row level security;
alter table public.customers enable row level security;
alter table public.customers force row level security;
alter table public.bills enable row level security;
alter table public.bills force row level security;
alter table public.payments enable row level security;
alter table public.payments force row level security;
alter table public.settlements enable row level security;
alter table public.settlements force row level security;
alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- Tenants
drop policy if exists tenant_select on public.tenants;
drop policy if exists tenant_insert on public.tenants;
drop policy if exists tenant_update on public.tenants;
drop policy if exists tenant_delete on public.tenants;
create policy tenant_select on public.tenants for select
  using (public.is_superadmin() or public.is_system() or id = public.current_tenant_id());
create policy tenant_insert on public.tenants for insert
  with check (public.is_superadmin() or public.is_system());
create policy tenant_update on public.tenants for update
  using (public.is_superadmin() or public.is_system() or id = public.current_tenant_id())
  with check (public.is_superadmin() or public.is_system() or id = public.current_tenant_id());
create policy tenant_delete on public.tenants for delete
  using (public.is_superadmin());

-- Mandates
drop policy if exists mandate_all on public.mandates;
create policy mandate_all on public.mandates for all
  using (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id());

-- OTP tables: ONLY accessible in explicit 'system' scope (never tenant/collector/anon!)
drop policy if exists otp_challenges_system on public.otp_challenges;
create policy otp_challenges_system on public.otp_challenges for all
  using (public.is_system())
  with check (public.is_system());

drop policy if exists otp_lockouts_system on public.otp_lockouts;
create policy otp_lockouts_system on public.otp_lockouts for all
  using (public.is_system())
  with check (public.is_system());

-- Areas
drop policy if exists areas_rls on public.areas;
create policy areas_rls on public.areas for all
  using (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id());

-- Plans
drop policy if exists plans_rls on public.plans;
create policy plans_rls on public.plans for all
  using (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id());

-- Collectors
drop policy if exists collectors_rls on public.collectors;
create policy collectors_rls on public.collectors for all
  using (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id());

-- Customers (NEVER accessible under 'system' role — strictly superadmin or exact tenant!)
drop policy if exists customers_rls on public.customers;
create policy customers_rls on public.customers for all
  using (public.is_superadmin() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or tenant_id = public.current_tenant_id());

-- Bills
drop policy if exists bills_rls on public.bills;
create policy bills_rls on public.bills for all
  using (public.is_superadmin() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or tenant_id = public.current_tenant_id());

-- Payments
drop policy if exists payments_rls on public.payments;
create policy payments_rls on public.payments for all
  using (public.is_superadmin() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or tenant_id = public.current_tenant_id());

-- Settlements
drop policy if exists settlements_rls on public.settlements;
create policy settlements_rls on public.settlements for all
  using (public.is_superadmin() or tenant_id = public.current_tenant_id())
  with check (public.is_superadmin() or tenant_id = public.current_tenant_id());

-- Audit logs (STRICTLY APPEND-ONLY — no update/delete policies!)
drop policy if exists audit_select on public.audit_logs;
drop policy if exists audit_insert on public.audit_logs;
create policy audit_select on public.audit_logs for select
  using (public.is_superadmin() or tenant_id = public.current_tenant_id());
create policy audit_insert on public.audit_logs for insert
  with check (public.is_superadmin() or public.is_system() or tenant_id = public.current_tenant_id());
