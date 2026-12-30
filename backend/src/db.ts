import pg from 'pg';
import { config } from './config.js';

// Keep PostgreSQL DATE (OID 1082) columns as raw 'YYYY-MM-DD' strings
// instead of JS Date objects (prevents String(date).slice(0,10) -> "Wed Dec 30").
pg.types.setTypeParser(1082, (val: string) => val);

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export interface DbScope {
  role: 'superadmin' | 'admin' | 'collector' | 'system';
  tenantId?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Runs a callback inside a PostgreSQL transaction with transaction-local
 * app.tenant_id and app.role set — enforcing strict Row-Level Security (RLS).
 * Fail-closed: tenant-scoped roles MUST supply a valid tenant UUID.
 */
export async function withScope<T>(
  scope: DbScope,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  if ((scope.role === 'admin' || scope.role === 'collector') && !isValidUuid(scope.tenantId)) {
    throw new Error('SECURITY_ERROR: tenantId UUID is required for tenant-scoped query');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.role', $1, true)`, [scope.role]);
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [
      scope.tenantId || '',
    ]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function pingDatabase(): Promise<boolean> {
  try {
    const res = await pool.query('SELECT 1 AS ok');
    return res.rows[0]?.ok === 1;
  } catch {
    return false;
  }
}

/**
 * Startup security self-check: warns/aborts in production if the API is
 * accidentally connected as a PostgreSQL superuser or BYPASSRLS role.
 */
export async function verifyNonSuperuserRole(): Promise<{
  role: string;
  isSuper: boolean;
  bypassRls: boolean;
}> {
  const res = await pool.query(
    `SELECT current_user AS role, r.rolsuper AS is_super, r.rolbypassrls AS bypass_rls
     FROM pg_roles r WHERE r.rolname = current_user`
  );
  const row = res.rows[0];
  return {
    role: String(row?.role ?? 'unknown'),
    isSuper: Boolean(row?.is_super),
    bypassRls: Boolean(row?.bypass_rls),
  };
}
