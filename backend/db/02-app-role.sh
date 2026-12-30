#!/bin/sh
# ============================================================================
# Creates the restricted NON-SUPERUSER, NOBYPASSRLS database role used by the
# Fastify API so PostgreSQL Row-Level Security (RLS) is ALWAYS enforced.
# Runs automatically after 01-init.sql on first Postgres container boot.
# ============================================================================
set -eu

: "${API_DB_USER:=api_user}"
: "${API_DB_PASSWORD:?API_DB_PASSWORD must be set in environment}"

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  -v api_user="$API_DB_USER" \
  -v api_pass="$API_DB_PASSWORD" <<'EOSQL'
SELECT format(
  'CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
  :'api_user',
  :'api_pass'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'api_user')\gexec

SELECT format(
  'ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L',
  :'api_user',
  :'api_pass'
)\gexec

-- Lock down database & schema privileges
REVOKE ALL ON SCHEMA public FROM PUBLIC;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database())\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'api_user')\gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'api_user')\gexec

-- Standard CRUD grants on business & auth tables (NO DROP, ALTER, TRUNCATE)
SELECT format(
  'GRANT SELECT, INSERT, UPDATE, DELETE ON
     public.tenants,
     public.mandates,
     public.otp_challenges,
     public.otp_lockouts,
     public.areas,
     public.plans,
     public.collectors,
     public.customers,
     public.bills,
     public.payments,
     public.settlements
   TO %I',
  :'api_user'
)\gexec

-- Append-only audit logs: API may INSERT and SELECT, NEVER UPDATE or DELETE
SELECT format('GRANT SELECT, INSERT ON public.audit_logs TO %I', :'api_user')\gexec
SELECT format('GRANT SELECT, INSERT, UPDATE ON public.platform_settings TO %I', :'api_user')\gexec

-- Allow calling helper functions
SELECT format(
  'GRANT EXECUTE ON FUNCTION
     public.current_tenant_id(),
     public.current_app_role(),
     public.is_superadmin(),
     public.is_system()
   TO %I',
  :'api_user'
)\gexec
EOSQL
