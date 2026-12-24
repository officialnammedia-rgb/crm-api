-- ============================================================================
-- Idempotent migration for existing PostgreSQL 16 DB: adds Email OTP columns
-- Run ONCE on the VM as crm_admin:
--   docker compose exec -T postgres psql -U crm_admin -d isp_crm < db/migrate-email-otp.sql
-- ============================================================================

alter table public.tenants add column if not exists owner_email text not null default '';
alter table public.collectors add column if not exists email text not null default '';

create unique index if not exists idx_tenants_owner_email_unique
  on public.tenants (lower(owner_email))
  where owner_email <> '';

create unique index if not exists idx_collectors_tenant_email_unique
  on public.collectors (tenant_id, lower(email))
  where email <> '';

create index if not exists idx_collectors_email_lookup
  on public.collectors (lower(email))
  where email <> '';
