/**
 * Production Backend API Configuration
 *
 * Override via EXPO_PUBLIC_API_URL in root `.env` (or EAS Build environment variables).
 * Never put secret keys (JWT_SECRET, DB passwords, SMS keys) in EXPO_PUBLIC_* vars.
 */
const DEFAULT_PRODUCTION_API_URL = 'https://crm-api.namankumar.dev';

const rawUrl = (
  process.env.EXPO_PUBLIC_API_URL?.trim() || DEFAULT_PRODUCTION_API_URL
).replace(/\/+$/, '');

// Enforce HTTPS for production builds
if (!__DEV__ && !rawUrl.startsWith('https://')) {
  throw new Error(
    `Insecure API URL blocked in production: ${rawUrl}. Must use https://`
  );
}

export const API_CONFIG = {
  baseUrl: rawUrl,
  timeoutMs: 12000,
  isConfigured:
    !rawUrl.includes('<YOUR_DOMAIN>') &&
    (__DEV__ ? /^https?:\/\/.+/.test(rawUrl) : /^https:\/\/.+/.test(rawUrl)),
} as const;
