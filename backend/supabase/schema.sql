-- ============================================================================
-- Next 19 White-Label ISP Billing SaaS — Production PostgreSQL + RLS Schema
-- Run this in Supabase SQL Editor to enforce database-level tenant isolation.
-- NO ISP can ever read or write another ISP's customers, bills, or collectors.
-- ============================================================================

create extension if not exists "pgcrypto";

-- Helper functions reading verified server-signed JWT claims
create or replace function public.auth_tenant_id()
returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb->>'tenant_id', '')::uuid;
$$;

create or replace function public.auth_role()
returns text
language sql stable
as $$
  select coalesce(current_setting('request.jwt.claims', true)::jsonb->>'app_role', 'anon');
$$;

create or replace function public.is_superadmin()
returns boolean
language sql stable
as $$
  select public.auth_role() = 'superadmin';
$$;

-- 1. Tenants (ISP Owners)
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  tagline text not null default 'Broadband & Internet Services',
  logo_url text,
  brand_color text not null default '#1E3A5F',
  owner_name text not null,
  owner_phone text not null unique,
  support_phone text,
  support_email text,
  website text,
  address text,
  city text,
  state text,
  postal_code text,
  gst_enabled boolean not null default false,
  gstin text,
  tax_label text not null default 'GST',
  tax_rate numeric(5,2) not null default 18,
  tax_inclusive boolean not null default true,
  bank_name text,
  bank_account_number text,
  bank_ifsc text,
  upi_id text,
  bill_prefix text not null default 'INV',
  user_prefix text not null default 'ID',
  invoice_terms text,
  status text not null default 'trial' check (status in ('trial','active','past_due','suspended')),
  saas_monthly_fee integer not null default 2500,
  renewal_date date not null default (current_date + 7),
  created_at timestamptz not null default now()
);

-- 2. Mandates (₹1 verification + ₹2,500/mo Razorpay UPI Autopay)
create table public.mandates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  razorpay_subscription_id text not null unique,
  status text not null check (status in ('pending_mandate','trial_active','active','past_due','cancelled')),
  auth_amount integer not null default 1,
  auth_paid_at timestamptz,
  recurring_amount integer not null default 2500,
  upi_handle text,
  trial_starts_at date not null default current_date,
  trial_ends_at date not null default (current_date + 7),
  next_debit_date date not null default (current_date + 7),
  last_debit_at timestamptz,
  auto_debit_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Zones / Areas
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  code text not null,
  created_at timestamptz not null default now()
);

-- 4. Broadband Plans
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  speed_mbps integer not null,
  price integer not null check (price >= 0),
  cycle_days integer not null default 30,
  created_at timestamptz not null default now()
);

-- 5. Collectors (OTP-only via phone)
create table public.collectors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  phone text not null,
  code text not null,
  area_ids uuid[] not null default '{}',
  permissions jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  unsettled_cash integer not null default 0,
  created_at timestamptz not null default now(),
  unique (tenant_id, phone)
);

-- 6. Subscribers / Customers
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id text not null,
  name text not null,
  phone text not null,
  address text,
  area_id uuid references public.areas(id),
  plan_id uuid references public.plans(id),
  collector_id uuid references public.collectors(id),
  term_months integer not null default 1 check (term_months in (1,3,6,12)),
  monthly_amount integer not null check (monthly_amount >= 0),
  due_date date not null,
  valid_till date,
  status text not null default 'unpaid' check (status in ('paid','unpaid')),
  payment_mode text check (payment_mode in ('online','offline')),
  paid_date date,
  advance_balance integer not null default 0,
  follow_up_date date,
  follow_up_note text,
  last_reminder_sent_at timestamptz,
  last_qr_sent_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

-- 7. Bills / Receipts (immutable audit-safe numbering per tenant)
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  bill_number text not null,
  customer_id uuid not null references public.customers(id),
  amount integer not null,
  base_amount integer,
  discount_amount integer,
  tax_label text,
  tax_rate numeric(5,2),
  tax_amount integer,
  tax_inclusive boolean,
  term_months integer not null default 1,
  valid_from date not null,
  valid_till date not null,
  mode text not null check (mode in ('online','offline')),
  status text not null default 'paid' check (status in ('paid','void')),
  issued_at timestamptz not null default now(),
  unique (tenant_id, bill_number)
);

-- 8. Security Audit Logs (append-only)
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete set null,
  actor text not null,
  role text not null,
  event text not null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- ENABLE STRICT ROW-LEVEL SECURITY (RLS) ON EVERY TABLE
-- ============================================================================

alter table public.tenants enable row level security;
alter table public.mandates enable row level security;
alter table public.areas enable row level security;
alter table public.plans enable row level security;
alter table public.collectors enable row level security;
alter table public.customers enable row level security;
alter table public.bills enable row level security;
alter table public.audit_logs enable row level security;

-- Tenants: ISP owners see ONLY their own row; Super Admin sees all ISP owners
create policy "tenant_isolation_select" on public.tenants
  for select using (is_superadmin() or id = auth_tenant_id());
create policy "tenant_owner_update" on public.tenants
  for update using (is_superadmin() or (id = auth_tenant_id() and auth_role() = 'admin'));

-- Mandates: strictly own tenant or Super Admin
create policy "mandate_isolation" on public.mandates
  for all using (is_superadmin() or tenant_id = auth_tenant_id());

-- Areas, Plans, Collectors, Customers, Bills: ZERO cross-tenant visibility
create policy "areas_tenant_isolation" on public.areas
  for all using (tenant_id = auth_tenant_id()) with check (tenant_id = auth_tenant_id());

create policy "plans_tenant_isolation" on public.plans
  for all using (tenant_id = auth_tenant_id()) with check (tenant_id = auth_tenant_id());

create policy "collectors_tenant_isolation" on public.collectors
  for all using (tenant_id = auth_tenant_id()) with check (tenant_id = auth_tenant_id());

create policy "customers_tenant_isolation" on public.customers
  for all using (tenant_id = auth_tenant_id()) with check (tenant_id = auth_tenant_id());

create policy "bills_tenant_isolation" on public.bills
  for all using (tenant_id = auth_tenant_id()) with check (tenant_id = auth_tenant_id());

-- Audit logs: append-only per tenant, Super Admin reads all
create policy "audit_read" on public.audit_logs
  for select using (is_superadmin() or tenant_id = auth_tenant_id());
create policy "audit_insert" on public.audit_logs
  for insert with check (tenant_id = auth_tenant_id() or is_superadmin());
