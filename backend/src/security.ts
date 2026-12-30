import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';

export interface AuthTokenPayload {
  sub: string;
  phone: string;
  email?: string;
  app_role: 'superadmin' | 'admin' | 'collector';
  tenant_id?: string;
  collector_id?: string;
}

export function normalizePhone10(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(raw));
}

export function maskEmail(email: string): string {
  const norm = normalizeEmail(email);
  const [user, domain] = norm.split('@');
  if (!user || !domain) return '•••@•••';
  if (user.length <= 2) return `${user[0]}•••@${domain}`;
  return `${user.slice(0, 2)}•••${user.slice(-1)}@${domain}`;
}

export function maskPhone(phone: string): string {
  if (phone.includes('@')) return maskEmail(phone);
  const d = normalizePhone10(phone);
  if (d.length < 4) return '••••';
  return `+91 ••••• •${d.slice(-3)}`;
}

export function generateOtp6(): string {
  const num = crypto.randomInt(0, 1000000);
  return String(num).padStart(6, '0');
}

export function hashOtp(identifier: string, purpose: string, code: string): string {
  return crypto
    .createHmac('sha256', config.otpHmacSecret)
    .update(`${identifier.trim().toLowerCase()}:${purpose}:${code}`)
    .digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signJwt(payload: AuthTokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyJwt(token: string): AuthTokenPayload {
  return jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
  }) as AuthTokenPayload;
}

export function verifyRazorpaySignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined
): boolean {
  if (!config.razorpayWebhookSecret || !signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', config.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  return safeEqualHex(expected, signatureHeader);
}

export function derivePrefix(name: string, fallback = 'ISP'): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export async function dispatchEmailOtp(
  toEmail: string,
  code: string,
  purpose: 'login' | 'register'
): Promise<{ delivered: boolean; provider: string; error?: string }> {
  if (!config.resendApiKey) {
    return { delivered: false, provider: 'resend', error: 'RESEND_API_KEY not set' };
  }

  const subject = `${code} is your ${config.platformName} verification code`;

  const actionText =
    purpose === 'register'
      ? 'Enter this code to finish setting up your ISP billing workspace.'
      : 'Enter this code to sign in to your account.';

  const plainText = [
    `Your ${config.platformName} verification code is: ${code}`,
    '',
    actionText,
    'This code expires in 5 minutes. Never share it with anyone.',
  ].join('\n');

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:32px 16px;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4f4f5;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your ${config.platformName} verification code is ${code}. Expires in 5 minutes.</div>
    <div style="max-width:440px;margin:0 auto;background:#121215;border:1px solid #27272a;border-radius:16px;padding:28px;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#a1a1aa;font-weight:600;">${config.platformName}</p>
      <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#ffffff;">Verification code</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#a1a1aa;">Your verification code is:</p>
      <div style="background:#09090b;border:1px solid #3f3f46;border-radius:12px;padding:18px;text-align:center;margin-bottom:16px;">
        <span style="font-size:34px;font-weight:700;letter-spacing:6px;color:#ffffff;font-variant-numeric:tabular-nums;user-select:all;-webkit-user-select:all;">${code}</span>
      </div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#a1a1aa;">${actionText}</p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
        Expires in <strong>5 minutes</strong>. If you didn’t request this, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.resendApiKey}`,
      },
      body: JSON.stringify({
        from: config.resendFromEmail,
        to: [normalizeEmail(toEmail)],
        subject,
        html,
        text: plainText,
        headers: {
          'Auto-Submitted': 'auto-generated',
          'X-Entity-Ref-ID': crypto.randomUUID(),
        },
      }),
    });
    if (res.ok) {
      return { delivered: true, provider: 'resend' };
    }
    const errText = await res.text().catch(() => '');
    return {
      delivered: false,
      provider: 'resend',
      error: `Resend HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
    };
  } catch (err: any) {
    return {
      delivered: false,
      provider: 'resend',
      error: err?.message || 'Network error calling Resend',
    };
  }
}

export async function dispatchSmsOtp(
  phone10: string,
  code: string
): Promise<{ delivered: boolean; provider: string }> {
  if (config.smsProvider === 'msg91' && config.msg91AuthKey && config.msg91TemplateId) {
    try {
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          'Content-Type': 'application/json',
          authkey: config.msg91AuthKey,
        },
        body: JSON.stringify({
          template_id: config.msg91TemplateId,
          mobile: `91${phone10}`,
          otp: code,
        }),
      });
      return { delivered: res.ok, provider: 'msg91' };
    } catch {
      return { delivered: false, provider: 'msg91' };
    }
  }
  return { delivered: false, provider: 'sandbox' };
}
