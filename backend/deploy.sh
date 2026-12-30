#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f ".env" ]; then
  echo "ERROR: .env not found in $(pwd). Copy .env.example to .env and fill in secrets first."
  exit 1
fi

API_DOMAIN="$(grep -E '^API_DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
POSTGRES_DB="$(grep -E '^POSTGRES_DB=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
POSTGRES_USER="$(grep -E '^POSTGRES_USER=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
POSTGRES_DB="${POSTGRES_DB:-isp_crm}"
POSTGRES_USER="${POSTGRES_USER:-crm_admin}"

echo ">> Building and starting PostgreSQL 16, API, and Caddy..."
docker compose up -d --build --remove-orphans

echo ">> Waiting for PostgreSQL and API health..."
for i in $(seq 1 20); do
  if docker compose exec -T api wget -qO- http://127.0.0.1:4000/health >/dev/null 2>&1; then
    echo ">> Internal API health OK!"
    break
  fi
  sleep 2
done

echo ">> Ensuring safe idempotent indexes & platform_settings table exist..."
API_DB_USER="$(grep -E '^API_DB_USER=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"
API_DB_USER="${API_DB_USER:-api_user}"
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 <<EOSQL >/dev/null || echo "NOTE: Migration check skipped."
CREATE INDEX IF NOT EXISTS idx_bills_tenant_customer_date ON public.bills (tenant_id, customer_id, issued_date DESC, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_actor ON public.audit_logs (tenant_id, actor, created_at DESC);
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  platform_name text NOT NULL DEFAULT 'Next 19',
  upi_id text NOT NULL DEFAULT '',
  upi_payee_name text NOT NULL DEFAULT 'Next 19',
  whatsapp_number text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_settings_select_all ON public.platform_settings;
CREATE POLICY platform_settings_select_all ON public.platform_settings FOR SELECT USING (true);
DROP POLICY IF EXISTS platform_settings_admin_write ON public.platform_settings;
CREATE POLICY platform_settings_admin_write ON public.platform_settings FOR ALL USING (public.is_superadmin() OR public.is_system()) WITH CHECK (public.is_superadmin() OR public.is_system());
GRANT SELECT, INSERT, UPDATE ON public.platform_settings TO ${API_DB_USER};
EOSQL

echo ">> Container status:"
docker compose ps

echo ">> Checking public HTTPS endpoint: https://${API_DOMAIN}/health"
curl -fsS --max-time 10 "https://${API_DOMAIN}/health" && echo "" || echo "NOTE: HTTPS check pending DNS/SSL propagation — re-run curl in ~30s."
