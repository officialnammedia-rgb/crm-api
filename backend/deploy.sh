#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -f ".env" ]; then
  echo "ERROR: .env not found in $(pwd). Copy .env.example to .env and fill in secrets first."
  exit 1
fi

API_DOMAIN="$(grep -E '^API_DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" | tr -d '\r')"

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

echo ">> Container status:"
docker compose ps

echo ">> Checking public HTTPS endpoint: https://${API_DOMAIN}/health"
curl -fsS --max-time 10 "https://${API_DOMAIN}/health" && echo "" || echo "NOTE: HTTPS check pending DNS/SSL propagation — re-run curl in ~30s."
