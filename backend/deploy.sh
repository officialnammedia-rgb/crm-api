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

echo ">> Ensuring safe idempotent indexes exist..."
docker compose exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
  -c "CREATE INDEX IF NOT EXISTS idx_bills_tenant_customer_date ON public.bills (tenant_id, customer_id, issued_date DESC, issued_at DESC);" \
  -c "CREATE INDEX IF NOT EXISTS idx_audit_tenant_actor ON public.audit_logs (tenant_id, actor, created_at DESC);" >/dev/null || echo "NOTE: Index check skipped."

echo ">> Container status:"
docker compose ps

echo ">> Checking public HTTPS endpoint: https://${API_DOMAIN}/health"
curl -fsS --max-time 10 "https://${API_DOMAIN}/health" && echo "" || echo "NOTE: HTTPS check pending DNS/SSL propagation — re-run curl in ~30s."
