# Next 19 ISP CRM — Self-Hosted GCP Deployment Guide

Stack running via Docker Compose on your Ubuntu 24.04 LTS VM (`isp-crm-server`, `e2-medium`):
- **Caddy 2** (ports `80` / `443`) — Automatic Let's Encrypt HTTPS for `crm-api.namankumar.dev`
- **Fastify 5 API** (`node:22-alpine`, internal port `4000`, non-root user, fail-closed if connected to a DB superuser!)
- **PostgreSQL 16** (`postgres:16-alpine`, internal port `5432`, **NOT exposed publicly**, persistent volume `pg_data`)
- **Multi-Tenant Isolation:** Dedicated `NOSUPERUSER NOBYPASSRLS` role (`api_user`), `FORCE ROW LEVEL SECURITY` on all 12 tables, composite `(tenant_id, id)` foreign keys, append-only `audit_logs`, and server-side collector permission checks.
- **Access Mode:** `PAYMENTS_ENABLED=false` — every registered ISP gets full active access immediately (Razorpay integration stays optional for later).

## 1. Clone Repo on the GCP VM
```bash
git clone https://github.com/officialnammedia-rgb/crm-api.git ~/crm-api
cd ~/crm-api/backend
```

## 2. Generate Fresh Secrets & Create `backend/.env`
```bash
cp .env.example .env
# Generate fresh secrets directly on the VM (never paste them in chat or git!):
cat <<EOF > .env
API_DOMAIN=crm-api.namankumar.dev
ACME_EMAIL=ceo.namxdigtal@gmail.com

POSTGRES_DB=isp_crm
POSTGRES_USER=crm_admin
POSTGRES_PASSWORD=$(openssl rand -base64 32 | tr -d '=+/' | cut -c1-32)

API_DB_USER=api_user
API_DB_PASSWORD=$(openssl rand -base64 32 | tr -d '=+/' | cut -c1-32)

JWT_SECRET=$(openssl rand -hex 32)
JWT_EXPIRES_IN=24h
OTP_HMAC_SECRET=$(openssl rand -hex 32)

SUPER_ADMIN_PHONE=8810541185
PLATFORM_NAME=Next 19
CORS_ORIGINS=https://crm-api.namankumar.dev

PAYMENTS_ENABLED=false

# Switch to false once MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are filled in!
OTP_SANDBOX_MODE=true
SMS_PROVIDER=msg91
MSG91_AUTH_KEY=
MSG91_TEMPLATE_ID=
EOF
chmod 600 .env
```

> Confirm Cloudflare DNS `crm-api.namankumar.dev` has an `A` record pointing to your GCP Static IP with **Proxy OFF (DNS only / gray cloud)** before deploying.

## 3. Single-Command Deploy / Update
```bash
chmod +x deploy.sh db/02-app-role.sh && ./deploy.sh
```
For future updates:
```bash
cd ~/crm-api && git pull && cd backend && ./deploy.sh
```

## 4. Verify Live HTTPS, Security & Tenant Isolation
```bash
# 1. Public HTTPS health check (verifies Caddy SSL + API + Postgres + non-superuser RLS role):
curl -i https://crm-api.namankumar.dev/health

# 2. Confirm all 3 containers are running:
docker compose ps

# 3. Confirm Postgres port 5432 is NOT exposed publicly:
ss -tlnp | grep 5432 || echo "OK: 5432 is not exposed on host"

# 4. Confirm api_user is NOT superuser and does NOT bypass RLS:
docker compose exec postgres psql -U crm_admin -d isp_crm \
  -c "SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'api_user';"

# 5. Live RLS isolation proof (must return 0 rows with empty/other tenant_id!):
docker compose exec postgres psql -U api_user -d isp_crm \
  -c "BEGIN; SELECT set_config('app.role','admin',true); SELECT set_config('app.tenant_id','00000000-0000-0000-0000-000000000001',true); SELECT count(*) AS leaked_customers FROM public.customers; ROLLBACK;"

# 6. Tail logs:
docker compose logs -f api caddy
```

## 5. Mobile App Production URL
`src/config/api.ts` defaults to `https://crm-api.namankumar.dev` (override with root `.env`: `EXPO_PUBLIC_API_URL=https://crm-api.namankumar.dev`).
Production builds block non-`https://` URLs automatically.
