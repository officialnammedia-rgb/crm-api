import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import pg from 'pg';
import { z } from 'zod';
import { config } from './config.js';
import {
  isValidUuid,
  pingDatabase,
  pool,
  verifyNonSuperuserRole,
  withScope,
} from './db.js';
import {
  AuthTokenPayload,
  derivePrefix,
  dispatchEmailOtp,
  dispatchSmsOtp,
  generateOtp6,
  hashOtp,
  isValidEmail,
  maskEmail,
  maskPhone,
  normalizeEmail,
  normalizePhone10,
  safeEqualHex,
  signJwt,
  verifyJwt,
  verifyRazorpaySignature,
} from './security.js';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthTokenPayload;
    rawBody?: Buffer;
  }
}

const DEFAULT_COLLECTOR_PERMISSIONS: Record<string, boolean> = {
  collect_offline: true,
  collect_online: true,
  record_advance: true,
  add_customer: false,
  edit_customer: false,
  manage_followups: true,
  undo_payment: false,
  view_all_customers: false,
  view_revenue: false,
};

function getTermDays(months: number): number {
  if (months === 3) return 90;
  if (months === 6) return 180;
  if (months === 12) return 365;
  return 30;
}

function addDaysISO(baseISO: string, days: number): string {
  const base = new Date(`${baseISO.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    const now = new Date();
    now.setUTCDate(now.getUTCDate() + days);
    return now.toISOString().slice(0, 10);
  }
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function addMonthsISO(baseISO: string, months: number): string {
  const m = String(baseISO || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  const [y, mo, d] = m
    ? [Number(m[1]), Number(m[2]) - 1, Number(m[3])]
    : todayISO().split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)));
  const totalMonths = y * 12 + mo + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(d, lastDay);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

function todayISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatBillingCycle(): string {
  return new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    year: 'numeric',
  });
}

function computeTaxForAmount(
  amount: number,
  tenant: {
    gst_enabled: boolean;
    tax_label: string;
    tax_rate: number | string;
    tax_inclusive: boolean;
  }
) {
  const rate = Number(tenant.tax_rate || 0);
  if (!tenant.gst_enabled || rate <= 0) {
    return {
      taxLabel: null as string | null,
      taxRate: null as number | null,
      taxAmount: null as number | null,
      taxInclusive: null as boolean | null,
      finalAmount: Math.round(amount),
    };
  }
  if (tenant.tax_inclusive) {
    return {
      taxLabel: tenant.tax_label || 'GST',
      taxRate: rate,
      taxAmount: Math.round((amount * rate) / (100 + rate)),
      taxInclusive: true,
      finalAmount: Math.round(amount),
    };
  }
  const taxAmount = Math.round((amount * rate) / 100);
  return {
    taxLabel: tenant.tax_label || 'GST',
    taxRate: rate,
    taxAmount,
    taxInclusive: false,
    finalAmount: Math.round(amount + taxAmount),
  };
}

const app = Fastify({
  logger: {
    level: config.env === 'production' ? 'info' : 'debug',
    redact: [
      'req.headers.authorization',
      'body.otp',
      'body.code',
      'body.otpCode',
      'body.razorpay_signature',
    ],
  },
  trustProxy: true, // Behind Caddy reverse proxy
  bodyLimit: 1024 * 1024 * 2, // 2 MB max (supports compressed logo data URI)
});

// Capture raw body for Razorpay HMAC webhook signature verification
app.addContentTypeParser(
  'application/json',
  { parseAs: 'buffer' },
  (req, body, done) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
    req.rawBody = buf;
    try {
      const parsed = buf.length ? JSON.parse(buf.toString('utf8')) : {};
      done(null, parsed);
    } catch (err) {
      done(err as Error, undefined);
    }
  }
);

await app.register(helmet, {
  contentSecurityPolicy: false,
  hsts: { maxAge: 31536000, includeSubDomains: true },
});

await app.register(cors, {
  origin: (origin, cb) => {
    // Allow native mobile apps (no Origin header) & explicitly configured web origins
    if (!origin) return cb(null, true);
    if (config.corsOrigins.includes(origin)) {
      return cb(null, true);
    }
    if (config.env !== 'production' && config.corsOrigins.includes('*')) {
      return cb(null, true);
    }
    return cb(null, false);
  },
  credentials: true,
});

app.setErrorHandler((err, _req, reply) => {
  const mapped = dbErrStatus(err);
  if (mapped.code === 500) {
    app.log.error(err);
  }
  const statusCode =
    typeof (err as any)?.statusCode === 'number' && (err as any).statusCode < 500
      ? (err as any).statusCode
      : mapped.code;
  const message =
    statusCode < 500 && mapped.code === 500
      ? (err as Error)?.message || 'Request error'
      : mapped.msg;
  if (!reply.sent) {
    reply.code(statusCode).send({ error: message });
  }
});

await app.register(rateLimit, {
  max: 120,
  timeWindow: '1 minute',
});

// Auth middleware helpers
async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return reply.code(401).send({ error: 'Missing bearer token' });
  }
  try {
    const token = header.slice('Bearer '.length).trim();
    req.auth = verifyJwt(token);
  } catch {
    return reply.code(401).send({ error: 'Invalid or expired token' });
  }
}

async function requireSuperAdmin(req: FastifyRequest, reply: FastifyReply) {
  await requireAuth(req, reply);
  if (reply.sent) return;
  if (req.auth?.app_role !== 'superadmin') {
    return reply.code(403).send({ error: 'Super admin access required' });
  }
}

async function requireTenantMember(req: FastifyRequest, reply: FastifyReply) {
  await requireAuth(req, reply);
  if (reply.sent) return;
  if (
    !req.auth?.tenant_id ||
    !isValidUuid(req.auth.tenant_id) ||
    (req.auth.app_role !== 'admin' && req.auth.app_role !== 'collector')
  ) {
    return reply.code(403).send({ error: 'Valid tenant scope required' });
  }
}

async function requireTenantOwner(req: FastifyRequest, reply: FastifyReply) {
  await requireTenantMember(req, reply);
  if (reply.sent) return;
  if (req.auth?.app_role !== 'admin') {
    return reply.code(403).send({ error: 'ISP owner access required' });
  }
}

export interface BillingState {
  mode: 'active' | 'grace_readonly' | 'locked';
  renewalDate: string | null;
  daysPastDue: number;
  graceDaysLeft: number;
  daysUntilRenewal: number;
}

function computeBillingState(tenant: {
  status?: string;
  renewal_date?: string | Date | null;
}): BillingState {
  if (tenant.status === 'suspended') {
    return {
      mode: 'locked',
      renewalDate: tenant.renewal_date ? String(tenant.renewal_date).slice(0, 10) : null,
      daysPastDue: 0,
      graceDaysLeft: 0,
      daysUntilRenewal: 0,
    };
  }
  if (!tenant.renewal_date) {
    return {
      mode: 'active',
      renewalDate: null,
      daysPastDue: 0,
      graceDaysLeft: config.graceDays,
      daysUntilRenewal: 30,
    };
  }
  const renewalISO = String(tenant.renewal_date).slice(0, 10);
  const today = new Date(`${todayISO()}T00:00:00Z`);
  const renewal = new Date(`${renewalISO}T00:00:00Z`);
  if (Number.isNaN(renewal.getTime())) {
    return {
      mode: 'active',
      renewalDate: renewalISO,
      daysPastDue: 0,
      graceDaysLeft: config.graceDays,
      daysUntilRenewal: 30,
    };
  }
  const diffDays = Math.round((today.getTime() - renewal.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0 && tenant.status !== 'past_due') {
    return {
      mode: 'active',
      renewalDate: renewalISO,
      daysPastDue: 0,
      graceDaysLeft: config.graceDays,
      daysUntilRenewal: Math.abs(diffDays),
    };
  }
  if (diffDays <= config.graceDays) {
    const overdue = Math.max(0, diffDays);
    return {
      mode: 'grace_readonly',
      renewalDate: renewalISO,
      daysPastDue: overdue,
      graceDaysLeft: Math.max(0, config.graceDays - overdue),
      daysUntilRenewal: 0,
    };
  }
  return {
    mode: 'locked',
    renewalDate: renewalISO,
    daysPastDue: diffDays,
    graceDaysLeft: 0,
    daysUntilRenewal: 0,
  };
}

function getPlanAmount(months: 1 | 3 | 6 | 12): number {
  return config.planPrices[months] ?? months * config.standardMonthlyPrice;
}

async function getPlatformBillingInfo(client?: pg.PoolClient) {
  let dbRow: any = null;
  if (client) {
    try {
      const r = await client.query(`SELECT * FROM public.platform_settings WHERE id = 1`);
      dbRow = r.rows[0] || null;
    } catch {
      dbRow = null;
    }
  }
  return {
    platformName: dbRow?.platform_name || config.platformName,
    upiId: dbRow?.upi_id || config.platformUpiId,
    payeeName: dbRow?.upi_payee_name || config.platformUpiPayee || config.platformName,
    whatsapp: dbRow?.whatsapp_number || config.platformWhatsapp || config.superAdminPhone,
    monthlyPrice: config.standardMonthlyPrice,
    planPrices: config.planPrices,
    graceDays: config.graceDays,
  };
}

function denyIfReadOnly(
  actor: { billing?: BillingState },
  reply: FastifyReply
): boolean {
  if (actor.billing?.mode === 'grace_readonly') {
    reply.code(402).send({
      error: `Subscription expired — Read-only mode. Renew within ${actor.billing.graceDaysLeft} day(s) to continue updating records. Your data is safe.`,
      billingMode: 'grace_readonly',
    });
    return true;
  }
  return false;
}

/**
 * Loads live tenant status + collector permissions inside an RLS-scoped transaction.
 * Never trusts stale JWT permissions or suspended/expired workspaces.
 */
async function loadActiveActor(
  client: pg.PoolClient,
  auth: AuthTokenPayload
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  tenant?: any;
  billing?: BillingState;
  collector?: {
    id: string;
    name: string;
    code?: string;
    areaIds: string[];
    permissions: Record<string, boolean>;
  } | null;
}> {
  const tRes = await client.query(`SELECT * FROM public.tenants WHERE id = $1`, [
    auth.tenant_id,
  ]);
  const tenant = tRes.rows[0];
  if (!tenant) {
    return { ok: false, statusCode: 404, error: 'ISP workspace not found' };
  }
  const billing = computeBillingState(tenant);
  if (tenant.status === 'suspended' || billing.mode === 'locked') {
    return {
      ok: false,
      statusCode: 403,
      error:
        tenant.status === 'suspended'
          ? 'ISP workspace is suspended. Contact support to reactivate — your data is safe.'
          : 'Subscription expired over 7 days ago. Renew via UPI to reactivate — your data is safe.',
    };
  }
  if (auth.app_role === 'admin') {
    return { ok: true, tenant, billing, collector: null };
  }
  if (!auth.collector_id || !isValidUuid(auth.collector_id)) {
    return { ok: false, statusCode: 403, error: 'Invalid collector identity' };
  }
  const cRes = await client.query(
    `SELECT id, name, code, area_ids, permissions, active FROM public.collectors WHERE id = $1`,
    [auth.collector_id]
  );
  const col = cRes.rows[0];
  if (!col || !col.active) {
    return { ok: false, statusCode: 403, error: 'Collector account is disabled' };
  }
  return {
    ok: true,
    tenant,
    billing,
    collector: {
      id: col.id,
      name: col.name,
      code: col.code,
      areaIds: Array.isArray(col.area_ids) ? col.area_ids : [],
      permissions: { ...DEFAULT_COLLECTOR_PERMISSIONS, ...(col.permissions || {}) },
    },
  };
}

function actorCan(
  actor: { collector?: { permissions: Record<string, boolean> } | null },
  perm: string
): boolean {
  if (!actor.collector) return true; // Owner/admin has all permissions
  return Boolean(actor.collector.permissions[perm]);
}

function collectorCanAccessCustomer(
  actor: {
    collector?: {
      id: string;
      areaIds: string[];
      permissions: Record<string, boolean>;
    } | null;
  },
  customer: { collector_id?: string | null; area_id?: string | null }
): boolean {
  if (!actor.collector) return true;
  if (actor.collector.permissions.view_all_customers) return true;
  return (
    customer.collector_id === actor.collector.id ||
    (Boolean(customer.area_id) &&
      actor.collector.areaIds.includes(customer.area_id!))
  );
}

function actorDisplay(
  actor: { tenant?: any; collector?: { name: string; code?: string } | null } | null,
  auth: AuthTokenPayload | undefined
): string {
  if (actor?.collector) {
    return actor.collector.code
      ? `${actor.collector.name} (${actor.collector.code})`
      : actor.collector.name;
  }
  if (auth?.app_role === 'admin' && actor?.tenant?.owner_name) {
    return `${actor.tenant.owner_name} (Owner)`;
  }
  if (auth?.app_role === 'superadmin') {
    return `${config.platformName} Super Admin`;
  }
  return auth ? maskPhone(auth.email || auth.phone) : 'System';
}

async function writeAudit(
  client: pg.PoolClient,
  tenantId: string | null,
  auth: AuthTokenPayload | undefined,
  event: string,
  actorOverride?: string,
  roleOverride?: string
) {
  await client.query(
    `INSERT INTO public.audit_logs (tenant_id, actor, role, event) VALUES ($1, $2, $3, $4)`,
    [
      tenantId,
      actorOverride ?? (auth ? maskPhone(auth.email || auth.phone) : 'System'),
      roleOverride ?? (auth?.app_role ?? 'system'),
      event,
    ]
  );
}

function dbErrStatus(err: any): { code: number; msg: string } {
  const pgCode = err?.code as string | undefined;
  if (pgCode === '23505') return { code: 409, msg: 'Record already exists (duplicate value).' };
  if (pgCode === '23503') return { code: 400, msg: 'Invalid reference (cross-tenant or missing record).' };
  if (pgCode === '22P02' || pgCode === '22007') return { code: 400, msg: 'Invalid identifier or date/value format.' };
  if (pgCode === '23514') return { code: 400, msg: 'Value violates database constraint.' };
  return { code: 500, msg: 'Internal server error' };
}

// ============================================================================
// 1. PUBLIC HEALTH CHECK (verifies API + Postgres + active RLS enforcement)
// ============================================================================
app.get('/health', async (_req, reply) => {
  const dbOk = await pingDatabase();
  let rlsEnforced = false;
  if (dbOk) {
    try {
      const roleInfo = await verifyNonSuperuserRole();
      rlsEnforced = !roleInfo.isSuper && !roleInfo.bypassRls;
    } catch {
      rlsEnforced = false;
    }
  }
  const ok = dbOk && (config.env !== 'production' || rlsEnforced);
  return reply.code(ok ? 200 : 503).send({
    status: ok ? 'ok' : 'degraded',
    service: 'isp-crm-api',
    db: dbOk ? 'connected' : 'unreachable',
    rlsEnforced,
    otpChannel: config.otpChannel,
    emailOtpConfigured: Boolean(config.resendApiKey),
    paymentsEnabled: config.paymentsEnabled,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// Helper: find account by EXACT normalized email (primary) or 10-digit phone
async function findAccountByIdentifier(identifier: string) {
  const isEmail = identifier.includes('@');
  if (isEmail) {
    const email = normalizeEmail(identifier);
    if (email === config.superAdminEmail) {
      return {
        role: 'superadmin' as const,
        sub: 'superadmin',
        email,
        phone: config.superAdminPhone,
        label: `${config.platformName} Super Admin`,
      };
    }

    return withScope({ role: 'system' }, async (client) => {
      const tenantRes = await client.query(
        `SELECT id, business_name, status, owner_phone, owner_email
         FROM public.tenants
         WHERE lower(owner_email) = $1
         LIMIT 1`,
        [email]
      );
      if (tenantRes.rows[0]) {
        return {
          role: 'admin' as const,
          sub: tenantRes.rows[0].id as string,
          tenantId: tenantRes.rows[0].id as string,
          tenantStatus: tenantRes.rows[0].status as string,
          email,
          phone: normalizePhone10(String(tenantRes.rows[0].owner_phone || '')),
          label: `${tenantRes.rows[0].business_name} (Owner)`,
        };
      }

      const colRes = await client.query(
        `SELECT c.id, c.tenant_id, c.name, c.active, c.phone, c.email,
                t.business_name, t.status AS tenant_status
         FROM public.collectors c
         JOIN public.tenants t ON t.id = c.tenant_id
         WHERE lower(c.email) = $1
         LIMIT 1`,
        [email]
      );
      if (colRes.rows[0]) {
        return {
          role: 'collector' as const,
          sub: colRes.rows[0].id as string,
          tenantId: colRes.rows[0].tenant_id as string,
          collectorId: colRes.rows[0].id as string,
          collectorActive: Boolean(colRes.rows[0].active),
          tenantStatus: colRes.rows[0].tenant_status as string,
          email,
          phone: normalizePhone10(String(colRes.rows[0].phone || '')),
          label: `${colRes.rows[0].name} (${colRes.rows[0].business_name})`,
        };
      }
      return null;
    });
  }

  const phone10 = normalizePhone10(identifier);
  if (phone10 === config.superAdminPhone) {
    return {
      role: 'superadmin' as const,
      sub: 'superadmin',
      email: config.superAdminEmail,
      phone: phone10,
      label: `${config.platformName} Super Admin`,
    };
  }

  return withScope({ role: 'system' }, async (client) => {
    const tenantRes = await client.query(
      `SELECT id, business_name, status, owner_phone, owner_email
       FROM public.tenants
       WHERE right(regexp_replace(owner_phone, '[^0-9]', '', 'g'), 10) = $1
       LIMIT 1`,
      [phone10]
    );
    if (tenantRes.rows[0]) {
      return {
        role: 'admin' as const,
        sub: tenantRes.rows[0].id as string,
        tenantId: tenantRes.rows[0].id as string,
        tenantStatus: tenantRes.rows[0].status as string,
        email: String(tenantRes.rows[0].owner_email || ''),
        phone: phone10,
        label: `${tenantRes.rows[0].business_name} (Owner)`,
      };
    }

    const colRes = await client.query(
      `SELECT c.id, c.tenant_id, c.name, c.active, c.phone, c.email,
              t.business_name, t.status AS tenant_status
       FROM public.collectors c
       JOIN public.tenants t ON t.id = c.tenant_id
       WHERE right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = $1
       LIMIT 1`,
      [phone10]
    );
    if (colRes.rows[0]) {
      return {
        role: 'collector' as const,
        sub: colRes.rows[0].id as string,
        tenantId: colRes.rows[0].tenant_id as string,
        collectorId: colRes.rows[0].id as string,
        collectorActive: Boolean(colRes.rows[0].active),
        tenantStatus: colRes.rows[0].tenant_status as string,
        email: String(colRes.rows[0].email || ''),
        phone: phone10,
        label: `${colRes.rows[0].name} (${colRes.rows[0].business_name})`,
      };
    }
    return null;
  });
}

// ============================================================================
// 1B. PUBLIC LEGAL & ACCOUNT DELETION PAGES (Required for Play Store / App Store)
// ============================================================================
function legalPageHtml(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${title} — ${config.platformName}</title>
    <style>
      body{margin:0;padding:40px 20px;background:#09090b;color:#e4e4e7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.65;}
      main{max-width:680px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:18px;padding:32px;}
      h1{margin:0 0 8px;color:#fff;font-size:26px;letter-spacing:-0.4px;}
      h2{margin:24px 0 8px;color:#fff;font-size:17px;}
      p,li{color:#a1a1aa;font-size:14.5px;}
      a{color:#38bdf8;text-decoration:none;}
      .meta{font-size:12.5px;color:#71717a;margin-bottom:20px;}
    </style>
  </head>
  <body><main>${bodyHtml}</main></body>
</html>`;
}

app.get('/privacy', async (_req, reply) => {
  return reply.type('text/html; charset=utf-8').send(
    legalPageHtml(
      'Privacy Policy',
      `<h1>Privacy Policy</h1>
       <p class="meta">${config.platformName} ISP CRM &amp; Billing · Last updated December 2026</p>
       <h2>1. Data We Process</h2>
       <p>We store business profile details, broadband plans, service zones, collector profiles, subscriber billing records, payment receipts, and security audit logs strictly inside an isolated PostgreSQL workspace for each registered ISP.</p>
       <h2>2. Multi-Tenant Data Isolation</h2>
       <p>Every ISP workspace is isolated using PostgreSQL Row-Level Security (RLS) enforced at the database engine layer. No ISP can access another ISP's subscribers, bills, or collector data. Field collectors can only view subscribers in their assigned zones.</p>
       <h2>3. Authentication &amp; Storage</h2>
       <p>Sign-in uses passwordless one-time verification codes (OTP) delivered via encrypted email. Session tokens are stored securely using iOS Keychain / Android Keystore.</p>
       <h2>4. Contact &amp; Deletion Requests</h2>
       <p>For privacy inquiries or workspace deletion, contact <a href="mailto:${config.superAdminEmail}">${config.superAdminEmail}</a> or visit <a href="/account-deletion">/account-deletion</a>.</p>`
    )
  );
});

app.get('/terms', async (_req, reply) => {
  return reply.type('text/html; charset=utf-8').send(
    legalPageHtml(
      'Terms of Service',
      `<h1>Terms of Service</h1>
       <p class="meta">${config.platformName} ISP CRM &amp; Billing · Last updated December 2026</p>
       <h2>1. Service Scope</h2>
       <p>${config.platformName} provides white-label billing, customer management, receipt generation, and field collector tracking software for Internet Service Providers (ISPs).</p>
       <h2>2. Subscription, Billing &amp; 7-Day Grace Period</h2>
       <ul>
         <li>Standard plan pricing starts at <strong>₹${config.planPrices[1]}/month</strong> flat introductory rate — with multi-month discounts: <strong>3 Months ₹${config.planPrices[3].toLocaleString('en-IN')}</strong> (~10% off), <strong>6 Months ₹${config.planPrices[6].toLocaleString('en-IN')}</strong> (~15% off), and <strong>12 Months ₹${config.planPrices[12].toLocaleString('en-IN')}</strong> (20% off).</li>
         <li>If a subscription passes its renewal date, the workspace enters a <strong>7-day read-only grace period</strong>. During this window, you and your collectors can still view customers and past bills, but cannot create, update, or mark payments.</li>
         <li>If still unpaid after 7 days, the workspace is locked until renewed. <strong>We do not delete your data immediately</strong> — records remain safely archived for at least 90 days so you can reactivate anytime without losing history.</li>
       </ul>
       <h2>3. Data Ownership &amp; Acceptable Use</h2>
       <p>Each ISP retains full ownership of its subscriber records, plans, and invoices. ISP owners are responsible for managing collector permissions, ensuring accurate GST/tax settings, and obtaining customer consent for billing messages.</p>
       <h2>4. Refunds &amp; Cancellation</h2>
       <p>You may stop renewing at any time with zero cancellation penalties. Because access is provisioned immediately per prepaid period, completed billing periods are generally non-refundable except in cases of verified billing error or extended platform outage.</p>
       <h2>5. Support</h2>
       <p>Contact <a href="mailto:${config.superAdminEmail}">${config.superAdminEmail}</a> for billing, reactivation, or technical support.</p>`
    )
  );
});

app.get('/account-deletion', async (_req, reply) => {
  return reply.type('text/html; charset=utf-8').send(
    legalPageHtml(
      'Account & Data Deletion',
      `<h1>Account &amp; Data Deletion</h1>
       <p class="meta">${config.platformName} ISP CRM &amp; Billing</p>
       <p>ISP owners may request permanent deletion of their workspace and all associated subscriber, bill, collector, and payment records at any time.</p>
       <h2>How to Request Deletion</h2>
       <ol>
         <li>Send an email from your registered owner email address to <a href="mailto:${config.superAdminEmail}">${config.superAdminEmail}</a> with the subject <strong>"Delete ISP Workspace"</strong>.</li>
         <li>Include your ISP business name to confirm ownership.</li>
         <li>We verify the request and permanently purge all workspace data within 7 business days.</li>
       </ol>
       <p>Field collectors who wish to be removed should ask their ISP owner to deactivate or delete their collector account.</p>`
    )
  );
});

// ============================================================================
// 2. OTP-ONLY AUTHENTICATION (Resend Email OTP primary + Free-Access Signup)
// ============================================================================
app.post(
  '/v1/auth/otp/request',
  { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
  async (req, reply) => {
    const body = z
      .object({
        email: z.string().max(160).optional(),
        phone: z.string().max(24).optional(),
        purpose: z.enum(['login', 'register']).default('login'),
      })
      .safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid request payload' });
    }

    const rawEmail = body.data.email?.trim() || '';
    const rawPhone = body.data.phone?.trim() || '';
    const useEmail = rawEmail.length > 0;

    let identifier = '';
    if (useEmail) {
      if (!isValidEmail(rawEmail)) {
        return reply.code(400).send({ error: 'Enter a valid email address' });
      }
      identifier = normalizeEmail(rawEmail);
    } else {
      const phone10 = normalizePhone10(rawPhone);
      if (phone10.length !== 10) {
        return reply.code(400).send({ error: 'Enter a valid email address or 10-digit mobile number' });
      }
      identifier = phone10;
    }

    const state = await withScope({ role: 'system' }, async (client) => {
      const lockRes = await client.query(
        `SELECT locked_until FROM public.otp_lockouts WHERE phone = $1`,
        [identifier]
      );
      if (
        lockRes.rows[0] &&
        new Date(lockRes.rows[0].locked_until).getTime() > Date.now()
      ) {
        const wait = Math.ceil(
          (new Date(lockRes.rows[0].locked_until).getTime() - Date.now()) / 1000
        );
        return { blocked: 429, error: `Too many failed attempts. Try again in ${wait}s.` };
      }

      const recent = await client.query(
        `SELECT resend_available_at FROM public.otp_challenges
         WHERE phone = $1 AND purpose = $2 AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1`,
        [identifier, body.data.purpose]
      );
      if (
        recent.rows[0] &&
        new Date(recent.rows[0].resend_available_at).getTime() > Date.now()
      ) {
        const wait = Math.ceil(
          (new Date(recent.rows[0].resend_available_at).getTime() - Date.now()) / 1000
        );
        return {
          blocked: 429,
          error: `Please wait ${wait}s before requesting another OTP.`,
          cooldownSeconds: wait,
        };
      }
      return { blocked: 0 };
    });

    if (state.blocked) {
      return reply.code(state.blocked).send({
        error: state.error,
        cooldownSeconds: state.cooldownSeconds,
      });
    }

    const account = await findAccountByIdentifier(identifier);
    if (body.data.purpose === 'login') {
      if (!account) {
        return reply.code(404).send({
          error: useEmail
            ? 'No account found for this email address.'
            : 'No account found for this mobile number.',
        });
      }
      if (account.role !== 'superadmin' && account.tenantStatus === 'suspended') {
        return reply
          .code(403)
          .send({ error: 'This ISP workspace is suspended.' });
      }
      if (account.role === 'collector' && !account.collectorActive) {
        return reply.code(403).send({ error: 'Collector account is disabled.' });
      }
    } else if (account) {
      return reply.code(409).send({
        error: useEmail
          ? 'This email is already registered. Sign in with OTP.'
          : 'This phone is already registered. Sign in with OTP.',
      });
    }

    const code = generateOtp6();
    const otpHash = hashOtp(identifier, body.data.purpose, code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const resendAt = new Date(Date.now() + 30 * 1000);

    await withScope({ role: 'system' }, async (client) => {
      await client.query(
        `INSERT INTO public.otp_challenges (phone, purpose, otp_hash, expires_at, resend_available_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [identifier, body.data.purpose, otpHash, expiresAt, resendAt]
      );
      await client.query(
        `DELETE FROM public.otp_challenges WHERE expires_at < now() - interval '1 day'`
      );
    });

    if (useEmail) {
      const emailRes = await dispatchEmailOtp(identifier, code, body.data.purpose);
      if (!emailRes.delivered && !config.otpSandboxMode) {
        req.log.error({ provider: 'resend', detail: emailRes.error }, 'Email OTP delivery failed');
        return reply.code(503).send({
          error: 'Could not send verification email right now. Check Resend config.',
        });
      }
      return reply.send({
        ok: true,
        channel: 'email',
        maskedTarget: maskEmail(identifier),
        cooldownSeconds: 30,
        rolePreview: account?.label,
        ...(config.otpSandboxMode && !emailRes.delivered ? { sandboxOtp: code } : {}),
      });
    }

    const sms = await dispatchSmsOtp(identifier, code);
    if (!sms.delivered && !config.otpSandboxMode) {
      return reply.code(503).send({
        error: 'SMS OTP is not configured. Sign in with your email address instead.',
      });
    }

    return reply.send({
      ok: true,
      channel: 'sms',
      maskedTarget: maskPhone(identifier),
      cooldownSeconds: 30,
      rolePreview: account?.label,
      ...(config.otpSandboxMode ? { sandboxOtp: code } : {}),
    });
  }
);

app.post(
  '/v1/auth/otp/verify',
  { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
  async (req, reply) => {
    const body = z
      .object({
        email: z.string().max(160).optional(),
        phone: z.string().max(24).optional(),
        code: z.string().regex(/^\d{6}$/),
      })
      .safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Enter a valid email/phone and 6-digit OTP' });
    }

    const rawEmail = body.data.email?.trim() || '';
    const rawPhone = body.data.phone?.trim() || '';
    const identifier = rawEmail
      ? normalizeEmail(rawEmail)
      : normalizePhone10(rawPhone);
    if (!identifier) {
      return reply.code(400).send({ error: 'Email or phone is required' });
    }

    const check = await withScope({ role: 'system' }, async (client) => {
      const lockRes = await client.query(
        `SELECT locked_until FROM public.otp_lockouts WHERE phone = $1`,
        [identifier]
      );
      if (
        lockRes.rows[0] &&
        new Date(lockRes.rows[0].locked_until).getTime() > Date.now()
      ) {
        return { ok: false, code: 429, error: 'Temporarily locked. Try again shortly.' };
      }

      const chalRes = await client.query(
        `SELECT * FROM public.otp_challenges
         WHERE phone = $1 AND purpose = 'login' AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [identifier]
      );
      const chal = chalRes.rows[0];
      if (!chal) return { ok: false, code: 400, error: 'Request an OTP first.' };
      if (new Date(chal.expires_at).getTime() < Date.now()) {
        return { ok: false, code: 400, error: 'OTP expired. Request a new one.' };
      }

      const candidate = hashOtp(identifier, 'login', body.data.code);
      if (!safeEqualHex(candidate, chal.otp_hash)) {
        const nextAttempts = Number(chal.attempts) + 1;
        await client.query(
          `UPDATE public.otp_challenges SET attempts = $1 WHERE id = $2`,
          [nextAttempts, chal.id]
        );
        if (nextAttempts >= Number(chal.max_attempts)) {
          await client.query(
            `INSERT INTO public.otp_lockouts (phone, locked_until)
             VALUES ($1, $2)
             ON CONFLICT (phone) DO UPDATE SET locked_until = EXCLUDED.locked_until`,
            [identifier, new Date(Date.now() + 2 * 60 * 1000)]
          );
          return {
            ok: false,
            code: 429,
            error: 'Too many invalid attempts. Locked for 2 minutes.',
          };
        }
        return {
          ok: false,
          code: 401,
          error: `Incorrect OTP. ${Number(chal.max_attempts) - nextAttempts} attempts left.`,
        };
      }

      await client.query(
        `UPDATE public.otp_challenges SET consumed_at = now() WHERE id = $1`,
        [chal.id]
      );
      return { ok: true };
    });

    if (!check.ok) {
      return reply.code(check.code || 400).send({ error: check.error });
    }

    const account = await findAccountByIdentifier(identifier);
    if (!account) return reply.code(404).send({ error: 'Account not found.' });
    if (account.role !== 'superadmin' && account.tenantStatus === 'suspended') {
      return reply.code(403).send({ error: 'ISP workspace is suspended.' });
    }
    if (account.role === 'collector' && !account.collectorActive) {
      return reply.code(403).send({ error: 'Collector account is disabled.' });
    }

    const actorLabel =
      account.role === 'collector' || account.role === 'admin' || account.role === 'superadmin'
        ? account.label
        : identifier.includes('@')
        ? maskEmail(identifier)
        : maskPhone(identifier);
    const token = signJwt({
      sub: account.sub,
      phone: account.phone || identifier,
      email: account.email || undefined,
      app_role: account.role,
      tenant_id: account.role === 'superadmin' ? undefined : account.tenantId,
      collector_id: account.role === 'collector' ? account.collectorId : undefined,
    });

    await withScope(
      {
        role: account.role,
        tenantId: account.role === 'superadmin' ? undefined : account.tenantId,
      },
      async (client) => {
        await writeAudit(
          client,
          account.role === 'superadmin' ? null : account.tenantId ?? null,
          undefined,
          `Signed in via verified ${identifier.includes('@') ? 'Email ' : ''}OTP`,
          actorLabel,
          account.role
        );
      }
    );

    return reply.send({
      ok: true,
      token,
      session: {
        authenticated: true,
        phone: account.phone || '',
        email: account.email || '',
        role: account.role,
        tenantId: account.role === 'superadmin' ? undefined : account.tenantId,
        collectorId: account.role === 'collector' ? account.collectorId : undefined,
        signedInAt: new Date().toISOString(),
      },
    });
  }
);

app.post(
  '/v1/auth/register',
  { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
  async (req, reply) => {
  const schema = z.object({
    businessName: z.string().min(2).max(100),
    tagline: z.string().max(120).optional(),
    logoUri: z.string().max(500000).optional(),
    brandColor: z.string().max(16).default('#1E3A5F'),
    ownerName: z.string().min(2).max(100),
    ownerEmail: z.string().email().max(160).optional(),
    ownerPhone: z.string().min(8).max(20),
    city: z.string().max(60).optional(),
    address: z.string().max(240).optional(),
    gstEnabled: z.boolean().default(false),
    gstin: z.string().max(24).optional(),
    upiId: z.string().max(80).optional(),
    mandateUpiHandle: z.string().max(80).optional(),
    otpCode: z.string().regex(/^\d{6}$/),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: 'Invalid registration details' });
  }
  const d = parsed.data;
  const phone10 = normalizePhone10(d.ownerPhone);
  const emailNorm = d.ownerEmail ? normalizeEmail(d.ownerEmail) : '';
  const otpIdentifier = emailNorm || phone10;
  if (phone10.length !== 10) {
    return reply.code(400).send({ error: 'Enter a valid 10-digit mobile number' });
  }

  // Verify no duplicate account by email or phone
  if (
    (emailNorm && (await findAccountByIdentifier(emailNorm))) ||
    (await findAccountByIdentifier(phone10))
  ) {
    return reply
      .code(409)
      .send({ error: 'This email or mobile number is already registered.' });
  }

  const prefix = derivePrefix(d.businessName, 'ISP');
  const mandateRef = `free_access_${Date.now().toString(36)}`;

  try {
    const result = await withScope({ role: 'system' }, async (client) => {
      const lockRes = await client.query(
        `SELECT locked_until FROM public.otp_lockouts WHERE phone = $1`,
        [otpIdentifier]
      );
      if (
        lockRes.rows[0] &&
        new Date(lockRes.rows[0].locked_until).getTime() > Date.now()
      ) {
        return { error: 'Temporarily locked. Try again shortly.', status: 429 };
      }

      const chalRes = await client.query(
        `SELECT * FROM public.otp_challenges
         WHERE phone = $1 AND purpose = 'register' AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [otpIdentifier]
      );
      const chal = chalRes.rows[0];
      if (!chal || new Date(chal.expires_at).getTime() < Date.now()) {
        return {
          error: 'OTP expired or missing. Request a new OTP.',
          status: 400,
        };
      }
      if (!safeEqualHex(hashOtp(otpIdentifier, 'register', d.otpCode), chal.otp_hash)) {
        const nextAttempts = Number(chal.attempts) + 1;
        await client.query(
          `UPDATE public.otp_challenges SET attempts = $1 WHERE id = $2`,
          [nextAttempts, chal.id]
        );
        if (nextAttempts >= Number(chal.max_attempts)) {
          await client.query(
            `INSERT INTO public.otp_lockouts (phone, locked_until)
             VALUES ($1, $2)
             ON CONFLICT (phone) DO UPDATE SET locked_until = EXCLUDED.locked_until`,
            [otpIdentifier, new Date(Date.now() + 2 * 60 * 1000)]
          );
          return {
            error: 'Too many invalid attempts. Locked for 2 minutes.',
            status: 429,
          };
        }
        return { error: 'Incorrect OTP code.', status: 401 };
      }

      await client.query(
        `UPDATE public.otp_challenges SET consumed_at = now() WHERE id = $1`,
        [chal.id]
      );

      // Payment gateway disabled right now: grant full active Standard Plan immediately!
      const tRes = await client.query(
        `INSERT INTO public.tenants (
           business_name, tagline, logo_url, brand_color, owner_name, owner_phone,
           owner_email, support_phone, support_email, city, address, gst_enabled,
           gstin, upi_id, upi_payee_name, bill_prefix, user_prefix, status,
           saas_monthly_fee, renewal_date
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'active',$18,current_date + 30)
         RETURNING *`,
        [
          d.businessName.trim(),
          d.tagline?.trim() || 'Broadband & Internet Services',
          d.logoUri || null,
          d.brandColor,
          d.ownerName.trim(),
          phone10,
          emailNorm,
          phone10,
          emailNorm,
          d.city?.trim() || '',
          d.address?.trim() || '',
          d.gstEnabled,
          d.gstin?.trim().toUpperCase() || '',
          d.upiId?.trim() || '',
          d.businessName.trim(),
          prefix,
          prefix.slice(0, 2) || 'ID',
          config.standardMonthlyPrice,
        ]
      );
      const tenant = tRes.rows[0];

      await client.query(
        `INSERT INTO public.mandates (
           tenant_id, mandate_id, provider, status, auth_amount, upi_handle,
           recurring_amount, trial_starts_at, trial_ends_at, next_debit_date, auto_debit_enabled
         ) VALUES ($1,$2,'manual_free_access','active',0,$3,$4,current_date,current_date + 30,current_date + 30,false)`,
        [
          tenant.id,
          mandateRef,
          d.mandateUpiHandle?.trim() || d.upiId?.trim() || null,
          config.standardMonthlyPrice,
        ]
      );

      await client.query(
        `INSERT INTO public.areas (tenant_id, name, code) VALUES ($1, 'Zone 1', 'Z1')`,
        [tenant.id]
      );
      await client.query(
        `INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES
         ($1, 'Basic 50', 50, 499, 30),
         ($1, 'Home 100', 100, 699, 30),
         ($1, 'Fiber 200', 200, 999, 30)`,
        [tenant.id]
      );
      await writeAudit(
        client,
        tenant.id,
        undefined,
        `Registered ISP "${tenant.business_name}" · Full Standard Plan unlocked`,
        emailNorm ? maskEmail(emailNorm) : maskPhone(phone10),
        'admin'
      );

      return { tenant };
    });

    if ('error' in result) {
      return reply.code(result.status || 400).send({ error: result.error });
    }

    const token = signJwt({
      sub: result.tenant.id,
      phone: phone10,
      email: emailNorm || undefined,
      app_role: 'admin',
      tenant_id: result.tenant.id,
    });

    return reply.code(201).send({
      ok: true,
      token,
      tenantId: result.tenant.id,
      mandateId: mandateRef,
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.get('/v1/auth/me', { preHandler: requireAuth }, async (req) => {
  return { ok: true, auth: req.auth };
});

// ============================================================================
// 3. TENANT-ISOLATED WORKSPACE READ (RLS + Collector Scope Enforced)
// ============================================================================
app.get('/v1/workspace', { preHandler: requireTenantMember }, async (req, reply) => {
  const { tenant_id, app_role } = req.auth!;
  return withScope({ role: app_role, tenantId: tenant_id }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) {
      return reply.code(actor.statusCode || 403).send({ error: actor.error });
    }

    const [mandate, areas, plans, collectors, customers, bills, payments, settlements, auditLogs] =
      await Promise.all([
        client.query(`SELECT * FROM public.mandates WHERE tenant_id = $1`, [tenant_id]),
        client.query(`SELECT * FROM public.areas ORDER BY created_at ASC`),
        client.query(`SELECT * FROM public.plans ORDER BY price ASC`),
        client.query(`SELECT * FROM public.collectors ORDER BY created_at ASC`),
        client.query(`SELECT * FROM public.customers ORDER BY created_at DESC`),
        client.query(`SELECT * FROM public.bills ORDER BY issued_at DESC LIMIT 300`),
        client.query(`SELECT * FROM public.payments ORDER BY timestamp DESC LIMIT 300`),
        client.query(`SELECT * FROM public.settlements ORDER BY timestamp DESC LIMIT 100`),
        client.query(`SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT 50`),
      ]);

    // Server-side scoping for collectors (don't even send unauthorized customer rows!)
    const scopedCustomers = actor.collector
      ? customers.rows.filter((c) => collectorCanAccessCustomer(actor, c))
      : customers.rows;
    const allowedCustIds = new Set(scopedCustomers.map((c) => c.id));
    const scopedBills = actor.collector
      ? bills.rows.filter((b) => allowedCustIds.has(b.customer_id))
      : bills.rows;
    const scopedPayments = actor.collector
      ? payments.rows.filter((p) => allowedCustIds.has(p.customer_id))
      : payments.rows;
    const scopedCollectors = actor.collector
      ? collectors.rows.filter((c) => c.id === actor.collector!.id)
      : collectors.rows;
    const scopedSettlements = actor.collector
      ? settlements.rows.filter((s) => s.collector_id === actor.collector!.id)
      : settlements.rows;

    const platformBilling = await getPlatformBillingInfo(client);
    // Strip private Super Admin notes (and owner/bank PII for field collectors)
    const { admin_notes: _hiddenNotes, ...ownerSafeTenant } = actor.tenant as any;
    const responseTenant = actor.collector
      ? {
          id: ownerSafeTenant.id,
          business_name: ownerSafeTenant.business_name,
          tagline: ownerSafeTenant.tagline,
          logo_url: ownerSafeTenant.logo_url,
          brand_color: ownerSafeTenant.brand_color,
          city: ownerSafeTenant.city,
          address: ownerSafeTenant.address,
          state: ownerSafeTenant.state,
          postal_code: ownerSafeTenant.postal_code,
          support_phone: ownerSafeTenant.support_phone,
          support_email: ownerSafeTenant.support_email,
          website: ownerSafeTenant.website,
          gst_enabled: ownerSafeTenant.gst_enabled,
          gstin: ownerSafeTenant.gstin,
          tax_label: ownerSafeTenant.tax_label,
          tax_rate: ownerSafeTenant.tax_rate,
          tax_inclusive: ownerSafeTenant.tax_inclusive,
          currency_symbol: ownerSafeTenant.currency_symbol,
          country_code: ownerSafeTenant.country_code,
          upi_id: ownerSafeTenant.upi_id,
          upi_payee_name: ownerSafeTenant.upi_payee_name,
          bill_prefix: ownerSafeTenant.bill_prefix,
          user_prefix: ownerSafeTenant.user_prefix,
          invoice_terms: ownerSafeTenant.invoice_terms,
          status: ownerSafeTenant.status,
          renewal_date: ownerSafeTenant.renewal_date,
        }
      : ownerSafeTenant;
    return {
      tenant: responseTenant,
      billing: actor.billing,
      platformBilling,
      mandate: actor.collector ? null : mandate.rows[0] || null,
      areas: areas.rows,
      plans: plans.rows,
      collectors: scopedCollectors,
      customers: scopedCustomers,
      bills: scopedBills,
      payments: scopedPayments,
      settlements: scopedSettlements,
      auditLogs: actor.collector ? [] : auditLogs.rows,
    };
  });
});

// Owner-only live Activity Log endpoint (supports filtering by collector code/name)
app.get('/v1/activity', { preHandler: requireTenantOwner }, async (req, reply) => {
  const q = req.query as { limit?: string; actor?: string };
  const parsedLimit = Number(q?.limit ?? 100);
  const limit = Number.isFinite(parsedLimit)
    ? Math.max(10, Math.min(200, Math.floor(parsedLimit)))
    : 100;
  const actorFilter = q?.actor?.trim() || '';
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });

    const params: any[] = [limit];
    let clause = '';
    if (actorFilter) {
      params.push(`%${actorFilter}%`);
      clause = ` WHERE actor ILIKE $2`;
    }
    const res = await client.query(
      `SELECT * FROM public.audit_logs${clause} ORDER BY created_at DESC LIMIT $1`,
      params
    );
    return { ok: true, auditLogs: res.rows };
  });
});

// ============================================================================
// 4. SETTINGS (ISP Owner Only)
// ============================================================================
app.patch('/v1/settings', { preHandler: requireTenantOwner }, async (req, reply) => {
  const body = z
    .object({
      businessName: z.string().min(2).max(100).optional(),
      tagline: z.string().max(120).optional(),
      logoUri: z.string().max(500000).nullable().optional(),
      brandColor: z.string().max(16).optional(),
      ownerName: z.string().min(2).max(100).optional(),
      supportPhone: z.string().max(24).optional(),
      supportEmail: z.string().max(120).optional(),
      website: z.string().max(120).optional(),
      address: z.string().max(240).optional(),
      city: z.string().max(60).optional(),
      state: z.string().max(60).optional(),
      postalCode: z.string().max(16).optional(),
      gstEnabled: z.boolean().optional(),
      gstin: z.string().max(24).optional(),
      taxLabel: z.string().max(16).optional(),
      taxRate: z.number().min(0).max(100).optional(),
      taxInclusive: z.boolean().optional(),
      bankName: z.string().max(80).optional(),
      bankAccountNumber: z.string().max(40).optional(),
      bankIfsc: z.string().max(20).optional(),
      currencySymbol: z.string().max(6).optional(),
      countryCode: z.string().max(6).optional(),
      upiId: z.string().max(80).optional(),
      upiPayeeName: z.string().max(100).optional(),
      billPrefix: z.string().min(1).max(10).optional(),
      userPrefix: z.string().min(1).max(10).optional(),
      invoiceTerms: z.string().max(500).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid settings update' });
  const d = body.data;
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope({ role: 'admin', tenantId }, async (client) => {
      const actor = await loadActiveActor(client, req.auth!);
      if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
      if (denyIfReadOnly(actor, reply)) return;
      const res = await client.query(
        `UPDATE public.tenants SET
           business_name = COALESCE($1, business_name),
           tagline = COALESCE($2, tagline),
           logo_url = CASE WHEN $3::boolean THEN $4 ELSE logo_url END,
           brand_color = COALESCE($5, brand_color),
           owner_name = COALESCE($6, owner_name),
           support_phone = COALESCE($7, support_phone),
           support_email = COALESCE($8, support_email),
           website = COALESCE($9, website),
           address = COALESCE($10, address),
           city = COALESCE($11, city),
           state = COALESCE($12, state),
           postal_code = COALESCE($13, postal_code),
           gst_enabled = COALESCE($14, gst_enabled),
           gstin = COALESCE($15, gstin),
           tax_label = COALESCE($16, tax_label),
           tax_rate = COALESCE($17, tax_rate),
           tax_inclusive = COALESCE($18, tax_inclusive),
           bank_name = COALESCE($19, bank_name),
           bank_account_number = COALESCE($20, bank_account_number),
           bank_ifsc = COALESCE($21, bank_ifsc),
           currency_symbol = COALESCE($22, currency_symbol),
           country_code = COALESCE($23, country_code),
           upi_id = COALESCE($24, upi_id),
           upi_payee_name = COALESCE($25, upi_payee_name),
           bill_prefix = COALESCE($26, bill_prefix),
           user_prefix = COALESCE($27, user_prefix),
           invoice_terms = COALESCE($28, invoice_terms),
           updated_at = now()
         WHERE id = $29
         RETURNING *`,
        [
          d.businessName ?? null,
          d.tagline ?? null,
          d.logoUri !== undefined,
          d.logoUri ?? null,
          d.brandColor ?? null,
          d.ownerName ?? null,
          d.supportPhone ?? null,
          d.supportEmail ?? null,
          d.website ?? null,
          d.address ?? null,
          d.city ?? null,
          d.state ?? null,
          d.postalCode ?? null,
          d.gstEnabled ?? null,
          d.gstin !== undefined ? d.gstin.toUpperCase() : null,
          d.taxLabel ?? null,
          d.taxRate ?? null,
          d.taxInclusive ?? null,
          d.bankName ?? null,
          d.bankAccountNumber ?? null,
          d.bankIfsc !== undefined ? d.bankIfsc.toUpperCase() : null,
          d.currencySymbol ?? null,
          d.countryCode ?? null,
          d.upiId ?? null,
          d.upiPayeeName ?? null,
          d.billPrefix !== undefined ? d.billPrefix.toUpperCase() : null,
          d.userPrefix !== undefined ? d.userPrefix.toUpperCase() : null,
          d.invoiceTerms ?? null,
          tenantId,
        ]
      );
      await writeAudit(
        client,
        tenantId,
        req.auth,
        `Updated business & brand settings`,
        `${res.rows[0]?.owner_name || 'Owner'} (Owner)`,
        'admin'
      );
      return { ok: true, tenant: res.rows[0] };
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

// ============================================================================
// 5. CUSTOMERS & BILLING ACTIONS (Strict RLS + Permission Checks)
// ============================================================================
const termSchema = z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]);

app.post('/v1/customers', { preHandler: requireTenantMember }, async (req, reply) => {
  const body = z
    .object({
      userId: z.string().max(32).optional(),
      name: z.string().min(1).max(120),
      phone: z.string().max(24).default(''),
      address: z.string().max(240).default(''),
      areaId: z.string().uuid().optional().nullable(),
      planId: z.string().uuid().optional().nullable(),
      collectorId: z.string().uuid().optional().nullable(),
      termMonths: termSchema.default(1),
      monthlyAmount: z.number().min(0).max(1000000),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['paid', 'unpaid']).default('unpaid'),
      paymentMode: z.enum(['online', 'offline']).optional(),
      advanceBalance: z.number().min(0).max(1000000).default(0),
      followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
      followUpNote: z.string().max(240).optional().nullable(),
      notes: z.string().max(400).optional().nullable(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid customer data' });
  const d = body.data;
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope(
      { role: req.auth!.app_role, tenantId },
      async (client) => {
        const actor = await loadActiveActor(client, req.auth!);
        if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
        if (denyIfReadOnly(actor, reply)) return;
        if (!actorCan(actor, 'add_customer')) {
          return reply.code(403).send({ error: 'No permission to add customers' });
        }
        if (actor.collector && d.areaId && !actorCan(actor, 'view_all_customers')) {
          const allowedAreas: string[] = Array.isArray(actor.collector.areaIds)
            ? actor.collector.areaIds
            : [];
          if (allowedAreas.length > 0 && !allowedAreas.includes(d.areaId)) {
            return reply.code(403).send({ error: 'Cannot assign customer outside your zones' });
          }
        }
        if (d.status === 'paid') {
          const payPerm = (d.paymentMode ?? 'offline') === 'offline' ? 'collect_offline' : 'collect_online';
          if (!actorCan(actor, payPerm)) {
            return reply.code(403).send({ error: 'Payment collection permission disabled' });
          }
        }
        if (d.advanceBalance > 0 && !actorCan(actor, 'record_advance')) {
          return reply.code(403).send({ error: 'Advance payment permission disabled' });
        }

        const tNext = await client.query(
          `UPDATE public.tenants SET next_user_number = next_user_number + 1 WHERE id = $1 RETURNING user_prefix, bill_prefix, next_user_number - 1 AS user_num`,
          [tenantId]
        );
        const generatedUserId = (
          d.userId?.trim() || `${tNext.rows[0].user_prefix}-${tNext.rows[0].user_num}`
        ).toUpperCase();

        const assignedCollectorId = actor.collector
          ? actor.collector.id
          : d.collectorId ?? null;
        const today = todayISO();
        const isPaid = d.status === 'paid';
        const mode = isPaid ? d.paymentMode ?? 'offline' : null;
        const validTill = isPaid ? addDaysISO(today, getTermDays(d.termMonths)) : null;

        const cRes = await client.query(
          `INSERT INTO public.customers (
             tenant_id, user_id, name, phone, address, area_id, plan_id, collector_id,
             term_months, monthly_amount, due_date, valid_till, status, payment_mode,
             paid_date, paid_by_collector_id, advance_balance, follow_up_date,
             follow_up_note, notes, created_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
           RETURNING *`,
          [
            tenantId,
            generatedUserId,
            d.name.trim(),
            d.phone.trim(),
            d.address.trim(),
            d.areaId ?? null,
            d.planId ?? null,
            assignedCollectorId,
            d.termMonths,
            Math.round(d.monthlyAmount),
            validTill ?? d.dueDate,
            validTill,
            d.status,
            mode,
            isPaid ? today : null,
            isPaid ? assignedCollectorId : null,
            Math.round(d.advanceBalance),
            d.followUpDate ?? null,
            d.followUpNote ?? null,
            d.notes ?? null,
            today,
          ]
        );
        let customer = cRes.rows[0];
        let bill: any = null;
        let payment: any = null;

        if (isPaid && mode) {
          const [areaRes, planRes, colRes, bNumRes] = await Promise.all([
            d.areaId ? client.query(`SELECT name FROM public.areas WHERE id = $1`, [d.areaId]) : null,
            d.planId ? client.query(`SELECT name, speed_mbps, price FROM public.plans WHERE id = $1`, [d.planId]) : null,
            assignedCollectorId ? client.query(`SELECT name FROM public.collectors WHERE id = $1`, [assignedCollectorId]) : null,
            client.query(
              `UPDATE public.tenants SET next_bill_number = next_bill_number + 1 WHERE id = $1 RETURNING bill_prefix, next_bill_number - 1 AS bill_num`,
              [tenantId]
            ),
          ]);
          const plan = planRes?.rows[0];
          const base = plan ? Number(plan.price) * d.termMonths : Math.round(d.monthlyAmount);
          const discount = Math.max(0, base - Math.round(d.monthlyAmount));
          const tax = computeTaxForAmount(Math.round(d.monthlyAmount), actor.tenant);
          const billNumber = `${bNumRes.rows[0].bill_prefix}-${bNumRes.rows[0].bill_num}`;

          const bRes = await client.query(
            `INSERT INTO public.bills (
               tenant_id, bill_number, customer_id, customer_user_id, customer_name,
               customer_phone, customer_address, area_name, plan_name, speed_mbps,
               term_months, base_amount, discount_amount, tax_label, tax_rate,
               tax_amount, tax_inclusive, amount, mode, collector_id, collector_name,
               billing_cycle, valid_from, valid_till, issued_date, status
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,'paid')
             RETURNING *`,
            [
              tenantId,
              billNumber,
              customer.id,
              customer.user_id,
              customer.name,
              customer.phone,
              customer.address,
              areaRes?.rows[0]?.name || 'Zone',
              plan?.name || 'Plan',
              Number(plan?.speed_mbps || 100),
              d.termMonths,
              discount > 0 ? base : null,
              discount > 0 ? discount : null,
              tax.taxLabel,
              tax.taxRate,
              tax.taxAmount,
              tax.taxInclusive,
              tax.finalAmount,
              mode,
              assignedCollectorId,
              colRes?.rows[0]?.name || actor.tenant.owner_name,
              formatBillingCycle(),
              today,
              validTill,
              today,
            ]
          );
          bill = bRes.rows[0];
          const billedTotal = tax.finalAmount;
          const pRes = await client.query(
            `INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, bill_id, date)
             VALUES ($1,$2,$3,$4,$5,'bill',$6,$7) RETURNING *`,
            [tenantId, customer.id, assignedCollectorId, billedTotal, mode, bill.id, today]
          );
          payment = pRes.rows[0];
          const upd = await client.query(
            `UPDATE public.customers SET latest_bill_id = $1 WHERE id = $2 RETURNING *`,
            [bill.id, customer.id]
          );
          customer = upd.rows[0];

          if (mode === 'offline' && assignedCollectorId) {
            await client.query(
              `UPDATE public.collectors SET unsettled_cash = unsettled_cash + $1 WHERE id = $2`,
              [billedTotal, assignedCollectorId]
            );
          }
        }

        await writeAudit(
          client,
          tenantId,
          req.auth,
          `Added subscriber ${customer.name} (${customer.user_id})`,
          actorDisplay(actor, req.auth)
        );
        return reply.code(201).send({ ok: true, customer, bill, payment });
      }
    );
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.patch('/v1/customers/:id', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });

  const body = z
    .object({
      userId: z.string().max(32).optional(),
      name: z.string().min(1).max(120).optional(),
      phone: z.string().max(24).optional(),
      address: z.string().max(240).optional(),
      areaId: z.string().uuid().optional().nullable(),
      planId: z.string().uuid().optional().nullable(),
      collectorId: z.string().uuid().optional().nullable(),
      termMonths: termSchema.optional(),
      monthlyAmount: z.number().min(0).max(1000000).optional(),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
      followUpNote: z.string().max(240).optional().nullable(),
      notes: z.string().max(400).optional().nullable(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid customer patch' });
  const d = body.data;
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
      const actor = await loadActiveActor(client, req.auth!);
      if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
      if (denyIfReadOnly(actor, reply)) return;
      if (!actorCan(actor, 'edit_customer')) {
        return reply.code(403).send({ error: 'No permission to edit customers' });
      }
      const existing = await client.query(`SELECT * FROM public.customers WHERE id = $1`, [id]);
      if (!existing.rows[0]) return reply.code(404).send({ error: 'Customer not found' });
      if (!collectorCanAccessCustomer(actor, existing.rows[0])) {
        return reply.code(403).send({ error: 'Customer outside assigned zones' });
      }

      const res = await client.query(
        `UPDATE public.customers SET
           user_id = COALESCE($1, user_id),
           name = COALESCE($2, name),
           phone = COALESCE($3, phone),
           address = COALESCE($4, address),
           area_id = CASE WHEN $5::boolean THEN $6 ELSE area_id END,
           plan_id = CASE WHEN $7::boolean THEN $8 ELSE plan_id END,
           collector_id = CASE WHEN $9::boolean THEN $10 ELSE collector_id END,
           term_months = COALESCE($11, term_months),
           monthly_amount = COALESCE($12, monthly_amount),
           due_date = COALESCE($13::date, due_date),
           follow_up_date = CASE WHEN $14::boolean THEN $15::date ELSE follow_up_date END,
           follow_up_note = CASE WHEN $16::boolean THEN $17 ELSE follow_up_note END,
           notes = CASE WHEN $18::boolean THEN $19 ELSE notes END
         WHERE id = $20
         RETURNING *`,
        [
          d.userId ? d.userId.trim().toUpperCase() : null,
          d.name ? d.name.trim() : null,
          d.phone !== undefined ? d.phone.trim() : null,
          d.address !== undefined ? d.address.trim() : null,
          d.areaId !== undefined,
          d.areaId ?? null,
          d.planId !== undefined,
          d.planId ?? null,
          d.collectorId !== undefined && !actor.collector,
          d.collectorId ?? null,
          d.termMonths ?? null,
          d.monthlyAmount !== undefined ? Math.round(d.monthlyAmount) : null,
          d.dueDate ?? null,
          d.followUpDate !== undefined,
          d.followUpDate ?? null,
          d.followUpNote !== undefined,
          d.followUpNote ?? null,
          d.notes !== undefined,
          d.notes ?? null,
          id,
        ]
      );
      await writeAudit(
        client,
        tenantId,
        req.auth,
        `Updated subscriber ${res.rows[0].name} (${res.rows[0].user_id})${
          d.monthlyAmount !== undefined ? ` · ₹${Math.round(d.monthlyAmount)}` : ''
        }`,
        actorDisplay(actor, req.auth)
      );
      return { ok: true, customer: res.rows[0] };
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.delete('/v1/customers/:id', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const res = await client.query(
      `DELETE FROM public.customers WHERE id = $1 RETURNING user_id`,
      [id]
    );
    if (!res.rows[0]) return reply.code(404).send({ error: 'Customer not found' });
    await writeAudit(
      client,
      tenantId,
      req.auth,
      `Deleted subscriber ${res.rows[0].user_id}`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true };
  });
});

app.get('/v1/customers/:id/bills', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });

  const q = req.query as { months?: string; status?: string };
  const parsedMonths = Number(q?.months ?? 12);
  const months = Number.isFinite(parsedMonths)
    ? Math.max(1, Math.min(24, Math.floor(parsedMonths)))
    : 12;
  const statusFilter =
    q?.status === 'paid' || q?.status === 'void' ? q.status : null;
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });

    const custRes = await client.query(
      `SELECT id, collector_id, area_id FROM public.customers WHERE id = $1`,
      [id]
    );
    const customer = custRes.rows[0];
    if (!customer) return reply.code(404).send({ error: 'Customer not found' });
    if (!collectorCanAccessCustomer(actor, customer)) {
      return reply.code(403).send({ error: 'Customer outside assigned zones' });
    }

    const params: any[] = [id, months];
    let statusClause = '';
    if (statusFilter) {
      params.push(statusFilter);
      statusClause = ` AND status = $3`;
    }

    const bRes = await client.query(
      `SELECT * FROM public.bills
       WHERE customer_id = $1
         AND issued_date >= (current_date - make_interval(months => $2))${statusClause}
       ORDER BY issued_at DESC`,
      params
    );

    return { ok: true, customerId: id, months, bills: bRes.rows };
  });
});

app.post('/v1/customers/:id/pay', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });

  const body = z
    .object({
      mode: z.enum(['online', 'offline']),
      amountOverride: z.number().positive().max(1000000).optional(),
      termMonthsOverride: termSchema.optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid payment payload' });
  const { mode, amountOverride, termMonthsOverride } = body.data;
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
      const actor = await loadActiveActor(client, req.auth!);
      if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
      if (denyIfReadOnly(actor, reply)) return;

      const permKey = mode === 'offline' ? 'collect_offline' : 'collect_online';
      if (!actorCan(actor, permKey)) {
        return reply.code(403).send({
          error: mode === 'offline' ? 'Offline collection disabled' : 'Online collection disabled',
        });
      }

      const cRes = await client.query(`SELECT * FROM public.customers WHERE id = $1 FOR UPDATE`, [id]);
      const target = cRes.rows[0];
      if (!target) return reply.code(404).send({ error: 'Customer not found' });
      if (!collectorCanAccessCustomer(actor, target)) {
        return reply.code(403).send({ error: 'Customer outside assigned zones' });
      }

      const today = todayISO();
      const collectorId = actor.collector?.id ?? target.collector_id ?? null;
      const wasPaid = target.status === 'paid';
      const prevMode = target.payment_mode;
      const prevColId = target.paid_by_collector_id ?? target.collector_id;
      if (actor.collector && (amountOverride !== undefined || termMonthsOverride !== undefined) && !actorCan(actor, 'edit_customer')) {
        return reply.code(403).send({ error: 'Only owners or editors can change bill amount or term' });
      }
      const prevAmount = Number(target.monthly_amount);
      const prevTax = computeTaxForAmount(prevAmount, actor.tenant);
      const prevBilledTotal = prevTax.finalAmount;
      const nextTerm = termMonthsOverride ?? Number(target.term_months || 1);
      const nextAmount = amountOverride ? Math.round(amountOverride) : prevAmount;

      const [areaRes, planRes, colRes] = await Promise.all([
        target.area_id ? client.query(`SELECT name FROM public.areas WHERE id = $1`, [target.area_id]) : null,
        target.plan_id ? client.query(`SELECT name, speed_mbps, price FROM public.plans WHERE id = $1`, [target.plan_id]) : null,
        collectorId ? client.query(`SELECT name FROM public.collectors WHERE id = $1`, [collectorId]) : null,
      ]);

      const plan = planRes?.rows[0];
      const base = plan ? Number(plan.price) * nextTerm : nextAmount;
      const discount = Math.max(0, base - nextAmount);
      const tax = computeTaxForAmount(nextAmount, actor.tenant);
      const billedTotal = tax.finalAmount;
      const currentDue = String(target.due_date || today).slice(0, 10);
      const validFrom = wasPaid
        ? String(target.paid_date || today).slice(0, 10)
        : currentDue > today
        ? currentDue
        : today;
      const validTill = addDaysISO(validFrom, getTermDays(nextTerm));

      let bill: any;
      if (wasPaid && target.latest_bill_id) {
        const bRes = await client.query(
          `UPDATE public.bills SET
             mode = $1, collector_id = $2, collector_name = $3,
             term_months = $4, base_amount = $5, discount_amount = $6,
             tax_label = $7, tax_rate = $8, tax_amount = $9, tax_inclusive = $10,
             amount = $11, valid_from = $12, valid_till = $13
           WHERE id = $14
           RETURNING *`,
          [
            mode,
            collectorId,
            colRes?.rows[0]?.name || actor.tenant.owner_name,
            nextTerm,
            discount > 0 ? base : null,
            discount > 0 ? discount : null,
            tax.taxLabel,
            tax.taxRate,
            tax.taxAmount,
            tax.taxInclusive,
            tax.finalAmount,
            validFrom,
            validTill,
            target.latest_bill_id,
          ]
        );
        bill = bRes.rows[0];
      }

      if (!bill) {
        const bNumRes = await client.query(
          `UPDATE public.tenants SET next_bill_number = next_bill_number + 1 WHERE id = $1 RETURNING bill_prefix, next_bill_number - 1 AS bill_num`,
          [tenantId]
        );
        const billNumber = `${bNumRes.rows[0].bill_prefix}-${bNumRes.rows[0].bill_num}`;
        const bRes = await client.query(
          `INSERT INTO public.bills (
             tenant_id, bill_number, customer_id, customer_user_id, customer_name,
             customer_phone, customer_address, area_name, plan_name, speed_mbps,
             term_months, base_amount, discount_amount, tax_label, tax_rate,
             tax_amount, tax_inclusive, amount, mode, collector_id, collector_name,
             billing_cycle, valid_from, valid_till, issued_date, status
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,'paid')
           RETURNING *`,
          [
            tenantId,
            billNumber,
            target.id,
            target.user_id,
            target.name,
            target.phone,
            target.address,
            areaRes?.rows[0]?.name || 'Zone',
            plan?.name || 'Plan',
            Number(plan?.speed_mbps || 100),
            nextTerm,
            discount > 0 ? base : null,
            discount > 0 ? discount : null,
            tax.taxLabel,
            tax.taxRate,
            tax.taxAmount,
            tax.taxInclusive,
            tax.finalAmount,
            mode,
            collectorId,
            colRes?.rows[0]?.name || actor.tenant.owner_name,
            formatBillingCycle(),
            validFrom,
            validTill,
            today,
          ]
        );
        bill = bRes.rows[0];
      }

      const updCust = await client.query(
        `UPDATE public.customers SET
           status = 'paid', payment_mode = $1, paid_date = $2,
           paid_by_collector_id = $3, latest_bill_id = $4,
           term_months = $5, monthly_amount = $6, valid_till = $7, due_date = $7
         WHERE id = $8 RETURNING *`,
        [mode, today, collectorId, bill.id, nextTerm, nextAmount, validTill, id]
      );

      let payment: any;
      if (wasPaid) {
        const latestPay = target.latest_bill_id
          ? await client.query(
              `SELECT id, amount FROM public.payments WHERE customer_id = $1 AND bill_id = $2 AND kind = 'bill' ORDER BY timestamp DESC LIMIT 1`,
              [id, target.latest_bill_id]
            )
          : await client.query(
              `SELECT id, amount FROM public.payments WHERE customer_id = $1 AND kind = 'bill' ORDER BY timestamp DESC LIMIT 1`,
              [id]
            );
        if (latestPay.rows[0]) {
          const pUpd = await client.query(
            `UPDATE public.payments SET amount = $1, mode = $2, collector_id = $3, bill_id = $4, date = $5, timestamp = now()
             WHERE id = $6 RETURNING *`,
            [billedTotal, mode, collectorId, bill.id, today, latestPay.rows[0].id]
          );
          payment = pUpd.rows[0];
        }
      }
      if (!payment) {
        const pIns = await client.query(
          `INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, bill_id, date)
           VALUES ($1,$2,$3,$4,$5,'bill',$6,$7) RETURNING *`,
          [tenantId, id, collectorId, billedTotal, mode, bill.id, today]
        );
        payment = pIns.rows[0];
      }

      // Adjust collector unsettled cash atomically (using actual billed total including exclusive GST)
      if (wasPaid && prevMode === 'offline' && prevColId) {
        await client.query(
          `UPDATE public.collectors SET unsettled_cash = GREATEST(0, unsettled_cash - $1) WHERE id = $2`,
          [prevBilledTotal, prevColId]
        );
      }
      if (mode === 'offline' && collectorId) {
        await client.query(
          `UPDATE public.collectors SET unsettled_cash = unsettled_cash + $1 WHERE id = $2`,
          [billedTotal, collectorId]
        );
      }

      await writeAudit(
        client,
        tenantId,
        req.auth,
        `Marked ${target.name} (${target.user_id}) paid ₹${billedTotal} · ${mode === 'online' ? 'Online' : 'Offline'} (${bill.bill_number})`,
        actorDisplay(actor, req.auth)
      );
      return { ok: true, customer: updCust.rows[0], bill, payment };
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.post('/v1/customers/:id/unpay', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    if (!actorCan(actor, 'undo_payment')) {
      return reply.code(403).send({ error: 'No permission to revert payments' });
    }

    const cRes = await client.query(`SELECT * FROM public.customers WHERE id = $1 FOR UPDATE`, [id]);
    const prev = cRes.rows[0];
    if (!prev) return reply.code(404).send({ error: 'Customer not found' });
    if (!collectorCanAccessCustomer(actor, prev)) {
      return reply.code(403).send({ error: 'Customer outside assigned zones' });
    }
    if (prev.status === 'unpaid') return { ok: true, customer: prev };

    const upd = await client.query(
      `UPDATE public.customers SET
         status = 'unpaid', payment_mode = NULL, paid_date = NULL,
         paid_by_collector_id = NULL, latest_bill_id = NULL, valid_till = NULL
       WHERE id = $1 RETURNING *`,
      [id]
    );
    let cashToReverse = computeTaxForAmount(Number(prev.monthly_amount), actor.tenant).finalAmount;
    if (prev.latest_bill_id) {
      const bAmtRes = await client.query(
        `UPDATE public.bills SET status = 'void' WHERE id = $1 RETURNING amount`,
        [prev.latest_bill_id]
      );
      if (bAmtRes.rows[0]?.amount !== undefined) {
        cashToReverse = Number(bAmtRes.rows[0].amount);
      }
      await client.query(
        `DELETE FROM public.payments WHERE customer_id = $1 AND bill_id = $2 AND kind = 'bill'`,
        [id, prev.latest_bill_id]
      );
    } else {
      await client.query(
        `DELETE FROM public.payments WHERE id = (
           SELECT id FROM public.payments WHERE customer_id = $1 AND kind = 'bill' ORDER BY timestamp DESC LIMIT 1
         )`,
        [id]
      );
    }
    if (prev.payment_mode === 'offline') {
      const colId = prev.paid_by_collector_id ?? prev.collector_id;
      if (colId) {
        await client.query(
          `UPDATE public.collectors SET unsettled_cash = GREATEST(0, unsettled_cash - $1) WHERE id = $2`,
          [cashToReverse, colId]
        );
      }
    }
    await writeAudit(
      client,
      tenantId,
      req.auth,
      `Reverted payment for ${prev.name} (${prev.user_id}) · ₹${cashToReverse}`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true, customer: upd.rows[0] };
  });
});

app.post('/v1/customers/:id/advance', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });
  const body = z
    .object({
      amount: z.number().positive().max(1000000),
      mode: z.enum(['online', 'offline']),
      note: z.string().max(240).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid advance amount' });
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    if (!actorCan(actor, 'record_advance')) {
      return reply.code(403).send({ error: 'Advance collection disabled' });
    }
    const cRes = await client.query(`SELECT * FROM public.customers WHERE id = $1 FOR UPDATE`, [id]);
    const target = cRes.rows[0];
    if (!target) return reply.code(404).send({ error: 'Customer not found' });
    if (!collectorCanAccessCustomer(actor, target)) {
      return reply.code(403).send({ error: 'Customer outside assigned zones' });
    }

    const amt = Math.round(body.data.amount);
    const collectorId = actor.collector?.id ?? target.collector_id ?? null;
    const upd = await client.query(
      `UPDATE public.customers SET advance_balance = advance_balance + $1 WHERE id = $2 RETURNING *`,
      [amt, id]
    );
    const pRes = await client.query(
      `INSERT INTO public.payments (tenant_id, customer_id, collector_id, amount, mode, kind, date, note)
       VALUES ($1,$2,$3,$4,$5,'advance',$6,$7) RETURNING *`,
      [tenantId, id, collectorId, amt, body.data.mode, todayISO(), body.data.note ?? null]
    );
    if (body.data.mode === 'offline' && collectorId) {
      await client.query(
        `UPDATE public.collectors SET unsettled_cash = unsettled_cash + $1 WHERE id = $2`,
        [amt, collectorId]
      );
    }
    await writeAudit(
      client,
      tenantId,
      req.auth,
      `Recorded advance ₹${amt} (${body.data.mode}) for ${target.name} (${target.user_id})`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true, customer: upd.rows[0], payment: pRes.rows[0] };
  });
});

app.post('/v1/customers/:id/follow-up', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });
  const body = z
    .object({
      followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
      followUpNote: z.string().max(240).optional().nullable(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid follow-up' });
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    if (!actorCan(actor, 'manage_followups')) {
      return reply.code(403).send({ error: 'Follow-up permission disabled' });
    }
    const existing = await client.query(`SELECT collector_id, area_id FROM public.customers WHERE id = $1`, [id]);
    if (!existing.rows[0]) return reply.code(404).send({ error: 'Customer not found' });
    if (!collectorCanAccessCustomer(actor, existing.rows[0])) {
      return reply.code(403).send({ error: 'Customer outside assigned zones' });
    }
    const upd = await client.query(
      `UPDATE public.customers SET follow_up_date = $1::date, follow_up_note = $2 WHERE id = $3 RETURNING *`,
      [body.data.followUpDate ?? null, body.data.followUpNote ?? null, id]
    );
    return { ok: true, customer: upd.rows[0] };
  });
});

app.post('/v1/customers/:id/mark-reminder', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid customer ID' });
  const body = z.object({ includeQr: z.boolean().default(false) }).safeParse(req.body);
  const includeQr = body.success ? body.data.includeQr : false;
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    if (!actorCan(actor, 'manage_followups')) {
      return reply.code(403).send({ error: 'Follow-up permission disabled' });
    }
    const existing = await client.query(
      `SELECT name, user_id, collector_id, area_id FROM public.customers WHERE id = $1`,
      [id]
    );
    if (!existing.rows[0]) return reply.code(404).send({ error: 'Customer not found' });
    if (!collectorCanAccessCustomer(actor, existing.rows[0])) {
      return reply.code(403).send({ error: 'Customer outside assigned zones' });
    }
    const upd = await client.query(
      `UPDATE public.customers SET
         last_reminder_sent_at = now(),
         last_qr_sent_at = CASE WHEN $1 THEN now() ELSE last_qr_sent_at END
       WHERE id = $2 RETURNING id, last_reminder_sent_at, last_qr_sent_at`,
      [includeQr, id]
    );
    await writeAudit(
      client,
      tenantId,
      req.auth,
      includeQr
        ? `Sent Payment QR reminder to ${existing.rows[0].name} (${existing.rows[0].user_id})`
        : `Sent WhatsApp follow-up to ${existing.rows[0].name} (${existing.rows[0].user_id})`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true, customer: upd.rows[0] };
  });
});

app.post('/v1/bills/:id/mark-sent', { preHandler: requireTenantMember }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid bill ID' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: req.auth!.app_role, tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;

    const bRes = await client.query(
      `SELECT b.id, b.bill_number, b.customer_id, b.customer_name, c.collector_id, c.area_id
       FROM public.bills b
       JOIN public.customers c ON c.id = b.customer_id
       WHERE b.id = $1`,
      [id]
    );
    const billRow = bRes.rows[0];
    if (!billRow) return reply.code(404).send({ error: 'Bill not found' });
    if (!collectorCanAccessCustomer(actor, billRow)) {
      return reply.code(403).send({ error: 'Bill outside assigned zones' });
    }

    const upd = await client.query(
      `UPDATE public.bills SET whatsapp_sent_at = now() WHERE id = $1 RETURNING id, whatsapp_sent_at`,
      [id]
    );
    await writeAudit(
      client,
      tenantId,
      req.auth,
      `Sent bill ${billRow.bill_number} to ${billRow.customer_name} on WhatsApp`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true, bill: upd.rows[0] };
  });
});

// ============================================================================
// 6. COLLECTORS, PLANS & AREAS (ISP Owner Only)
// ============================================================================
app.post('/v1/collectors', { preHandler: requireTenantOwner }, async (req, reply) => {
  const body = z
    .object({
      name: z.string().min(1).max(100),
      phone: z.string().min(8).max(20),
      email: z.string().email().max(160).optional().or(z.literal('')),
      areaIds: z.array(z.string().uuid()).default([]),
      permissions: z.record(z.boolean()).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid collector details' });
  const phone10 = normalizePhone10(body.data.phone);
  if (phone10.length !== 10) return reply.code(400).send({ error: 'Enter a valid 10-digit mobile number' });
  const emailNorm = body.data.email ? normalizeEmail(body.data.email) : '';
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope({ role: 'admin', tenantId }, async (client) => {
      const actor = await loadActiveActor(client, req.auth!);
      if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
      if (denyIfReadOnly(actor, reply)) return;

      const existingOwner = await findAccountByIdentifier(phone10);
      if (existingOwner) {
        return reply.code(409).send({ error: 'This mobile number is already linked to another account.' });
      }
      if (emailNorm && (await findAccountByIdentifier(emailNorm))) {
        return reply.code(409).send({ error: 'This email is already linked to another account.' });
      }

      const maxRes = await client.query(
        `SELECT COALESCE(MAX(NULLIF(regexp_replace(code, '[^0-9]', '', 'g'), '')::int), 0) AS max_num FROM public.collectors`
      );
      const code = `CL-${String(Number(maxRes.rows[0].max_num) + 1).padStart(2, '0')}`;
      const perms = { ...DEFAULT_COLLECTOR_PERMISSIONS, ...(body.data.permissions || {}) };
      const res = await client.query(
        `INSERT INTO public.collectors (tenant_id, name, phone, email, code, area_ids, permissions)
         VALUES ($1,$2,$3,$4,$5,$6::uuid[],$7::jsonb) RETURNING *`,
        [tenantId, body.data.name.trim(), phone10, emailNorm, code, body.data.areaIds, JSON.stringify(perms)]
      );
      await writeAudit(client, tenantId, req.auth, `Added collector ${body.data.name.trim()} (${code})`, actorDisplay(actor, req.auth));
      return reply.code(201).send({ ok: true, collector: res.rows[0] });
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.patch('/v1/collectors/:id', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid collector ID' });
  const body = z
    .object({
      name: z.string().min(1).max(100).optional(),
      phone: z.string().min(8).max(20).optional(),
      email: z.string().email().max(160).optional().or(z.literal('')),
      areaIds: z.array(z.string().uuid()).optional(),
      active: z.boolean().optional(),
      permissions: z.record(z.boolean()).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid collector update' });
  const d = body.data;
  const phone10 = d.phone !== undefined ? normalizePhone10(d.phone) : null;
  if (phone10 !== null && phone10.length !== 10) {
    return reply.code(400).send({ error: 'Enter a valid 10-digit mobile number' });
  }
  const tenantId = req.auth!.tenant_id!;

  try {
    return await withScope({ role: 'admin', tenantId }, async (client) => {
      const actor = await loadActiveActor(client, req.auth!);
      if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
      if (denyIfReadOnly(actor, reply)) return;

      const res = await client.query(
        `UPDATE public.collectors SET
           name = COALESCE($1, name),
           phone = COALESCE($2, phone),
           email = CASE WHEN $3::boolean THEN $4 ELSE email END,
           area_ids = COALESCE($5::uuid[], area_ids),
           active = COALESCE($6, active),
           permissions = COALESCE($7::jsonb, permissions)
         WHERE id = $8 RETURNING *`,
        [
          d.name ? d.name.trim() : null,
          phone10,
          d.email !== undefined,
          d.email ? normalizeEmail(d.email) : '',
          d.areaIds ?? null,
          d.active ?? null,
          d.permissions ? JSON.stringify(d.permissions) : null,
          id,
        ]
      );
      if (!res.rows[0]) return reply.code(404).send({ error: 'Collector not found' });
      await writeAudit(
        client,
        tenantId,
        req.auth,
        `Updated collector ${res.rows[0].name} (${res.rows[0].code})${
          d.permissions ? ' · permissions' : d.areaIds ? ' · zones' : ''
        }`,
        actorDisplay(actor, req.auth)
      );
      return { ok: true, collector: res.rows[0] };
    });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.post('/v1/collectors/:id/settle', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid collector ID' });
  const body = z
    .object({
      amount: z.number().positive().max(10000000),
      note: z.string().max(240).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid settlement amount' });
  const amt = Math.round(body.data.amount);
  const tenantId = req.auth!.tenant_id!;

  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;

    const lockedRes = await client.query(
      `SELECT id, name, unsettled_cash FROM public.collectors WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const col = lockedRes.rows[0];
    if (!col) return reply.code(404).send({ error: 'Collector not found' });
    if (amt > Number(col.unsettled_cash)) {
      return reply.code(409).send({
        error: `Amount exceeds collector unsettled cash (₹${Number(col.unsettled_cash)}).`,
      });
    }
    const today = todayISO();
    const cRes = await client.query(
      `UPDATE public.collectors
       SET unsettled_cash = unsettled_cash - $1, last_settled_date = $2::date
       WHERE id = $3 RETURNING *`,
      [amt, today, id]
    );
    const sRes = await client.query(
      `INSERT INTO public.settlements (tenant_id, collector_id, amount, date, note)
       VALUES ($1,$2,$3,$4::date,$5) RETURNING *`,
      [tenantId, id, amt, today, body.data.note ?? null]
    );
    await writeAudit(
      client,
      tenantId,
      req.auth,
      `Settled ₹${amt} from ${cRes.rows[0].name}`,
      actorDisplay(actor, req.auth)
    );
    return { ok: true, collector: cRes.rows[0], settlement: sRes.rows[0] };
  });
});

app.post('/v1/plans', { preHandler: requireTenantOwner }, async (req, reply) => {
  const body = z
    .object({
      name: z.string().min(1).max(80),
      speedMbps: z.number().int().positive().max(100000),
      price: z.number().min(0).max(1000000),
      cycleDays: z.number().int().positive().max(730).default(30),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid plan details' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const res = await client.query(
      `INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [tenantId, body.data.name.trim(), body.data.speedMbps, Math.round(body.data.price), body.data.cycleDays]
    );
    return reply.code(201).send({ ok: true, plan: res.rows[0] });
  });
});

app.patch('/v1/plans/:id', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid plan ID' });
  const body = z
    .object({
      name: z.string().min(1).max(80).optional(),
      speedMbps: z.number().int().positive().max(100000).optional(),
      price: z.number().min(0).max(1000000).optional(),
      cycleDays: z.number().int().positive().max(730).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid plan patch' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const res = await client.query(
      `UPDATE public.plans SET
         name = COALESCE($1, name),
         speed_mbps = COALESCE($2, speed_mbps),
         price = COALESCE($3, price),
         cycle_days = COALESCE($4, cycle_days)
       WHERE id = $5 RETURNING *`,
      [
        body.data.name ?? null,
        body.data.speedMbps ?? null,
        body.data.price !== undefined ? Math.round(body.data.price) : null,
        body.data.cycleDays ?? null,
        id,
      ]
    );
    if (!res.rows[0]) return reply.code(404).send({ error: 'Plan not found' });
    return { ok: true, plan: res.rows[0] };
  });
});

app.delete('/v1/plans/:id', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid plan ID' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const inUse = await client.query(
      `SELECT 1 FROM public.customers WHERE plan_id = $1 LIMIT 1`,
      [id]
    );
    if (inUse.rows[0]) {
      return reply.code(409).send({ error: 'Plan is assigned to active customers' });
    }
    await client.query(`DELETE FROM public.plans WHERE id = $1`, [id]);
    return { ok: true };
  });
});

app.post('/v1/areas', { preHandler: requireTenantOwner }, async (req, reply) => {
  const body = z
    .object({
      name: z.string().min(1).max(80),
      code: z.string().min(1).max(6),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid zone details' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const res = await client.query(
      `INSERT INTO public.areas (tenant_id, name, code) VALUES ($1,$2,$3) RETURNING *`,
      [tenantId, body.data.name.trim(), body.data.code.trim().toUpperCase().slice(0, 4)]
    );
    return reply.code(201).send({ ok: true, area: res.rows[0] });
  });
});

app.delete('/v1/areas/:id', { preHandler: requireTenantOwner }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid zone ID' });
  const tenantId = req.auth!.tenant_id!;
  return withScope({ role: 'admin', tenantId }, async (client) => {
    const actor = await loadActiveActor(client, req.auth!);
    if (!actor.ok) return reply.code(actor.statusCode || 403).send({ error: actor.error });
    if (denyIfReadOnly(actor, reply)) return;
    const inUse = await client.query(
      `SELECT 1 FROM public.customers WHERE area_id = $1 LIMIT 1`,
      [id]
    );
    if (inUse.rows[0]) {
      return reply.code(409).send({ error: 'Zone has assigned customers' });
    }
    await client.query(`DELETE FROM public.areas WHERE id = $1`, [id]);
    return { ok: true };
  });
});

// ============================================================================
// 7. SUPER ADMIN (Strictly ISP Owners Management)
// ============================================================================
app.get('/v1/admin/tenants', { preHandler: requireSuperAdmin }, async () => {
  return withScope({ role: 'superadmin' }, async (client) => {
    const [tenants, logs] = await Promise.all([
      client.query(`
        SELECT t.*,
               m.mandate_id, m.provider, m.status AS mandate_status, m.upi_handle,
               m.trial_ends_at, m.next_debit_date, m.auto_debit_enabled,
               (SELECT COUNT(*)::int FROM public.customers c WHERE c.tenant_id = t.id) AS customer_count,
               (SELECT COUNT(*)::int FROM public.bills b WHERE b.tenant_id = t.id) AS bill_count
        FROM public.tenants t
        LEFT JOIN public.mandates m ON m.tenant_id = t.id
        ORDER BY t.created_at DESC
      `),
      client.query(`SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT 60`),
    ]);
    const platformBilling = await getPlatformBillingInfo(client);
    return { tenants: tenants.rows, auditLogs: logs.rows, platformBilling };
  });
});

app.get('/v1/admin/platform-settings', { preHandler: requireSuperAdmin }, async () => {
  return withScope({ role: 'superadmin' }, async (client) => {
    const platformBilling = await getPlatformBillingInfo(client);
    return { ok: true, platformBilling };
  });
});

app.patch('/v1/admin/platform-settings', { preHandler: requireSuperAdmin }, async (req, reply) => {
  const body = z
    .object({
      platformName: z.string().min(2).max(60).optional(),
      upiId: z.string().max(100).optional(),
      upiPayeeName: z.string().max(100).optional(),
      whatsapp: z.string().max(20).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid platform settings' });
  const d = body.data;
  const waDigits = d.whatsapp !== undefined ? normalizePhone10(d.whatsapp) : undefined;

  return withScope({ role: 'superadmin' }, async (client) => {
    const current = await getPlatformBillingInfo(client);
    await client.query(
      `INSERT INTO public.platform_settings (id, platform_name, upi_id, upi_payee_name, whatsapp_number, updated_at)
       VALUES (1, $1, $2, $3, $4, now())
       ON CONFLICT (id) DO UPDATE SET
         platform_name = EXCLUDED.platform_name,
         upi_id = EXCLUDED.upi_id,
         upi_payee_name = EXCLUDED.upi_payee_name,
         whatsapp_number = EXCLUDED.whatsapp_number,
         updated_at = now()`,
      [
        d.platformName?.trim() || current.platformName,
        d.upiId !== undefined ? d.upiId.trim() : current.upiId,
        d.upiPayeeName !== undefined ? d.upiPayeeName.trim() : current.payeeName,
        waDigits !== undefined ? waDigits : current.whatsapp,
      ]
    );
    const updated = await getPlatformBillingInfo(client);
    await writeAudit(
      client,
      null,
      req.auth,
      `Updated platform renewal UPI (${updated.upiId || 'not set'})`,
      `${config.platformName} Super Admin`,
      'superadmin'
    );
    return { ok: true, platformBilling: updated };
  });
});

app.get('/v1/admin/tenants/:id/workspace', { preHandler: requireSuperAdmin }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid tenant ID' });
  return withScope({ role: 'superadmin' }, async (client) => {
    const tRes = await client.query(`SELECT * FROM public.tenants WHERE id = $1`, [id]);
    if (!tRes.rows[0]) return reply.code(404).send({ error: 'Tenant not found' });
    const [mandate, areas, plans, collectors, customers, bills, payments, settlements] =
      await Promise.all([
        client.query(`SELECT * FROM public.mandates WHERE tenant_id = $1`, [id]),
        client.query(`SELECT * FROM public.areas WHERE tenant_id = $1 ORDER BY created_at ASC`, [id]),
        client.query(`SELECT * FROM public.plans WHERE tenant_id = $1 ORDER BY price ASC`, [id]),
        client.query(`SELECT * FROM public.collectors WHERE tenant_id = $1 ORDER BY created_at ASC`, [id]),
        client.query(`SELECT * FROM public.customers WHERE tenant_id = $1 ORDER BY created_at DESC`, [id]),
        client.query(`SELECT * FROM public.bills WHERE tenant_id = $1 ORDER BY issued_at DESC LIMIT 300`, [id]),
        client.query(`SELECT * FROM public.payments WHERE tenant_id = $1 ORDER BY timestamp DESC LIMIT 300`, [id]),
        client.query(`SELECT * FROM public.settlements WHERE tenant_id = $1 ORDER BY timestamp DESC LIMIT 100`, [id]),
      ]);
    await writeAudit(client, id, req.auth, `Super admin opened support view`);
    return {
      tenant: tRes.rows[0],
      mandate: mandate.rows[0] || null,
      areas: areas.rows,
      plans: plans.rows,
      collectors: collectors.rows,
      customers: customers.rows,
      bills: bills.rows,
      payments: payments.rows,
      settlements: settlements.rows,
    };
  });
});

app.post('/v1/admin/tenants', { preHandler: requireSuperAdmin }, async (req, reply) => {
  const schema = z.object({
    businessName: z.string().min(2).max(100),
    ownerName: z.string().min(2).max(100),
    ownerEmail: z.string().email().max(160),
    ownerPhone: z.string().min(8).max(20),
    city: z.string().max(60).optional(),
    brandColor: z.string().max(16).default('#1E3A5F'),
    durationMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).default(3),
    gstEnabled: z.boolean().default(false),
    gstin: z.string().max(24).optional(),
    adminNotes: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: 'Invalid ISP details' });
  }
  const d = parsed.data;
  const emailNorm = normalizeEmail(d.ownerEmail);
  const phone10 = normalizePhone10(d.ownerPhone);
  if (phone10.length !== 10) {
    return reply.code(400).send({ error: 'Enter a valid 10-digit mobile number' });
  }
  if ((await findAccountByIdentifier(emailNorm)) || (await findAccountByIdentifier(phone10))) {
    return reply.code(409).send({ error: 'This email or mobile number is already registered.' });
  }

  const days = getTermDays(d.durationMonths);
  const prefix = derivePrefix(d.businessName, 'ISP');
  const mandateRef = `upi_manual_${Date.now().toString(36)}`;

  try {
    const tenant = await withScope({ role: 'superadmin' }, async (client) => {
      const tRes = await client.query(
        `INSERT INTO public.tenants (
           business_name, tagline, brand_color, owner_name, owner_phone,
           owner_email, support_phone, support_email, city, gst_enabled,
           gstin, bill_prefix, user_prefix, status, saas_monthly_fee,
           renewal_date, admin_notes
         ) VALUES ($1,'Broadband & Internet Services',$2,$3,$4,$5,$4,$5,$6,$7,$8,$9,$10,'active',$11,current_date + $12::int,$13)
         RETURNING *`,
        [
          d.businessName.trim(),
          d.brandColor,
          d.ownerName.trim(),
          phone10,
          emailNorm,
          d.city?.trim() || '',
          d.gstEnabled,
          d.gstin?.trim().toUpperCase() || '',
          prefix,
          prefix.slice(0, 2) || 'ID',
          config.standardMonthlyPrice,
          days,
          d.adminNotes?.trim() || '',
        ]
      );
      const t = tRes.rows[0];
      await client.query(
        `INSERT INTO public.mandates (
           tenant_id, mandate_id, provider, status, auth_amount,
           recurring_amount, trial_starts_at, trial_ends_at, next_debit_date, auto_debit_enabled
         ) VALUES ($1,$2,'manual_upi_qr','active',0,$3,current_date,current_date + $4::int,current_date + $4::int,false)`,
        [t.id, mandateRef, config.standardMonthlyPrice, days]
      );
      await client.query(
        `INSERT INTO public.areas (tenant_id, name, code) VALUES ($1, 'Zone 1', 'Z1')`,
        [t.id]
      );
      await client.query(
        `INSERT INTO public.plans (tenant_id, name, speed_mbps, price, cycle_days) VALUES
         ($1, 'Basic 50', 50, 499, 30),
         ($1, 'Home 100', 100, 699, 30),
         ($1, 'Fiber 200', 200, 999, 30)`,
        [t.id]
      );
      await writeAudit(
        client,
        t.id,
        req.auth,
        `Added ISP "${t.business_name}" (${d.durationMonths}M paid via UPI)`,
        `${config.platformName} Super Admin`,
        'superadmin'
      );
      return t;
    });
    return reply.code(201).send({ ok: true, tenant });
  } catch (err) {
    const mapped = dbErrStatus(err);
    return reply.code(mapped.code).send({ error: mapped.msg });
  }
});

app.patch('/v1/admin/tenants/:id', { preHandler: requireSuperAdmin }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid tenant ID' });
  const body = z
    .object({
      status: z.enum(['trial', 'active', 'past_due', 'suspended']).optional(),
      renewalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      addMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
      adminNotes: z.string().max(500).optional(),
    })
    .safeParse(req.body);
  if (!body.success) return reply.code(400).send({ error: 'Invalid update' });

  const updated = await withScope({ role: 'superadmin' }, async (client) => {
    let nextRenewal = body.data.renewalDate ?? null;
    let nextStatus = body.data.status ?? null;
    if (body.data.addMonths) {
      const curRes = await client.query(
        `SELECT renewal_date FROM public.tenants WHERE id = $1 FOR UPDATE`,
        [id]
      );
      if (!curRes.rows[0]) return null;
      const today = todayISO();
      const rawRenewal = curRes.rows[0].renewal_date
        ? String(curRes.rows[0].renewal_date).slice(0, 10)
        : today;
      const baseISO = rawRenewal > today ? rawRenewal : today;
      const nextRenewalISO = addMonthsISO(baseISO, body.data.addMonths);
      const extRes = await client.query(
        `UPDATE public.tenants
         SET status = 'active',
             renewal_date = $1::date,
             admin_notes = COALESCE($2, admin_notes),
             updated_at = now()
         WHERE id = $3
         RETURNING *`,
        [nextRenewalISO, body.data.adminNotes ?? null, id]
      );
      if (extRes.rows[0]) {
        const paidAmt = getPlanAmount(body.data.addMonths);
        await client.query(
          `UPDATE public.mandates SET status = 'active', next_debit_date = $1::date, last_debit_at = now(), last_debit_amount = $2, updated_at = now() WHERE tenant_id = $3`,
          [nextRenewalISO, paidAmt, id]
        );
        await writeAudit(
          client,
          id,
          req.auth,
          `Marked ${body.data.addMonths}M paid (₹${paidAmt}) · Renewed till ${nextRenewalISO}`,
          `${config.platformName} Super Admin`,
          'superadmin'
        );
      }
      return extRes.rows[0];
    }

    const res = await client.query(
      `UPDATE public.tenants
       SET status = COALESCE($1, status),
           renewal_date = COALESCE($2::date, renewal_date),
           admin_notes = COALESCE($3, admin_notes),
           updated_at = now()
       WHERE id = $4
       RETURNING *`,
      [nextStatus, nextRenewal, body.data.adminNotes ?? null, id]
    );
    if (res.rows[0]) {
      if (nextRenewal) {
        await client.query(
          `UPDATE public.mandates SET next_debit_date = $1::date, updated_at = now() WHERE tenant_id = $2`,
          [nextRenewal, id]
        );
      }
      await writeAudit(
        client,
        id,
        req.auth,
        `Super admin updated tenant (${nextStatus ?? (nextRenewal ? `renewal ${nextRenewal}` : 'metadata')})`,
        `${config.platformName} Super Admin`,
        'superadmin'
      );
    }
    return res.rows[0];
  });
  if (!updated) return reply.code(404).send({ error: 'Tenant not found' });
  return { ok: true, tenant: updated };
});

app.delete('/v1/admin/tenants/:id', { preHandler: requireSuperAdmin }, async (req, reply) => {
  const { id } = req.params as { id: string };
  if (!isValidUuid(id)) return reply.code(400).send({ error: 'Invalid tenant ID' });
  return withScope({ role: 'superadmin' }, async (client) => {
    const res = await client.query(
      `DELETE FROM public.tenants WHERE id = $1 RETURNING business_name`,
      [id]
    );
    if (!res.rows[0]) return reply.code(404).send({ error: 'Tenant not found' });
    await writeAudit(client, null, req.auth, `Deleted ISP workspace "${res.rows[0].business_name}"`);
    return { ok: true };
  });
});

// ============================================================================
// 8. RAZORPAY WEBHOOK (Inactive while PAYMENTS_ENABLED=false)
// ============================================================================
app.post('/v1/webhooks/razorpay', async (req, reply) => {
  if (!config.paymentsEnabled || !config.razorpayWebhookSecret) {
    return reply.code(503).send({ error: 'Payment gateway is disabled' });
  }
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  if (!req.rawBody || !verifyRazorpaySignature(req.rawBody, signature)) {
    return reply.code(401).send({ error: 'Invalid webhook signature' });
  }

  const event = req.body as {
    event?: string;
    payload?: { subscription?: { entity?: { id?: string } } };
  };
  const subId = event?.payload?.subscription?.entity?.id;
  if (!subId || !event.event) return reply.send({ ok: true, ignored: true });

  await withScope({ role: 'system' }, async (client) => {
    const mRes = await client.query(
      `SELECT tenant_id FROM public.mandates WHERE mandate_id = $1`,
      [subId]
    );
    const tenantId = mRes.rows[0]?.tenant_id as string | undefined;
    if (!tenantId) return;

    if (event.event === 'subscription.authenticated') {
      await client.query(
        `UPDATE public.mandates SET status = 'trial_active', auth_paid_at = now(), updated_at = now() WHERE mandate_id = $1`,
        [subId]
      );
      await client.query(
        `UPDATE public.tenants SET status = 'trial', updated_at = now() WHERE id = $1`,
        [tenantId]
      );
    } else if (event.event === 'subscription.charged') {
      await client.query(
        `UPDATE public.mandates SET status = 'active', last_debit_at = now(), last_debit_amount = $2, next_debit_date = current_date + 30, updated_at = now() WHERE mandate_id = $1`,
        [subId, config.standardMonthlyPrice]
      );
      await client.query(
        `UPDATE public.tenants SET status = 'active', renewal_date = current_date + 30, updated_at = now() WHERE id = $1`,
        [tenantId]
      );
    } else if (event.event === 'subscription.pending' || event.event === 'payment.failed') {
      await client.query(
        `UPDATE public.mandates SET status = 'past_due', updated_at = now() WHERE mandate_id = $1`,
        [subId]
      );
      await client.query(
        `UPDATE public.tenants SET status = 'past_due', updated_at = now() WHERE id = $1`,
        [tenantId]
      );
    } else if (event.event === 'subscription.halted' || event.event === 'subscription.cancelled') {
      await client.query(
        `UPDATE public.mandates SET status = 'cancelled', auto_debit_enabled = false, updated_at = now() WHERE mandate_id = $1`,
        [subId]
      );
      await client.query(
        `UPDATE public.tenants SET status = 'suspended', updated_at = now() WHERE id = $1`,
        [tenantId]
      );
    }

    await writeAudit(client, tenantId, undefined, `Webhook event: ${event.event} (${subId})`, 'Razorpay Webhook', 'system');
  });

  return reply.send({ ok: true });
});

// Startup safety check: confirm DB is connected as a non-superuser NOBYPASSRLS role
const roleInfo = await verifyNonSuperuserRole();
if (roleInfo.isSuper || roleInfo.bypassRls) {
  const msg = `CRITICAL SECURITY ERROR: Connected to PostgreSQL as privileged role "${roleInfo.role}" (superuser=${roleInfo.isSuper}, bypassrls=${roleInfo.bypassRls}). RLS would be bypassed! Connect as api_user instead.`;
  if (config.env === 'production') {
    app.log.fatal(msg);
    process.exit(1);
  } else {
    app.log.warn(msg);
  }
} else {
  app.log.info(`RLS security check passed — connected as restricted role "${roleInfo.role}"`);
}

// Graceful shutdown
const shutdown = async (signal: string) => {
  app.log.info(`Received ${signal}, shutting down…`);
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

await app.listen({ port: config.port, host: config.host });
