function required(name: string, fallback?: string): string {
  const value = process.env[name]?.trim() || fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  env: process.env.NODE_ENV || 'production',
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '0.0.0.0',

  // Internal Docker Postgres URL (non-superuser NOBYPASSRLS role only!)
  databaseUrl: required(
    'DATABASE_URL',
    process.env.NODE_ENV === 'production'
      ? undefined
      : 'postgres://api_user:dev_password@localhost:5432/isp_crm'
  ),

  // Secrets (must be strong random values in production .env)
  jwtSecret: required(
    'JWT_SECRET',
    process.env.NODE_ENV === 'production' ? undefined : 'dev-only-jwt-secret-change-me'
  ),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  otpHmacSecret: required(
    'OTP_HMAC_SECRET',
    process.env.NODE_ENV === 'production' ? undefined : 'dev-only-otp-secret-change-me'
  ),

  // Platform Owner (Super Admin) — Email OTP (primary) or phone fallback
  superAdminEmail: (process.env.SUPER_ADMIN_EMAIL || 'ceo.namxdigtal@gmail.com')
    .trim()
    .toLowerCase(),
  superAdminPhone: (process.env.SUPER_ADMIN_PHONE || '8810541185')
    .replace(/[^\d]/g, '')
    .slice(-10),
  platformName: process.env.PLATFORM_NAME || 'Next 19',
  platformUpiId: (process.env.PLATFORM_UPI_ID || '').trim(),
  platformUpiPayee: (
    process.env.PLATFORM_UPI_PAYEE ||
    process.env.PLATFORM_NAME ||
    'Next 19'
  ).trim(),
  platformWhatsapp: (
    process.env.PLATFORM_WHATSAPP ||
    process.env.SUPER_ADMIN_PHONE ||
    '8810541185'
  )
    .replace(/[^\d]/g, '')
    .slice(-10),
  graceDays: 7,

  // Allowed CORS origins (comma-separated)
  corsOrigins: (process.env.CORS_ORIGINS || 'https://crm-api.namankumar.dev')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean),

  // Payment gateway disabled right now — every ISP receives full active access
  paymentsEnabled: process.env.PAYMENTS_ENABLED === 'true',

  // OTP Delivery (Resend Email OTP recommended — free 100/day, 3,000/mo!)
  otpSandboxMode:
    process.env.OTP_SANDBOX_MODE === 'true' && process.env.NODE_ENV !== 'production',
  otpChannel: (process.env.OTP_CHANNEL || 'email') as 'email' | 'sms',
  resendApiKey: process.env.RESEND_API_KEY || '',
  resendFromEmail: process.env.RESEND_FROM_EMAIL || 'Next 19 <otp@namankumar.dev>',

  // Optional SMS OTP (MSG91) if ever switching later
  smsProvider: process.env.SMS_PROVIDER || 'none', // 'msg91' | 'none'
  msg91AuthKey: process.env.MSG91_AUTH_KEY || '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID || '',

  // Razorpay Subscriptions (optional, inactive while PAYMENTS_ENABLED=false)
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayPlanId: process.env.RAZORPAY_PLAN_ID || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',

  // Standard single plan pricing (flat introductory rate + multi-month discounts)
  standardMonthlyPrice: 999,
  planPrices: {
    1: 999,
    3: 2699,   // ~10% off (₹900/mo, Popular)
    6: 5099,   // ~15% off (₹850/mo)
    12: 9590,  // 20% off (₹799/mo, Best Value)
  } as Record<1 | 3 | 6 | 12, number>,
  trialDays: 7,
  mandateAuthAmount: 1,
};
