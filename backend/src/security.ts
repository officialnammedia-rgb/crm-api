import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from './config.js';

export interface AuthTokenPayload {
  sub: string;
  phone: string;
  app_role: 'superadmin' | 'admin' | 'collector';
  tenant_id?: string;
  collector_id?: string;
}

export function normalizePhone10(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function maskPhone(phone: string): string {
  const d = normalizePhone10(phone);
  if (d.length < 4) return '••••';
  return `+91 ••••• •${d.slice(-3)}`;
}

export function generateOtp6(): string {
  const num = crypto.randomInt(0, 1000000);
  return String(num).padStart(6, '0');
}

export function hashOtp(phone: string, purpose: string, code: string): string {
  return crypto
    .createHmac('sha256', config.otpHmacSecret)
    .update(`${phone}:${purpose}:${code}`)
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

export async function dispatchSmsOtp(
  phone10: string,
  code: string
): Promise<{ delivered: boolean; provider: string }> {
  if (config.smsProvider === 'msg91' && config.msg91AuthKey && config.msg91TemplateId) {
    try {
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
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
  // Sandbox mode fallback (never enable in live production!)
  return { delivered: false, provider: 'sandbox' };
}
