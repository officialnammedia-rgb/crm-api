import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Crypto from 'expo-crypto';

/**
 * Encrypted token storage using iOS Keychain / Android Keystore via expo-secure-store.
 * On Web, uses sessionStorage (cleared when browser tab closes) rather than persistent localStorage.
 */
export async function secureSetItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function secureGetItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(key);
      }
    } catch {
      return null;
    }
    return null;
  }
  return SecureStore.getItemAsync(key);
}

export async function secureDeleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(key);
      }
    } catch {
      // Ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/**
 * Generates a cryptographically strong 6-digit numeric OTP using expo-crypto CSPRNG.
 */
export async function generateSecureOtp(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(4);
  const view = new Uint32Array(bytes.buffer);
  const code = view[0] % 1000000;
  return String(code).padStart(6, '0');
}

/**
 * Generates a unique cryptographic nonce/reference ID (for sessions & mandates).
 */
export async function generateSecureId(prefix: string): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(8);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export function maskPhone(phone: string): string {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 4) return '••••';
  return `+91 ••••• •${digits.slice(-3)}`;
}

/**
 * Defense-in-depth runtime tenant isolation assertion.
 * Real production security MUST also enforce PostgreSQL RLS on the server (see backend/supabase/schema.sql).
 */
export function assertTenantScope(
  resourceTenantId: string | undefined,
  activeTenantId: string | undefined
): boolean {
  if (!resourceTenantId || !activeTenantId) return false;
  return resourceTenantId === activeTenantId;
}

export async function checkBiometricSupport(): Promise<{
  available: boolean;
  label: string;
}> {
  if (Platform.OS === 'web') {
    return { available: false, label: 'Biometric lock' };
  }
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) {
      return { available: false, label: 'Biometric lock' };
    }
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const isFace = types.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION
    );
    return {
      available: true,
      label: isFace
        ? Platform.OS === 'ios'
          ? 'Face ID lock'
          : 'Face unlock'
        : Platform.OS === 'ios'
        ? 'Touch ID lock'
        : 'Fingerprint lock',
    };
  } catch {
    return { available: false, label: 'Biometric lock' };
  }
}

export async function authenticateBiometric(
  promptMessage = 'Unlock your ISP workspace'
): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Use OTP',
      fallbackLabel: 'Passcode',
      disableDeviceFallback: false,
    });
    return res.success;
  } catch {
    return false;
  }
}
