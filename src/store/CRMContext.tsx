import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActiveRole,
  Area,
  AuditLogEntry,
  AuthSession,
  Bill,
  BillingState,
  Collector,
  CollectorPermissions,
  CRMSettings,
  Customer,
  MandateRecord,
  PaymentMode,
  PaymentRecord,
  PermissionKey,
  Plan,
  PlanTermMonths,
  PLATFORM_PRICING,
  PlatformBillingInfo,
  SecurityPreferences,
  SettlementRecord,
  SuperAdminConfig,
  TenantStatus,
  TenantWorkspace,
  ToastState,
} from '../types/crm';
import {
  createRegisteredTenant,
  createSeedAuditLogs,
  createSeedTenants,
  DEFAULT_COLLECTOR_PERMISSIONS,
  DEFAULT_SUPER_ADMIN,
} from '../data/seed';
import {
  addDaysISO,
  computeBillValidity,
  getTermDays,
  getTodayISO,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { hapticLight, hapticSuccess } from '../utils/haptics';
import {
  authenticateBiometric,
  generateSecureId,
  generateSecureOtp,
  maskPhone,
  normalizePhoneDigits,
  secureDeleteItem,
  secureGetItem,
  secureSetItem,
} from '../utils/security';
import {
  buildBillWhatsAppMessage,
  buildFollowUpWhatsAppMessage,
  formatBillingCycle,
  openWhatsAppChat,
} from '../utils/whatsapp';
import { API_CONFIG } from '../config/api';
import { api, ApiError, SECURE_JWT_KEY } from '../services/api';
import {
  mapAdminTenantSummary,
  mapArea,
  mapAuditLog,
  mapBill,
  mapCollector,
  mapCustomer,
  mapPayment,
  mapPlan,
  mapSettlement,
  mapWorkspacePayload,
} from '../services/mappers';

const DATA_STORAGE_KEY = 'next19_prod_tenants_v1';
const SECURE_SESSION_KEY = 'next19_secure_session_v1';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const OTP_MAX_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 2 * 60 * 1000; // 2 minutes

interface PendingOtpChallenge {
  phoneDigits: string;
  code: string;
  expiresAt: number;
  resendAvailableAt: number;
  attemptsLeft: number;
  purpose: 'login' | 'register';
}

interface PersistedRoot {
  tenants: TenantWorkspace[];
  superAdmin: SuperAdminConfig;
  auditLogs: AuditLogEntry[];
  securityPrefs: SecurityPreferences;
}

export interface RegisterTenantInput {
  businessName: string;
  tagline?: string;
  logoUri?: string;
  brandColor: string;
  ownerName: string;
  ownerPhone: string;
  ownerEmail?: string;
  supportPhone?: string;
  supportEmail?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  gstEnabled?: boolean;
  gstin?: string;
  taxLabel?: string;
  taxRate?: number;
  taxInclusive?: boolean;
  upiId?: string;
  mandateUpiHandle?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
}

export interface CustomerInput {
  userId?: string;
  name: string;
  phone: string;
  address: string;
  areaId: string;
  planId: string;
  termMonths?: PlanTermMonths;
  collectorId: string;
  monthlyAmount: number;
  dueDate: string;
  status: 'paid' | 'unpaid';
  paymentMode?: PaymentMode;
  advanceBalance?: number;
  followUpDate?: string;
  followUpNote?: string;
  notes?: string;
}

export interface CollectorInput {
  name: string;
  phone: string;
  email?: string;
  areaIds: string[];
  permissions?: CollectorPermissions;
}

function computeTaxForAmount(
  amount: number,
  settings: CRMSettings
): {
  taxLabel?: string;
  taxRate?: number;
  taxAmount?: number;
  taxInclusive?: boolean;
  finalAmount: number;
} {
  if (!settings.gstEnabled || !settings.taxRate || settings.taxRate <= 0) {
    return { finalAmount: Math.round(amount) };
  }
  const rate = settings.taxRate;
  if (settings.taxInclusive) {
    const taxAmount = Math.round((amount * rate) / (100 + rate));
    return {
      taxLabel: settings.taxLabel || 'GST',
      taxRate: rate,
      taxAmount,
      taxInclusive: true,
      finalAmount: Math.round(amount),
    };
  }
  const taxAmount = Math.round((amount * rate) / 100);
  return {
    taxLabel: settings.taxLabel || 'GST',
    taxRate: rate,
    taxAmount,
    taxInclusive: false,
    finalAmount: Math.round(amount + taxAmount),
  };
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Constant-time string comparison to reduce timing side-channel risk on OTP verification.
 */
function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

interface CRMContextValue {
  hydrated: boolean;
  superAdmin: SuperAdminConfig;
  isSuperAdmin: boolean;
  impersonatingTenantId: string | null;
  tenants: TenantWorkspace[];
  activeTenant: TenantWorkspace;
  billingState: BillingState;
  platformBilling: PlatformBillingInfo;
  session: AuthSession | null;
  lockedByBiometrics: boolean;
  securityPrefs: SecurityPreferences;
  auditLogs: AuditLogEntry[];

  settings: CRMSettings;
  areas: Area[];
  plans: Plan[];
  collectors: Collector[];
  customers: Customer[];
  visibleCustomers: Customer[];
  bills: Bill[];
  payments: PaymentRecord[];
  settlements: SettlementRecord[];
  activeRole: ActiveRole;
  activeCollector: Collector | null;
  toast: ToastState | null;
  dismissToast: () => void;

  // OTP-Only Auth & ₹1 Mandate Trial Registration
  requestLoginOtp: (phone: string) => Promise<{
    ok: boolean;
    error?: string;
    sandboxOtp?: string;
    cooldownSeconds?: number;
    rolePreview?: string;
  }>;
  verifyLoginOtp: (
    phone: string,
    code: string,
    options?: { deferSession?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  requestRegistrationOtp: (phone: string) => Promise<{
    ok: boolean;
    error?: string;
    sandboxOtp?: string;
    cooldownSeconds?: number;
  }>;
  completeRegistrationWithMandate: (
    input: RegisterTenantInput,
    otpCode: string,
    mandateUpiHandle: string,
    options?: { deferSession?: boolean }
  ) => Promise<{ ok: boolean; error?: string }>;
  commitPendingSession: () => void;
  logout: () => Promise<void>;
  unlockWithBiometrics: () => Promise<boolean>;
  updateSecurityPrefs: (patch: Partial<SecurityPreferences>) => void;

  // Mandate & Subscription Actions
  toggleMandateAutoDebit: (enabled: boolean) => void;
  cancelOwnMandate: () => void;

  // Super Admin Actions
  createTenantAdmin: (input: {
    businessName: string;
    ownerName: string;
    ownerEmail: string;
    ownerPhone: string;
    city?: string;
    durationMonths: 1 | 3 | 6 | 12;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateTenantAdmin: (
    tenantId: string,
    patch: {
      status?: TenantStatus;
      renewalDate?: string;
      addMonths?: 1 | 3 | 6 | 12;
      adminNotes?: string;
      mandateStatus?: MandateRecord['status'];
    }
  ) => void;
  deleteTenant: (tenantId: string) => void;
  impersonateTenant: (tenantId: string) => void;
  exitImpersonation: () => void;
  updateSuperAdminConfig: (patch: Partial<SuperAdminConfig>) => void;
  updatePlatformBilling: (patch: {
    platformName?: string;
    upiId?: string;
    upiPayeeName?: string;
    whatsapp?: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  // Permissions
  isAdmin: boolean;
  can: (permission: PermissionKey) => boolean;
  setActiveRole: (role: ActiveRole) => void;

  // Lookups
  getArea: (id: string) => Area | undefined;
  getPlan: (id: string) => Plan | undefined;
  getCollector: (id: string) => Collector | undefined;
  getCustomer: (id: string) => Customer | undefined;
  getBill: (id: string) => Bill | undefined;
  fetchCustomerBills: (customerId: string, months?: number) => Promise<Bill[]>;
  refreshWorkspace: () => Promise<void>;
  fetchActivityLogs: (actorFilter?: string) => Promise<AuditLogEntry[]>;

  // CRM Actions
  markCustomerPaid: (
    customerId: string,
    mode: PaymentMode,
    options?: {
      silent?: boolean;
      onOpenBill?: (billId: string) => void;
      amountOverride?: number;
      termMonthsOverride?: PlanTermMonths;
    }
  ) => Bill | null;
  markCustomerUnpaid: (customerId: string) => boolean;
  toggleCustomerQuick: (customerId: string) => void;
  recordAdvance: (
    customerId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => boolean;
  updateFollowUp: (
    customerId: string,
    followUpDate?: string,
    followUpNote?: string
  ) => boolean;
  sendBillOnWhatsApp: (billId: string) => Promise<void>;
  sendFollowUpOnWhatsApp: (
    customerId: string,
    includeQr: boolean
  ) => Promise<void>;

  addCustomer: (input: CustomerInput) => Customer | null;
  updateCustomer: (customerId: string, patch: Partial<CustomerInput>) => boolean;
  deleteCustomer: (customerId: string) => boolean;

  addCollector: (input: CollectorInput) => Collector;
  updateCollector: (
    collectorId: string,
    patch: Partial<Pick<Collector, 'name' | 'phone' | 'areaIds' | 'active'>>
  ) => void;
  toggleCollectorPermission: (
    collectorId: string,
    permission: PermissionKey
  ) => void;
  settleCollectorCash: (collectorId: string, amount: number, note?: string) => void;

  addPlan: (plan: Omit<Plan, 'id'>) => Plan;
  updatePlan: (planId: string, patch: Partial<Omit<Plan, 'id'>>) => void;
  deletePlan: (planId: string) => void;

  addArea: (name: string, code: string) => Area;
  deleteArea: (areaId: string) => void;

  updateSettings: (patch: Partial<CRMSettings>) => void;
  resetDemoData: () => Promise<void>;
}

const CRMContext = createContext<CRMContextValue | null>(null);

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const seedTenants = useMemo(() => createSeedTenants(), []);
  const seedLogs = useMemo(() => createSeedAuditLogs(), []);

  const [hydrated, setHydrated] = useState(false);
  const [superAdmin, setSuperAdmin] = useState<SuperAdminConfig>(DEFAULT_SUPER_ADMIN);
  const [tenants, setTenants] = useState<TenantWorkspace[]>(seedTenants);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(seedLogs);
  const [securityPrefs, setSecurityPrefs] = useState<SecurityPreferences>({
    biometricLockEnabled: false,
    sessionTimeoutMinutes: 30,
  });
  const [session, setSession] = useState<AuthSession | null>(null);
  const [billingState, setBillingState] = useState<BillingState>({
    mode: 'active',
    renewalDate: null,
    daysPastDue: 0,
    graceDaysLeft: 7,
    daysUntilRenewal: 30,
  });
  const [platformBilling, setPlatformBilling] = useState<PlatformBillingInfo>({
    upiId: '',
    payeeName: 'Next 19',
    whatsapp: DEFAULT_SUPER_ADMIN.phone,
    monthlyPrice: PLATFORM_PRICING.monthlyPrice,
    graceDays: 7,
  });
  const [lockedByBiometrics, setLockedByBiometrics] = useState(false);
  const [impersonatingTenantId, setImpersonatingTenantId] = useState<string | null>(null);
  const [activeRole, setActiveRoleState] = useState<ActiveRole>({ type: 'admin' });
  const [toast, setToast] = useState<ToastState | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collectorsRef = useRef<Collector[]>([]);
  const otpChallengesRef = useRef<Map<string, PendingOtpChallenge>>(new Map());

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);
  const lockoutMapRef = useRef<Map<string, number>>(new Map());
  const billHistoryCacheRef = useRef<Map<string, Bill>>(new Map());
  const lastSyncAtRef = useRef<number>(Date.now());
  const pendingSessionRef = useRef<{
    session: AuthSession;
    role: ActiveRole;
    toastMsg?: string;
  } | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      options?: {
        actionLabel?: string;
        secondaryActionLabel?: string;
        onAction?: () => void;
        onSecondaryAction?: () => void;
        durationMs?: number;
      }
    ) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      const id = Date.now();
      setToast({
        id,
        message,
        actionLabel: options?.actionLabel,
        secondaryActionLabel: options?.secondaryActionLabel,
        onAction: options?.onAction,
        onSecondaryAction: options?.onSecondaryAction,
      });
      toastTimerRef.current = setTimeout(() => {
        setToast((curr) => (curr && curr.id === id ? null : curr));
      }, options?.durationMs ?? 4200);
    },
    []
  );

  const commitPendingSession = useCallback(() => {
    const pending = pendingSessionRef.current;
    if (!pending) return;
    pendingSessionRef.current = null;
    setSession(pending.session);
    setImpersonatingTenantId(null);
    setLockedByBiometrics(false);
    setActiveRoleState(pending.role);
    if (pending.toastMsg) {
      showToast(pending.toastMsg);
    }
  }, [showToast]);

  const appendAudit = useCallback(
    (
      event: string,
      role: AuditLogEntry['role'],
      actor: string,
      tenantId?: string
    ) => {
      const entry: AuditLogEntry = {
        id: makeId('aud'),
        timestamp: new Date().toISOString(),
        actor,
        role,
        event,
        tenantId,
      };
      setAuditLogs((list) => [entry, ...list].slice(0, 120));
    },
    []
  );

  const resetSessionState = useCallback(() => {
    setSession(null);
    setImpersonatingTenantId(null);
    setLockedByBiometrics(false);
    setActiveRoleState({ type: 'admin' });
    setAuditLogs([]);
    setBillingState({
      mode: 'active',
      renewalDate: null,
      daysPastDue: 0,
      graceDaysLeft: 7,
      daysUntilRenewal: 30,
    });
    if (API_CONFIG.isConfigured) {
      setTenants([]);
    }
    pendingSessionRef.current = null;
    billHistoryCacheRef.current.clear();
    otpChallengesRef.current.clear();
    lockoutMapRef.current.clear();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
    Promise.all([
      secureDeleteItem(SECURE_SESSION_KEY).catch(() => { }),
      secureDeleteItem(SECURE_JWT_KEY).catch(() => { }),
    ]).catch(() => { });
  }, []);

  // Helper: refresh strictly scoped state from the live PostgreSQL API
  const syncFromRemote = useCallback(
    async (
      role: AuthSession['role'],
      tokenOverride?: string
    ): Promise<{ ok: boolean; error?: string; status?: number }> => {
      if (!API_CONFIG.isConfigured) return { ok: true };
      try {
        if (role === 'superadmin') {
          const res = await api.fetchAdminTenants(tokenOverride);
          setTenants((res.tenants || []).map(mapAdminTenantSummary));
          setAuditLogs((res.auditLogs || []).map(mapAuditLog));
          if (res.platformBilling) setPlatformBilling(res.platformBilling);
        } else {
          const res = await api.fetchWorkspace(tokenOverride);
          const mapped = mapWorkspacePayload(res);
          // Security: hold ONLY this tenant's workspace in memory when connected to live API!
          setTenants([mapped.tenant]);
          setAuditLogs(mapped.auditLogs);
          if (mapped.billing) setBillingState(mapped.billing);
          if (mapped.platformBilling) setPlatformBilling(mapped.platformBilling);
        }
        lastSyncAtRef.current = Date.now();
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          resetSessionState();
          return { ok: false, status: err.status, error: err.message };
        }
        return {
          ok: false,
          status: err instanceof ApiError ? err.status : 0,
          error: err instanceof Error ? err.message : 'Could not load workspace.',
        };
      }
    },
    [resetSessionState]
  );

  // Hydrate data + encrypted session from SecureStore
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rawData, rawSession, rawJwt] = await Promise.all([
          AsyncStorage.getItem(DATA_STORAGE_KEY),
          secureGetItem(SECURE_SESSION_KEY),
          secureGetItem(SECURE_JWT_KEY),
        ]);
        let prefs: SecurityPreferences = {
          biometricLockEnabled: false,
          sessionTimeoutMinutes: 30,
        };
        if (rawData && mounted && !API_CONFIG.isConfigured) {
          const parsed = JSON.parse(rawData) as Partial<PersistedRoot>;
          if (parsed.superAdmin) setSuperAdmin(parsed.superAdmin);
          if (Array.isArray(parsed.auditLogs)) setAuditLogs(parsed.auditLogs);
          if (parsed.securityPrefs) {
            prefs = parsed.securityPrefs;
            setSecurityPrefs(prefs);
          }
          if (Array.isArray(parsed.tenants) && parsed.tenants.length > 0) {
            setTenants(parsed.tenants);
          }
        } else if (rawData && mounted) {
          const parsed = JSON.parse(rawData) as Partial<PersistedRoot>;
          if (parsed.securityPrefs) {
            prefs = parsed.securityPrefs;
            setSecurityPrefs(prefs);
          }
        }
        if (rawSession && mounted) {
          const parsedSession = JSON.parse(rawSession) as AuthSession;
          if (
            parsedSession.authenticated &&
            new Date(parsedSession.expiresAt).getTime() > Date.now()
          ) {
            setSession(parsedSession);
            setActiveRoleState(
              parsedSession.role === 'collector' && parsedSession.collectorId
                ? { type: 'collector', collectorId: parsedSession.collectorId }
                : { type: 'admin' }
            );
            if (prefs.biometricLockEnabled) {
              setLockedByBiometrics(true);
            }
            if (API_CONFIG.isConfigured && rawJwt) {
              await syncFromRemote(parsedSession.role, rawJwt);
            }
          } else {
            await Promise.all([
              secureDeleteItem(SECURE_SESSION_KEY).catch(() => { }),
              secureDeleteItem(SECURE_JWT_KEY).catch(() => { }),
            ]);
          }
        }
      } catch {
        // Safe fallback
      } finally {
        if (mounted) setHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [syncFromRemote]);

  const refreshWorkspace = useCallback(async () => {
    if (!session || !API_CONFIG.isConfigured) return;
    await syncFromRemote(session.role);
  }, [session, syncFromRemote]);

  // Foreground auto-sync: refreshes live data when returning to the app after >15s
  useEffect(() => {
    if (!session?.authenticated || !API_CONFIG.isConfigured) return;
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active' && Date.now() - lastSyncAtRef.current > 15000) {
        syncFromRemote(session.role);
      }
    });
    return () => sub.remove();
  }, [session?.authenticated, session?.role, syncFromRemote]);

  // Persist workspace data (when live API is active, only store prefs — never multi-tenant data!)
  useEffect(() => {
    if (!hydrated) return;
    if (API_CONFIG.isConfigured) {
      AsyncStorage.setItem(
        DATA_STORAGE_KEY,
        JSON.stringify({ securityPrefs })
      ).catch(() => { });
      return;
    }
    const payload: PersistedRoot = {
      tenants,
      superAdmin,
      auditLogs,
      securityPrefs,
    };
    AsyncStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(payload)).catch(() => { });
  }, [hydrated, tenants, superAdmin, auditLogs, securityPrefs]);

  // Persist session strictly inside SecureStore (Keychain / Keystore)
  useEffect(() => {
    if (!hydrated) return;
    if (session) {
      secureSetItem(SECURE_SESSION_KEY, JSON.stringify(session)).catch(() => { });
    } else {
      secureDeleteItem(SECURE_SESSION_KEY).catch(() => { });
    }
  }, [hydrated, session]);

  const isSuperAdmin = session?.role === 'superadmin';

  const activeTenant = useMemo(() => {
    if (impersonatingTenantId) {
      return (
        tenants.find((t) => t.id === impersonatingTenantId) ??
        tenants[0] ??
        seedTenants[0]
      );
    }
    if (!session?.tenantId) return tenants[0] ?? seedTenants[0];
    return (
      tenants.find((t) => t.id === session.tenantId) ??
      tenants[0] ??
      seedTenants[0]
    );
  }, [impersonatingTenantId, session, tenants, seedTenants]);

  const updateTenant = useCallback(
    (updater: (tenant: TenantWorkspace) => TenantWorkspace) => {
      const targetId = activeTenant.id;
      setTenants((list) =>
        list.map((t) => (t.id === targetId ? updater(t) : t))
      );
    },
    [activeTenant.id]
  );

  const fetchActivityLogs = useCallback(
    async (actorFilter?: string): Promise<AuditLogEntry[]> => {
      const localFallback = () => {
        const scoped =
          session?.role === 'superadmin'
            ? auditLogs
            : auditLogs.filter((l) => l.tenantId === activeTenant.id);
        if (!actorFilter) return scoped.slice(0, 100);
        const q = actorFilter.toLowerCase();
        return scoped
          .filter((l) => l.actor.toLowerCase().includes(q))
          .slice(0, 100);
      };
      if (!API_CONFIG.isConfigured || session?.role !== 'admin') {
        return localFallback();
      }
      try {
        const res = await api.fetchActivity({ limit: 120, actor: actorFilter });
        const mapped = (res?.auditLogs || []).map(mapAuditLog);
        if (!actorFilter) setAuditLogs(mapped);
        return mapped;
      } catch {
        return localFallback();
      }
    },
    [activeTenant.id, auditLogs, session?.role]
  );

  // Strict tenant-scoped read slices
  const settings = activeTenant.settings;
  const areas = activeTenant.areas;
  const plans = activeTenant.plans;
  const collectors = activeTenant.collectors;
  collectorsRef.current = collectors;
  const customers = activeTenant.customers;
  const bills = activeTenant.bills;
  const payments = activeTenant.payments;
  const settlements = activeTenant.settlements;

  // Lookup phone across roles
  const resolveAccountByPhone = useCallback(
    (phoneDigits: string) => {
      if (normalizePhoneDigits(superAdmin.phone) === phoneDigits) {
        return { role: 'superadmin' as const, label: 'Super Admin' };
      }
      for (const t of tenants) {
        if (normalizePhoneDigits(t.settings.ownerPhone) === phoneDigits) {
          return {
            role: 'admin' as const,
            tenant: t,
            label: `${t.settings.businessName} (Owner)`,
          };
        }
      }
      for (const t of tenants) {
        const col = t.collectors.find(
          (c) => normalizePhoneDigits(c.phone) === phoneDigits
        );
        if (col) {
          return {
            role: 'collector' as const,
            tenant: t,
            collector: col,
            label: `${col.name} (${t.settings.businessName})`,
          };
        }
      }
      return null;
    },
    [superAdmin.phone, tenants]
  );

  // 1. Request OTP for Sign In (Email OTP via Resend primary, phone fallback)
  const requestLoginOtp = useCallback(
    async (rawIdentifier: string) => {
      const trimmed = rawIdentifier.trim();
      const isEmail = trimmed.includes('@');
      if (isEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed.toLowerCase())) {
          return { ok: false, error: 'Enter a valid email address.' };
        }
      } else {
        const digits = normalizePhoneDigits(trimmed);
        if (digits.length !== 10) {
          return { ok: false, error: 'Enter a valid email address.' };
        }
      }

      if (API_CONFIG.isConfigured) {
        try {
          const remote = await api.requestOtp(trimmed, 'login');
          hapticLight();
          return {
            ok: true,
            sandboxOtp: remote.sandboxOtp,
            cooldownSeconds: remote.cooldownSeconds ?? 30,
            rolePreview: remote.rolePreview,
          };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Failed to send OTP.' };
        }
      }

      const digits = isEmail ? '' : normalizePhoneDigits(trimmed);
      const lockedUntil = lockoutMapRef.current.get(trimmed.toLowerCase()) ?? 0;
      if (lockedUntil > Date.now()) {
        const secs = Math.ceil((lockedUntil - Date.now()) / 1000);
        return {
          ok: false,
          error: `Too many failed attempts. Try again in ${secs}s.`,
        };
      }
      const match = digits ? resolveAccountByPhone(digits) : null;
      if (!match) {
        return {
          ok: false,
          error: 'No account found. Register your ISP first.',
        };
      }
      const code = await generateSecureOtp();
      otpChallengesRef.current.set(trimmed.toLowerCase(), {
        phoneDigits: trimmed.toLowerCase(),
        code,
        expiresAt: Date.now() + OTP_TTL_MS,
        resendAvailableAt: Date.now() + OTP_RESEND_COOLDOWN_MS,
        attemptsLeft: OTP_MAX_ATTEMPTS,
        purpose: 'login',
      });
      hapticLight();
      return {
        ok: true,
        sandboxOtp: code,
        cooldownSeconds: 30,
        rolePreview: match.label,
      };
    },
    [resolveAccountByPhone]
  );

  // 2. Verify OTP & Create Encrypted Session
  const verifyLoginOtp = useCallback(
    async (
      rawIdentifier: string,
      rawCode: string,
      options?: { deferSession?: boolean }
    ) => {
      const trimmed = rawIdentifier.trim();
      const key = trimmed.includes('@')
        ? trimmed.toLowerCase()
        : normalizePhoneDigits(trimmed);
      const code = rawCode.trim();
      if (API_CONFIG.isConfigured) {
        try {
          const remote = await api.verifyOtp(key, code);
          await secureSetItem(SECURE_JWT_KEY, remote.token);
          const nextSession: AuthSession = {
            authenticated: true,
            sessionToken: remote.token,
            phone: remote.session.phone,
            email: remote.session.email,
            role: remote.session.role,
            tenantId: remote.session.tenantId,
            collectorId: remote.session.collectorId,
            signedInAt: remote.session.signedInAt,
            expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          };
          const nextRole: ActiveRole =
            remote.session.role === 'collector' && remote.session.collectorId
              ? { type: 'collector', collectorId: remote.session.collectorId }
              : { type: 'admin' };
          const syncRes = await syncFromRemote(remote.session.role, remote.token);
          if (!syncRes.ok) {
            return {
              ok: false,
              error: syncRes.error || 'Could not load your workspace. Try again.',
            };
          }
          hapticSuccess();
          if (options?.deferSession) {
            pendingSessionRef.current = { session: nextSession, role: nextRole };
          } else {
            setSession(nextSession);
            setImpersonatingTenantId(null);
            setLockedByBiometrics(false);
            setActiveRoleState(nextRole);
          }
          return { ok: true };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Invalid OTP.' };
        }
      }

      const digits = key;

      const challenge = otpChallengesRef.current.get(digits);
      if (!challenge || challenge.purpose !== 'login') {
        return { ok: false, error: 'Request an OTP first.' };
      }
      if (Date.now() > challenge.expiresAt) {
        otpChallengesRef.current.delete(digits);
        return { ok: false, error: 'OTP expired. Please request a new one.' };
      }
      if (!safeCompare(code, challenge.code)) {
        const left = challenge.attemptsLeft - 1;
        if (left <= 0) {
          otpChallengesRef.current.delete(digits);
          lockoutMapRef.current.set(digits, Date.now() + OTP_LOCKOUT_MS);
          appendAudit(
            'Account temporarily locked (5 invalid OTP attempts)',
            'system',
            maskPhone(digits)
          );
          return {
            ok: false,
            error: 'Too many wrong attempts. Locked for 2 minutes.',
          };
        }
        otpChallengesRef.current.set(digits, {
          ...challenge,
          attemptsLeft: left,
        });
        return {
          ok: false,
          error: `Incorrect OTP. ${left} attempt${left === 1 ? '' : 's'} left.`,
        };
      }

      const match = resolveAccountByPhone(digits);
      if (!match) {
        return { ok: false, error: 'Account no longer exists.' };
      }

      otpChallengesRef.current.delete(digits);
      const token = await generateSecureId('tok');
      const expiresAt = new Date(
        Date.now() + securityPrefs.sessionTimeoutMinutes * 60 * 1000 * 48
      ).toISOString();

      const nextSession: AuthSession = {
        authenticated: true,
        sessionToken: token,
        phone: digits,
        role: match.role,
        tenantId: match.role === 'superadmin' ? undefined : match.tenant.id,
        collectorId: match.role === 'collector' ? match.collector.id : undefined,
        signedInAt: new Date().toISOString(),
        expiresAt,
      };

      const nextRole: ActiveRole =
        match.role === 'collector'
          ? { type: 'collector', collectorId: match.collector.id }
          : { type: 'admin' };
      appendAudit(
        'Signed in via verified OTP',
        match.role,
        maskPhone(digits),
        nextSession.tenantId
      );
      hapticSuccess();
      if (options?.deferSession) {
        pendingSessionRef.current = { session: nextSession, role: nextRole };
      } else {
        setSession(nextSession);
        setImpersonatingTenantId(null);
        setLockedByBiometrics(false);
        setActiveRoleState(nextRole);
      }
      return { ok: true };
    },
    [appendAudit, resolveAccountByPhone, securityPrefs.sessionTimeoutMinutes]
  );

  // 3. Request OTP for New ISP Registration (Email OTP via Resend)
  const requestRegistrationOtp = useCallback(
    async (rawIdentifier: string) => {
      const trimmed = rawIdentifier.trim();
      const isEmail = trimmed.includes('@');
      if (isEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed.toLowerCase())) {
          return { ok: false, error: 'Enter a valid owner email address.' };
        }
      } else {
        const digits = normalizePhoneDigits(trimmed);
        if (digits.length !== 10) {
          return { ok: false, error: 'Enter a valid owner email address.' };
        }
      }
      if (API_CONFIG.isConfigured) {
        try {
          const remote = await api.requestOtp(trimmed, 'register');
          hapticLight();
          return {
            ok: true,
            sandboxOtp: remote.sandboxOtp,
            cooldownSeconds: remote.cooldownSeconds ?? 30,
          };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Failed to send OTP.' };
        }
      }

      const key = isEmail ? trimmed.toLowerCase() : normalizePhoneDigits(trimmed);
      if (!isEmail && resolveAccountByPhone(key)) {
        return {
          ok: false,
          error: 'This phone is already registered. Please sign in with OTP.',
        };
      }
      const code = await generateSecureOtp();
      otpChallengesRef.current.set(key, {
        phoneDigits: key,
        code,
        expiresAt: Date.now() + OTP_TTL_MS,
        resendAvailableAt: Date.now() + OTP_RESEND_COOLDOWN_MS,
        attemptsLeft: OTP_MAX_ATTEMPTS,
        purpose: 'register',
      });
      hapticLight();
      return { ok: true, sandboxOtp: code, cooldownSeconds: 30 };
    },
    [resolveAccountByPhone]
  );

  // 4. Verify Email OTP -> Immediately Activate Full Standard Plan Workspace
  const completeRegistrationWithMandate = useCallback(
    async (
      input: RegisterTenantInput,
      otpCode: string,
      mandateUpiHandle: string,
      options?: { deferSession?: boolean }
    ) => {
      const digits = normalizePhoneDigits(input.ownerPhone);
      const emailNorm = input.ownerEmail?.trim().toLowerCase() || '';
      if (API_CONFIG.isConfigured) {
        try {
          const remote = await api.registerIsp({
            ...input,
            ownerEmail: emailNorm || undefined,
            ownerPhone: digits,
            mandateUpiHandle: mandateUpiHandle?.trim() || undefined,
            otpCode: otpCode.trim(),
          });
          await secureSetItem(SECURE_JWT_KEY, remote.token);
          const syncRes = await syncFromRemote('admin', remote.token);
          if (!syncRes.ok) {
            return {
              ok: false,
              error: syncRes.error || 'Account created, but workspace failed to load. Please sign in.',
            };
          }
          const nextSession: AuthSession = {
            authenticated: true,
            sessionToken: remote.token,
            tenantId: remote.tenantId,
            phone: digits,
            email: emailNorm || undefined,
            role: 'admin',
            signedInAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          };
          hapticSuccess();
          if (options?.deferSession) {
            pendingSessionRef.current = {
              session: nextSession,
              role: { type: 'admin' },
              toastMsg: 'ISP workspace ready · Full plan unlocked',
            };
          } else {
            setSession(nextSession);
            setActiveRoleState({ type: 'admin' });
            setLockedByBiometrics(false);
            showToast('ISP workspace ready · Full plan unlocked');
          }
          return { ok: true };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Registration failed.' };
        }
      }

      const challenge = otpChallengesRef.current.get(digits);
      if (!challenge || challenge.purpose !== 'register') {
        return { ok: false, error: 'Verify your phone with OTP first.' };
      }
      if (Date.now() > challenge.expiresAt) {
        otpChallengesRef.current.delete(digits);
        return { ok: false, error: 'OTP expired. Request a new one.' };
      }
      if (!safeCompare(otpCode.trim(), challenge.code)) {
        return { ok: false, error: 'Invalid OTP code.' };
      }

      otpChallengesRef.current.delete(digits);
      const mandateRef = await generateSecureId('free');
      const workspace = createRegisteredTenant({
        ...input,
        mandateUpiHandle: mandateUpiHandle?.trim() || undefined,
        status: 'active',
        mandateStatus: 'active',
      });
      workspace.mandate.mandateId = mandateRef;
      workspace.mandate.authAmount = 0;
      workspace.mandate.autoDebitEnabled = false;

      const token = await generateSecureId('tok');
      const nextSession: AuthSession = {
        authenticated: true,
        sessionToken: token,
        tenantId: workspace.id,
        phone: digits,
        role: 'admin',
        signedInAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      };

      setTenants((list) => [...list, workspace]);
      appendAudit(
        `Registered ISP "${workspace.settings.businessName}" · Full plan unlocked`,
        'admin',
        maskPhone(digits),
        workspace.id
      );
      hapticSuccess();
      if (options?.deferSession) {
        pendingSessionRef.current = {
          session: nextSession,
          role: { type: 'admin' },
          toastMsg: 'ISP workspace ready · Full plan unlocked',
        };
      } else {
        setSession(nextSession);
        setActiveRoleState({ type: 'admin' });
        setLockedByBiometrics(false);
        showToast('ISP workspace ready · Full plan unlocked');
      }
      return { ok: true };
    },
    [appendAudit, showToast]
  );

  const logout = useCallback(async () => {
    hapticLight();
    resetSessionState();
  }, [resetSessionState]);

  const unlockWithBiometrics = useCallback(async () => {
    const ok = await authenticateBiometric('Unlock your ISP workspace');
    if (ok) {
      setLockedByBiometrics(false);
      hapticSuccess();
    }
    return ok;
  }, []);

  const updateSecurityPrefs = useCallback(
    (patch: Partial<SecurityPreferences>) => {
      setSecurityPrefs((prev) => ({ ...prev, ...patch }));
      showToast('Security preferences saved');
    },
    [showToast]
  );

  const toggleMandateAutoDebit = useCallback(
    (enabled: boolean) => {
      updateTenant((t) => ({
        ...t,
        mandate: { ...t.mandate, autoDebitEnabled: enabled },
      }));
      appendAudit(
        enabled ? 'Auto-debit mandate enabled' : 'Auto-debit mandate paused',
        session?.role ?? 'admin',
        maskPhone(session?.phone ?? ''),
        activeTenant.id
      );
      showToast(enabled ? '₹999 autopay enabled' : 'Autopay paused');
    },
    [activeTenant.id, appendAudit, session, showToast, updateTenant]
  );

  const cancelOwnMandate = useCallback(() => {
    updateTenant((t) => ({
      ...t,
      mandate: {
        ...t.mandate,
        status: 'cancelled',
        autoDebitEnabled: false,
      },
    }));
    appendAudit(
      'Mandate cancelled by ISP owner',
      'admin',
      maskPhone(session?.phone ?? ''),
      activeTenant.id
    );
    showToast('Autopay mandate cancelled');
  }, [activeTenant.id, appendAudit, session, showToast, updateTenant]);

  const handleRemoteError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        resetSessionState();
        showToast('Session expired. Please sign in again.');
        return;
      }
      const msg =
        err instanceof Error ? err.message : 'Sync failed — check connection.';
      showToast(msg);
    },
    [resetSessionState, showToast]
  );

  const createTenantAdmin = useCallback(
    async (input: {
      businessName: string;
      ownerName: string;
      ownerEmail: string;
      ownerPhone: string;
      city?: string;
      durationMonths: 1 | 3 | 6 | 12;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (API_CONFIG.isConfigured && session?.role === 'superadmin') {
        try {
          await api.createAdminTenant(input);
          await syncFromRemote('superadmin');
          hapticSuccess();
          showToast(`Added ${input.businessName} (${input.durationMonths}M active)`);
          return { ok: true };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Could not create ISP account.' };
        }
      }
      const ws = createRegisteredTenant({
        businessName: input.businessName,
        ownerName: input.ownerName,
        supportEmail: input.ownerEmail,
        ownerPhone: input.ownerPhone,
        city: input.city,
        brandColor: '#1E3A5F',
        status: 'active',
        mandateStatus: 'active',
      });
      setTenants((list) => [ws, ...list]);
      hapticSuccess();
      showToast(`Added ${input.businessName}`);
      return { ok: true };
    },
    [session?.role, showToast, syncFromRemote]
  );

  const updateTenantAdmin = useCallback(
    (
      tenantId: string,
      patch: {
        status?: TenantStatus;
        renewalDate?: string;
        addMonths?: 1 | 3 | 6 | 12;
        adminNotes?: string;
        mandateStatus?: MandateRecord['status'];
      }
    ) => {
      hapticLight();
      if (API_CONFIG.isConfigured && session?.role === 'superadmin') {
        api
          .updateAdminTenant(tenantId, {
            status: patch.status,
            renewalDate: patch.renewalDate,
            addMonths: patch.addMonths,
            adminNotes: patch.adminNotes,
          })
          .then(() => syncFromRemote('superadmin'))
          .catch(handleRemoteError);
      }
      if (!patch.addMonths) {
        setTenants((list) =>
          list.map((t) => {
            if (t.id !== tenantId) return t;
            return {
              ...t,
              status: patch.status ?? t.status,
              renewalDate: patch.renewalDate ?? t.renewalDate,
              adminNotes:
                patch.adminNotes !== undefined ? patch.adminNotes : t.adminNotes,
              mandate: patch.mandateStatus
                ? { ...t.mandate, status: patch.mandateStatus }
                : t.mandate,
            };
          })
        );
      }
      showToast(
        patch.addMonths
          ? `Marked ${patch.addMonths}M paid & renewed`
          : 'ISP account updated'
      );
    },
    [handleRemoteError, session?.role, showToast, syncFromRemote]
  );

  const deleteTenant = useCallback(
    (tenantId: string) => {
      hapticLight();
      setTenants((list) => list.filter((t) => t.id !== tenantId));
      if (impersonatingTenantId === tenantId) setImpersonatingTenantId(null);
      if (API_CONFIG.isConfigured && session?.role === 'superadmin') {
        api.deleteAdminTenant(tenantId).catch(handleRemoteError);
      } else {
        appendAudit('Super admin removed ISP workspace', 'superadmin', maskPhone(superAdmin.phone), tenantId);
      }
      showToast('ISP account removed');
    },
    [appendAudit, handleRemoteError, impersonatingTenantId, session?.role, showToast, superAdmin.phone]
  );

  const impersonateTenant = useCallback(
    (tenantId: string) => {
      hapticLight();
      setImpersonatingTenantId(tenantId);
      setActiveRoleState({ type: 'admin' });
      const target = tenants.find((t) => t.id === tenantId);
      if (API_CONFIG.isConfigured && session?.role === 'superadmin') {
        api
          .fetchTenantWorkspaceAdmin(tenantId)
          .then((payload) => {
            const mapped = mapWorkspacePayload(payload);
            setTenants((list) =>
              list.map((t) => (t.id === tenantId ? mapped.tenant : t))
            );
          })
          .catch(handleRemoteError);
      } else {
        appendAudit(
          `Opened support view for ${target?.settings.businessName ?? tenantId}`,
          'superadmin',
          maskPhone(superAdmin.phone),
          tenantId
        );
      }
      if (target) showToast(`Support view: ${target.settings.businessName}`);
    },
    [appendAudit, handleRemoteError, session?.role, showToast, superAdmin.phone, tenants]
  );

  const exitImpersonation = useCallback(() => {
    hapticLight();
    setImpersonatingTenantId(null);
    setActiveRoleState({ type: 'admin' });
  }, []);

  const updateSuperAdminConfig = useCallback(
    (patch: Partial<SuperAdminConfig>) => {
      setSuperAdmin((prev) => ({ ...prev, ...patch }));
      showToast('Platform settings saved');
    },
    [showToast]
  );

  const updatePlatformBilling = useCallback(
    async (patch: {
      platformName?: string;
      upiId?: string;
      upiPayeeName?: string;
      whatsapp?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (patch.platformName) {
        setSuperAdmin((prev) => ({ ...prev, platformName: patch.platformName! }));
      }
      if (API_CONFIG.isConfigured && session?.role === 'superadmin') {
        try {
          const res = await api.updatePlatformSettings(patch);
          if (res?.platformBilling) setPlatformBilling(res.platformBilling);
          hapticSuccess();
          showToast('Renewal UPI & platform settings saved');
          return { ok: true };
        } catch (err: any) {
          return { ok: false, error: err?.message || 'Could not save settings.' };
        }
      }
      setPlatformBilling((prev) => ({
        ...prev,
        ...(patch.platformName ? { platformName: patch.platformName } : {}),
        ...(patch.upiId !== undefined ? { upiId: patch.upiId } : {}),
        ...(patch.upiPayeeName !== undefined ? { payeeName: patch.upiPayeeName } : {}),
        ...(patch.whatsapp !== undefined ? { whatsapp: patch.whatsapp } : {}),
      }));
      showToast('Renewal UPI settings saved');
      return { ok: true };
    },
    [session?.role, showToast]
  );

  const isAdmin = activeRole.type === 'admin';

  const activeCollector = useMemo(() => {
    if (activeRole.type !== 'collector' || !activeRole.collectorId) return null;
    return collectors.find((c) => c.id === activeRole.collectorId) ?? null;
  }, [activeRole, collectors]);

  const can = useCallback(
    (permission: PermissionKey) => {
      if (isAdmin) return true;
      if (!activeCollector) return false;
      return Boolean(activeCollector.permissions[permission]);
    },
    [isAdmin, activeCollector]
  );

  const visibleCustomers = useMemo(() => {
    if (isAdmin) return customers;
    if (!activeCollector) return [];
    if (activeCollector.permissions.view_all_customers) return customers;
    return customers.filter(
      (c) =>
        c.collectorId === activeCollector.id ||
        activeCollector.areaIds.includes(c.areaId)
    );
  }, [isAdmin, activeCollector, customers]);

  const setActiveRole = useCallback(
    (role: ActiveRole) => {
      hapticLight();
      setActiveRoleState(role);
      if (role.type === 'admin') {
        showToast('Switched to Owner view');
      } else {
        const col = collectors.find((c) => c.id === role.collectorId);
        if (col) showToast(`Viewing as ${col.name}`);
      }
    },
    [collectors, showToast]
  );

  const getArea = useCallback((id: string) => areas.find((a) => a.id === id), [areas]);
  const getPlan = useCallback((id: string) => plans.find((p) => p.id === id), [plans]);
  const getCollector = useCallback(
    (id: string) => collectors.find((c) => c.id === id),
    [collectors]
  );
  const getCustomer = useCallback(
    (id: string) => customers.find((c) => c.id === id),
    [customers]
  );
  const getBill = useCallback(
    (id: string) => bills.find((b) => b.id === id) ?? billHistoryCacheRef.current.get(id),
    [bills]
  );

  const fetchCustomerBills = useCallback(
    async (customerId: string, months = 12): Promise<Bill[]> => {
      const cutoffDate = new Date();
      const origDay = cutoffDate.getDate();
      cutoffDate.setDate(1);
      cutoffDate.setMonth(cutoffDate.getMonth() - months);
      const maxDay = new Date(
        cutoffDate.getFullYear(),
        cutoffDate.getMonth() + 1,
        0
      ).getDate();
      cutoffDate.setDate(Math.min(origDay, maxDay));
      const cutoffIso = `${cutoffDate.getFullYear()}-${String(
        cutoffDate.getMonth() + 1
      ).padStart(2, '0')}-${String(cutoffDate.getDate()).padStart(2, '0')}`;
      const localFallback = () =>
        bills
          .filter(
            (b) => b.customerId === customerId && b.issuedDate >= cutoffIso
          )
          .sort((a, b) => (b.issuedAt || b.issuedDate).localeCompare(a.issuedAt || a.issuedDate));

      if (!API_CONFIG.isConfigured || session?.role === 'superadmin') {
        return localFallback();
      }

      try {
        const res = await api.fetchCustomerBills(customerId, months);
        const mapped = (res?.bills || []).map(mapBill);
        for (const b of mapped) {
          billHistoryCacheRef.current.set(b.id, b);
        }
        return mapped;
      } catch {
        return localFallback();
      }
    },
    [bills, session?.role]
  );

  const sendBillOnWhatsApp = useCallback(
    async (billId: string) => {
      const bill = bills.find((b) => b.id === billId) ?? billHistoryCacheRef.current.get(billId);
      if (!bill) return;
      const sentAt = new Date().toISOString();
      const msg = buildBillWhatsAppMessage(bill, settings);
      const opened = await openWhatsAppChat(bill.customerPhone, msg, settings.countryCode);
      if (!opened) {
        showToast('Could not open WhatsApp on this device');
        return;
      }
      if (billHistoryCacheRef.current.has(billId)) {
        billHistoryCacheRef.current.set(billId, { ...bill, whatsappSentAt: sentAt });
      }
      updateTenant((t) => ({
        ...t,
        bills: t.bills.map((b) =>
          b.id === billId ? { ...b, whatsappSentAt: sentAt } : b
        ),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.markBillSent(billId).catch(() => { });
      }
      showToast(`WhatsApp opened for ${bill.billNumber}`);
    },
    [bills, session?.role, settings, updateTenant, showToast]
  );

  const sendFollowUpOnWhatsApp = useCallback(
    async (customerId: string, includeQr: boolean) => {
      if (!can('manage_followups')) {
        showToast('Follow-up actions disabled for your role');
        return;
      }
      const customer = customers.find((c) => c.id === customerId);
      if (!customer) return;
      const plan = plans.find((p) => p.id === customer.planId);
      const msg = buildFollowUpWhatsAppMessage({
        customer,
        plan,
        settings,
        includeQrDetails: includeQr,
      });
      const opened = await openWhatsAppChat(customer.phone, msg, settings.countryCode);
      if (!opened) {
        showToast('Could not open WhatsApp on this device');
        return;
      }
      const nowIso = new Date().toISOString();
      updateTenant((t) => ({
        ...t,
        customers: t.customers.map((c) =>
          c.id === customerId
            ? {
              ...c,
              lastReminderSentAt: nowIso,
              ...(includeQr ? { lastQrSentAt: nowIso } : {}),
            }
            : c
        ),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.markReminderSent(customerId, includeQr).catch(() => { });
      }
      showToast(
        includeQr
          ? `Payment QR & reminder sent to ${customer.userId}`
          : `Follow-up sent to ${customer.userId}`
      );
    },
    [can, customers, plans, session?.role, settings, updateTenant, showToast]
  );

  const markCustomerUnpaid = useCallback(
    (customerId: string): boolean => {
      if (!can('undo_payment')) {
        showToast('No permission to revert payments');
        return false;
      }
      const prev = customers.find((c) => c.id === customerId);
      if (!prev || prev.status === 'unpaid') return false;

      const wasOffline = prev.paymentMode === 'offline';
      const paidColId = prev.paidByCollectorId ?? prev.collectorId;
      const voidedBillId = prev.latestBillId;

      hapticLight();
      updateTenant((t) => {
        const idx = t.payments.findIndex(
          (p) => p.customerId === customerId && p.kind === 'bill'
        );
        return {
          ...t,
          customers: t.customers.map((c) =>
            c.id === customerId
              ? {
                ...c,
                status: 'unpaid',
                paymentMode: undefined,
                paidDate: undefined,
                paidByCollectorId: undefined,
                latestBillId: undefined,
                validTill: undefined,
              }
              : c
          ),
          bills: voidedBillId
            ? t.bills.map((b) =>
              b.id === voidedBillId ? { ...b, status: 'void' } : b
            )
            : t.bills,
          collectors: wasOffline
            ? t.collectors.map((col) =>
              col.id === paidColId
                ? {
                  ...col,
                  unsettledCash: Math.max(
                    0,
                    col.unsettledCash - prev.monthlyAmount
                  ),
                }
                : col
            )
            : t.collectors,
          payments:
            idx === -1
              ? t.payments
              : [...t.payments.slice(0, idx), ...t.payments.slice(idx + 1)],
        };
      });

      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .unpayCustomer(customerId)
          .then((res) => {
            if (res?.customer) {
              const mapped = mapCustomer(res.customer);
              updateTenant((t) => ({
                ...t,
                customers: t.customers.map((c) => (c.id === customerId ? mapped : c)),
              }));
            }
          })
          .catch(handleRemoteError);
      } else {
        appendAudit(
          `Reverted payment for ${prev.userId}`,
          session?.role ?? 'admin',
          maskPhone(session?.phone ?? ''),
          activeTenant.id
        );
      }

      showToast(`${prev.userId} reverted to unpaid`, {
        actionLabel: 'Undo',
        onAction: () => {
          const prevPaidMode = prev.paymentMode ?? 'offline';
          const restoredAmount = computeTaxForAmount(prev.monthlyAmount, settings).finalAmount;
          updateTenant((t) => ({
            ...t,
            customers: t.customers.map((c) => (c.id === customerId ? prev : c)),
            bills: voidedBillId
              ? t.bills.map((b) =>
                b.id === voidedBillId ? { ...b, status: 'paid' } : b
              )
              : t.bills,
            collectors: wasOffline
              ? t.collectors.map((col) =>
                col.id === paidColId
                  ? {
                    ...col,
                    unsettledCash: col.unsettledCash + restoredAmount,
                  }
                  : col
              )
              : t.collectors,
          }));
          if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
            api
              .payCustomer(customerId, {
                mode: prevPaidMode,
                amountOverride: prev.monthlyAmount,
                termMonthsOverride: prev.termMonths,
              })
              .then(() => syncFromRemote(session!.role))
              .catch(handleRemoteError);
          }
          dismissToast();
        },
      });
      return true;
    },
    [
      activeTenant.id,
      appendAudit,
      can,
      customers,
      dismissToast,
      handleRemoteError,
      session,
      settings,
      showToast,
      syncFromRemote,
      updateTenant,
    ]
  );

  const markCustomerPaid = useCallback(
    (
      customerId: string,
      mode: PaymentMode,
      options?: {
        silent?: boolean;
        onOpenBill?: (billId: string) => void;
        amountOverride?: number;
        termMonthsOverride?: PlanTermMonths;
      }
    ): Bill | null => {
      const permKey: PermissionKey =
        mode === 'offline' ? 'collect_offline' : 'collect_online';
      if (!can(permKey)) {
        showToast(
          mode === 'offline'
            ? 'Offline collection disabled for your role'
            : 'Online collection disabled for your role'
        );
        return null;
      }

      const target = customers.find((c) => c.id === customerId);
      if (!target) return null;

      const today = getTodayISO();
      const collectorId = activeCollector?.id ?? target.collectorId;
      const wasPaid = target.status === 'paid';
      const prevMode = target.paymentMode;
      const prevCollectorId = target.paidByCollectorId ?? target.collectorId;
      const prevAmount = target.monthlyAmount;
      const nextTerm: PlanTermMonths =
        options?.termMonthsOverride ?? target.termMonths ?? 1;
      const nextAmount =
        options?.amountOverride !== undefined &&
          Number.isFinite(options.amountOverride) &&
          options.amountOverride > 0
          ? Math.round(options.amountOverride)
          : target.monthlyAmount;
      const hasValueChange =
        nextAmount !== target.monthlyAmount || nextTerm !== target.termMonths;

      if (wasPaid && prevMode === mode && !hasValueChange) {
        return target.latestBillId
          ? bills.find((b) => b.id === target.latestBillId) ?? null
          : null;
      }

      hapticSuccess();

      const area = areas.find((a) => a.id === target.areaId);
      const plan = plans.find((p) => p.id === target.planId);
      const col = collectors.find((x) => x.id === collectorId);
      const baseAmount = plan ? plan.price * nextTerm : nextAmount;
      const discountAmount = Math.max(0, baseAmount - nextAmount);
      const taxInfo = computeTaxForAmount(nextAmount, settings);
      const existingBill =
        wasPaid && target.latestBillId
          ? bills.find((b) => b.id === target.latestBillId)
          : undefined;

      const validity = existingBill
        ? nextTerm !== existingBill.termMonths
          ? computeBillValidity(nextTerm, existingBill.validFrom)
          : { validFrom: existingBill.validFrom, validTill: existingBill.validTill }
        : computeBillValidity(nextTerm, target.dueDate);

      const bill: Bill = existingBill
        ? {
          ...existingBill,
          mode,
          collectorId,
          collectorName: col?.name ?? settings.ownerName,
          termMonths: nextTerm,
          amount: taxInfo.finalAmount,
          baseAmount: discountAmount > 0 ? baseAmount : undefined,
          discountAmount: discountAmount > 0 ? discountAmount : undefined,
          taxLabel: taxInfo.taxLabel,
          taxRate: taxInfo.taxRate,
          taxAmount: taxInfo.taxAmount,
          taxInclusive: taxInfo.taxInclusive,
          validFrom: validity.validFrom,
          validTill: validity.validTill,
        }
        : {
          id: makeId('bill'),
          tenantId: activeTenant.id,
          billNumber: `${settings.billPrefix}-${settings.nextBillNumber}`,
          customerId: target.id,
          customerUserId: target.userId,
          customerName: target.name,
          customerPhone: target.phone,
          customerAddress: target.address,
          areaName: area?.name ?? 'Zone',
          planName: plan?.name ?? 'Plan',
          speedMbps: plan?.speedMbps ?? 100,
          termMonths: nextTerm,
          baseAmount: discountAmount > 0 ? baseAmount : undefined,
          discountAmount: discountAmount > 0 ? discountAmount : undefined,
          taxLabel: taxInfo.taxLabel,
          taxRate: taxInfo.taxRate,
          taxAmount: taxInfo.taxAmount,
          taxInclusive: taxInfo.taxInclusive,
          amount: taxInfo.finalAmount,
          mode,
          collectorId,
          collectorName: col?.name ?? settings.ownerName,
          billingCycle: formatBillingCycle(),
          validFrom: validity.validFrom,
          validTill: validity.validTill,
          issuedDate: today,
          issuedAt: new Date().toISOString(),
          status: 'paid',
        };

      const prevBilledTotal = computeTaxForAmount(prevAmount, settings).finalAmount;
      const nextBilledTotal = taxInfo.finalAmount;
      updateTenant((t) => {
        const nextBills = existingBill
          ? t.bills.map((b) => (b.id === existingBill.id ? bill : b))
          : [bill, ...t.bills];
        const targetPayIdx = wasPaid
          ? t.payments.findIndex(
              (x) => x.customerId === customerId && x.kind === 'bill'
            )
          : -1;
        const nextPayments = wasPaid
          ? t.payments.map((p, idx) =>
            idx === targetPayIdx
              ? {
                ...p,
                amount: nextBilledTotal,
                mode,
                collectorId,
                billId: bill.id,
                date: today,
                timestamp: new Date().toISOString(),
              }
              : p
          )
          : [
            {
              id: makeId('pay'),
              tenantId: t.id,
              customerId,
              collectorId,
              amount: nextBilledTotal,
              mode,
              kind: 'bill' as const,
              billId: bill.id,
              date: today,
              timestamp: new Date().toISOString(),
            },
            ...t.payments,
          ];

        return {
          ...t,
          settings: existingBill
            ? t.settings
            : { ...t.settings, nextBillNumber: t.settings.nextBillNumber + 1 },
          bills: nextBills,
          payments: nextPayments,
          customers: t.customers.map((c) =>
            c.id === customerId
              ? {
                ...c,
                status: 'paid',
                paymentMode: mode,
                paidDate: today,
                paidByCollectorId: collectorId,
                latestBillId: bill.id,
                termMonths: nextTerm,
                monthlyAmount: nextAmount,
                validTill: bill.validTill,
                dueDate: bill.validTill,
              }
              : c
          ),
          collectors: t.collectors.map((c) => {
            let cash = c.unsettledCash;
            if (wasPaid && prevMode === 'offline' && c.id === prevCollectorId) {
              cash = Math.max(0, cash - prevBilledTotal);
            }
            if (mode === 'offline' && c.id === collectorId) {
              cash += nextBilledTotal;
            }
            return cash === c.unsettledCash ? c : { ...c, unsettledCash: cash };
          }),
        };
      });

      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .payCustomer(customerId, {
            mode,
            amountOverride: options?.amountOverride,
            termMonthsOverride: options?.termMonthsOverride,
          })
          .then((res) => {
            if (res?.customer && res?.bill) {
              const mappedC = mapCustomer(res.customer);
              const mappedB = mapBill(res.bill);
              const mappedP = res.payment ? mapPayment(res.payment) : null;
              updateTenant((t) => ({
                ...t,
                customers: t.customers.map((c) => (c.id === customerId ? mappedC : c)),
                bills: [
                  mappedB,
                  ...t.bills.filter((b) => b.id !== bill.id && b.id !== mappedB.id),
                ],
                payments: mappedP
                  ? [
                    mappedP,
                    ...t.payments.filter(
                      (p) => p.billId !== bill.id && p.id !== mappedP.id
                    ),
                  ]
                  : t.payments,
              }));
            }
          })
          .catch((err) => {
            handleRemoteError(err);
            syncFromRemote(session!.role);
          });
      }

      if (!options?.silent) {
        const modeLabel = mode === 'offline' ? 'Offline' : 'Online';
        showToast(`Bill ${bill.billNumber} ready · ${modeLabel}`, {
          secondaryActionLabel: options?.onOpenBill ? 'Bill Image' : undefined,
          onSecondaryAction: options?.onOpenBill
            ? () => {
              options.onOpenBill?.(bill.id);
              dismissToast();
            }
            : undefined,
          actionLabel: 'Undo',
          onAction: () => markCustomerUnpaid(customerId),
          durationMs: 5200,
        });
      }

      return bill;
    },
    [
      activeCollector,
      activeTenant.id,
      areas,
      bills,
      can,
      collectors,
      customers,
      dismissToast,
      markCustomerUnpaid,
      plans,
      settings,
      showToast,
      updateTenant,
    ]
  );

  const toggleCustomerQuick = useCallback(
    (customerId: string) => {
      const target = customers.find((c) => c.id === customerId);
      if (!target) return;
      if (target.status === 'paid') {
        markCustomerUnpaid(customerId);
      } else {
        const defaultMode: PaymentMode = can('collect_offline')
          ? 'offline'
          : 'online';
        markCustomerPaid(customerId, defaultMode);
      }
    },
    [can, customers, markCustomerPaid, markCustomerUnpaid]
  );

  const recordAdvance = useCallback(
    (
      customerId: string,
      amount: number,
      mode: PaymentMode,
      note?: string
    ): boolean => {
      if (!can('record_advance')) {
        showToast('Advance collection disabled for your role');
        return false;
      }
      if (!Number.isFinite(amount) || amount <= 0) return false;
      const target = customers.find((c) => c.id === customerId);
      if (!target) return false;
      const collectorId = activeCollector?.id ?? target.collectorId;
      const today = getTodayISO();

      hapticSuccess();
      updateTenant((t) => ({
        ...t,
        customers: t.customers.map((c) =>
          c.id === customerId
            ? { ...c, advanceBalance: c.advanceBalance + amount }
            : c
        ),
        collectors:
          mode === 'offline'
            ? t.collectors.map((col) =>
              col.id === collectorId
                ? { ...col, unsettledCash: col.unsettledCash + amount }
                : col
            )
            : t.collectors,
        payments: [
          {
            id: makeId('pay'),
            tenantId: t.id,
            customerId,
            collectorId,
            amount,
            mode,
            kind: 'advance',
            date: today,
            timestamp: new Date().toISOString(),
            note: note?.trim() || undefined,
          },
          ...t.payments,
        ],
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .recordAdvance(customerId, { amount, mode, note })
          .then(() => syncFromRemote(session!.role))
          .catch(handleRemoteError);
      }
      showToast(
        `Advance ${formatCurrency(amount, settings.currencySymbol)} saved`
      );
      return true;
    },
    [activeCollector, can, customers, settings.currencySymbol, showToast, updateTenant]
  );

  const updateFollowUp = useCallback(
    (customerId: string, followUpDate?: string, followUpNote?: string): boolean => {
      if (!can('manage_followups')) {
        showToast('Follow-up editing disabled for your role');
        return false;
      }
      hapticLight();
      updateTenant((t) => ({
        ...t,
        customers: t.customers.map((c) =>
          c.id === customerId
            ? {
              ...c,
              followUpDate: followUpDate || undefined,
              followUpNote: followUpNote?.trim() || undefined,
            }
            : c
        ),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .updateFollowUp(customerId, {
            followUpDate: followUpDate || null,
            followUpNote: followUpNote?.trim() || null,
          })
          .catch(handleRemoteError);
      }
      showToast(followUpDate ? 'Follow-up saved' : 'Follow-up cleared');
      return true;
    },
    [can, showToast, updateTenant]
  );

  const addCustomer = useCallback(
    (input: CustomerInput): Customer | null => {
      if (!can('add_customer')) {
        showToast('No permission to add customers');
        return null;
      }
      const generatedUserId =
        input.userId?.trim() || `${settings.userPrefix}-${settings.nextUserNumber}`;
      const today = getTodayISO();
      const collectorId =
        input.collectorId || activeCollector?.id || collectors[0]?.id || '';
      const termMonths: PlanTermMonths = input.termMonths ?? 1;
      const newCustomer: Customer = {
        id: makeId('cust'),
        tenantId: activeTenant.id,
        userId: generatedUserId.toUpperCase(),
        name: input.name.trim(),
        phone: input.phone.trim(),
        address: input.address.trim(),
        areaId: input.areaId,
        planId: input.planId,
        termMonths,
        collectorId,
        monthlyAmount: input.monthlyAmount,
        dueDate: input.dueDate,
        status: input.status,
        paymentMode:
          input.status === 'paid' ? input.paymentMode ?? 'offline' : undefined,
        paidDate: input.status === 'paid' ? today : undefined,
        paidByCollectorId: input.status === 'paid' ? collectorId : undefined,
        advanceBalance: input.advanceBalance ?? 0,
        followUpDate: input.followUpDate || undefined,
        followUpNote: input.followUpNote?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: today,
      };

      let initialBill: Bill | null = null;
      if (newCustomer.status === 'paid') {
        const mode = newCustomer.paymentMode ?? 'offline';
        const area = areas.find((a) => a.id === newCustomer.areaId);
        const plan = plans.find((p) => p.id === newCustomer.planId);
        const col = collectors.find((x) => x.id === collectorId);
        const validTill = addDaysISO(getTermDays(termMonths), today);
        const base = plan ? plan.price * termMonths : newCustomer.monthlyAmount;
        const discount = Math.max(0, base - newCustomer.monthlyAmount);
        const taxInfo = computeTaxForAmount(newCustomer.monthlyAmount, settings);
        initialBill = {
          id: makeId('bill'),
          tenantId: activeTenant.id,
          billNumber: `${settings.billPrefix}-${settings.nextBillNumber}`,
          customerId: newCustomer.id,
          customerUserId: newCustomer.userId,
          customerName: newCustomer.name,
          customerPhone: newCustomer.phone,
          customerAddress: newCustomer.address,
          areaName: area?.name ?? 'Zone',
          planName: plan?.name ?? 'Plan',
          speedMbps: plan?.speedMbps ?? 100,
          termMonths,
          baseAmount: discount > 0 ? base : undefined,
          discountAmount: discount > 0 ? discount : undefined,
          taxLabel: taxInfo.taxLabel,
          taxRate: taxInfo.taxRate,
          taxAmount: taxInfo.taxAmount,
          taxInclusive: taxInfo.taxInclusive,
          amount: taxInfo.finalAmount,
          mode,
          collectorId,
          collectorName: col?.name ?? settings.ownerName,
          billingCycle: formatBillingCycle(),
          validFrom: today,
          validTill,
          issuedDate: today,
          issuedAt: new Date().toISOString(),
          status: 'paid',
        };
        newCustomer.latestBillId = initialBill.id;
        newCustomer.validTill = validTill;
        newCustomer.dueDate = validTill;
      }

      hapticSuccess();
      updateTenant((t) => ({
        ...t,
        settings: {
          ...t.settings,
          nextUserNumber: t.settings.nextUserNumber + 1,
          nextBillNumber: initialBill
            ? t.settings.nextBillNumber + 1
            : t.settings.nextBillNumber,
        },
        customers: [newCustomer, ...t.customers],
        bills: initialBill ? [initialBill, ...t.bills] : t.bills,
        payments: initialBill
          ? [
            {
              id: makeId('pay'),
              tenantId: t.id,
              customerId: newCustomer.id,
              collectorId,
              amount: newCustomer.monthlyAmount,
              mode: newCustomer.paymentMode ?? 'offline',
              kind: 'bill',
              billId: initialBill.id,
              date: today,
              timestamp: new Date().toISOString(),
            },
            ...t.payments,
          ]
          : t.payments,
        collectors:
          initialBill && newCustomer.paymentMode === 'offline'
            ? t.collectors.map((col) =>
              col.id === collectorId
                ? {
                  ...col,
                  unsettledCash:
                    col.unsettledCash + newCustomer.monthlyAmount,
                }
                : col
            )
            : t.collectors,
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .createCustomer({
            userId: input.userId?.trim() || undefined,
            name: newCustomer.name,
            phone: newCustomer.phone,
            address: newCustomer.address,
            areaId: newCustomer.areaId || null,
            planId: newCustomer.planId || null,
            collectorId: newCustomer.collectorId || null,
            termMonths: newCustomer.termMonths,
            monthlyAmount: newCustomer.monthlyAmount,
            dueDate: input.dueDate,
            status: newCustomer.status,
            paymentMode: newCustomer.paymentMode,
            advanceBalance: newCustomer.advanceBalance,
            followUpDate: newCustomer.followUpDate || null,
            followUpNote: newCustomer.followUpNote || null,
            notes: newCustomer.notes || null,
          })
          .then(() => syncFromRemote(session!.role))
          .catch((err) => {
            handleRemoteError(err);
            syncFromRemote(session!.role);
          });
      }
      showToast(
        initialBill
          ? `Added ${newCustomer.userId} & created bill`
          : `Added ${newCustomer.name}`
      );
      return newCustomer;
    },
    [activeCollector, activeTenant.id, areas, can, collectors, plans, settings, showToast, updateTenant]
  );

  const updateCustomer = useCallback(
    (customerId: string, patch: Partial<CustomerInput>): boolean => {
      if (!can('edit_customer')) {
        showToast('No permission to edit customers');
        return false;
      }
      hapticLight();
      updateTenant((t) => ({
        ...t,
        customers: t.customers.map((c) => {
          if (c.id !== customerId) return c;
          return {
            ...c,
            ...patch,
            userId: patch.userId ? patch.userId.trim().toUpperCase() : c.userId,
            name: patch.name !== undefined ? patch.name.trim() : c.name,
            phone: patch.phone !== undefined ? patch.phone.trim() : c.phone,
            address: patch.address !== undefined ? patch.address.trim() : c.address,
            notes:
              patch.notes !== undefined ? patch.notes.trim() || undefined : c.notes,
            followUpNote:
              patch.followUpNote !== undefined
                ? patch.followUpNote.trim() || undefined
                : c.followUpNote,
          };
        }),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .updateCustomer(customerId, {
            ...patch,
            areaId: patch.areaId === '' ? null : patch.areaId,
            planId: patch.planId === '' ? null : patch.planId,
            collectorId: patch.collectorId === '' ? null : patch.collectorId,
            followUpDate: patch.followUpDate === '' ? null : patch.followUpDate,
          })
          .catch(handleRemoteError);
      }
      showToast('Customer updated');
      return true;
    },
    [can, showToast, updateTenant]
  );

  const deleteCustomer = useCallback(
    (customerId: string): boolean => {
      if (!isAdmin) {
        showToast('Only the owner can delete customers');
        return false;
      }
      const prev = customers.find((c) => c.id === customerId);
      if (!prev) return false;
      hapticLight();
      updateTenant((t) => ({
        ...t,
        customers: t.customers.filter((c) => c.id !== customerId),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.deleteCustomer(customerId).catch((err) => {
          handleRemoteError(err);
          syncFromRemote(session!.role);
        });
      }
      showToast(`Removed ${prev.name}`);
      return true;
    },
    [customers, isAdmin, showToast, updateTenant]
  );

  const addCollector = useCallback(
    (input: CollectorInput): Collector => {
      const idx = collectors.length + 1;
      const code = `CL-${String(idx).padStart(2, '0')}`;
      const newCol: Collector = {
        id: makeId('col'),
        tenantId: activeTenant.id,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: input.email?.trim().toLowerCase() || undefined,
        code,
        areaIds: input.areaIds,
        active: true,
        joinedDate: getTodayISO(),
        permissions: input.permissions ?? { ...DEFAULT_COLLECTOR_PERMISSIONS },
        unsettledCash: 0,
      };
      hapticSuccess();
      updateTenant((t) => ({ ...t, collectors: [...t.collectors, newCol] }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .createCollector({
            name: newCol.name,
            phone: newCol.phone,
            email: newCol.email || undefined,
            areaIds: newCol.areaIds,
            permissions: newCol.permissions,
          })
          .then((res) => {
            if (res?.collector) {
              const mapped = mapCollector(res.collector);
              updateTenant((t) => ({
                ...t,
                collectors: t.collectors.map((c) => (c.id === newCol.id ? mapped : c)),
              }));
            }
          })
          .catch((err) => {
            handleRemoteError(err);
            syncFromRemote(session!.role);
          });
      } else {
        appendAudit(
          `Added collector ${newCol.name} (${code})`,
          session?.role ?? 'admin',
          maskPhone(session?.phone ?? ''),
          activeTenant.id
        );
      }
      showToast(`Added ${newCol.name} — signs in via OTP`);
      return newCol;
    },
    [activeTenant.id, appendAudit, collectors.length, session, showToast, updateTenant]
  );

  const updateCollector = useCallback(
    (
      collectorId: string,
      patch: Partial<Pick<Collector, 'name' | 'phone' | 'areaIds' | 'active'>>
    ) => {
      updateTenant((t) => ({
        ...t,
        collectors: t.collectors.map((c) =>
          c.id === collectorId ? { ...c, ...patch } : c
        ),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.updateCollector(collectorId, patch as Record<string, unknown>).catch(handleRemoteError);
      }
      showToast('Collector updated');
    },
    [showToast, updateTenant]
  );

  const toggleCollectorPermission = useCallback(
    (collectorId: string, permission: PermissionKey) => {
      hapticLight();
      let nextPerms: CollectorPermissions | null = null;
      const liveTarget = collectorsRef.current.find((c) => c.id === collectorId);
      if (liveTarget) {
        nextPerms = {
          ...liveTarget.permissions,
          [permission]: !liveTarget.permissions[permission],
        };
        collectorsRef.current = collectorsRef.current.map((c) =>
          c.id === collectorId ? { ...c, permissions: nextPerms! } : c
        );
      }
      updateTenant((t) => ({
        ...t,
        collectors: t.collectors.map((c) =>
          c.id === collectorId
            ? {
              ...c,
              permissions: nextPerms ?? {
                ...c.permissions,
                [permission]: !c.permissions[permission],
              },
            }
            : c
        ),
      }));
      if (nextPerms && API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .updateCollector(collectorId, { permissions: nextPerms })
          .catch((err) => {
            handleRemoteError(err);
            if (session?.role) syncFromRemote(session.role);
          });
      }
    },
    [handleRemoteError, session?.role, syncFromRemote, updateTenant]
  );

  const settleCollectorCash = useCallback(
    (collectorId: string, amount: number, note?: string) => {
      if (!Number.isFinite(amount) || amount <= 0) return;
      const col = collectors.find((c) => c.id === collectorId);
      if (!col) return;
      const today = getTodayISO();
      hapticSuccess();
      updateTenant((t) => ({
        ...t,
        collectors: t.collectors.map((c) =>
          c.id === collectorId
            ? {
              ...c,
              unsettledCash: Math.max(0, c.unsettledCash - amount),
              lastSettledDate: today,
            }
            : c
        ),
        settlements: [
          {
            id: makeId('set'),
            tenantId: t.id,
            collectorId,
            amount,
            date: today,
            timestamp: new Date().toISOString(),
            note: note?.trim() || undefined,
          },
          ...t.settlements,
        ],
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .settleCollector(collectorId, amount, note)
          .then((res) => {
            if (res?.settlement) {
              const mappedS = mapSettlement(res.settlement);
              updateTenant((t) => ({
                ...t,
                settlements: [
                  mappedS,
                  ...t.settlements.filter((s) => s.id !== mappedS.id),
                ].slice(0, 100),
              }));
            }
          })
          .catch((err) => {
            handleRemoteError(err);
            syncFromRemote(session!.role);
          });
      }
      showToast(
        `Settled ${formatCurrency(amount, settings.currencySymbol)} from ${col.name}`
      );
    },
    [collectors, settings.currencySymbol, showToast, updateTenant]
  );

  const addPlan = useCallback(
    (plan: Omit<Plan, 'id'>): Plan => {
      const next: Plan = { ...plan, id: makeId('plan'), tenantId: activeTenant.id };
      updateTenant((t) => ({ ...t, plans: [...t.plans, next] }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .createPlan(plan as unknown as Record<string, unknown>)
          .then((res) => {
            if (res?.plan) {
              const mapped = mapPlan(res.plan);
              updateTenant((t) => ({
                ...t,
                plans: t.plans.map((p) => (p.id === next.id ? mapped : p)),
              }));
            }
          })
          .catch(handleRemoteError);
      }
      showToast(`Added plan ${next.name}`);
      return next;
    },
    [activeTenant.id, showToast, updateTenant]
  );

  const updatePlan = useCallback(
    (planId: string, patch: Partial<Omit<Plan, 'id'>>) => {
      updateTenant((t) => ({
        ...t,
        plans: t.plans.map((p) => (p.id === planId ? { ...p, ...patch } : p)),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.updatePlan(planId, patch as Record<string, unknown>).catch(handleRemoteError);
      }
      showToast('Plan updated');
    },
    [showToast, updateTenant]
  );

  const deletePlan = useCallback(
    (planId: string) => {
      const inUse = customers.some((c) => c.planId === planId);
      if (inUse) {
        showToast('Plan is assigned to active customers');
        return;
      }
      updateTenant((t) => ({
        ...t,
        plans: t.plans.filter((p) => p.id !== planId),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.deletePlan(planId).catch((err) => {
          handleRemoteError(err);
          syncFromRemote(session!.role);
        });
      }
      showToast('Plan removed');
    },
    [customers, showToast, updateTenant]
  );

  const addArea = useCallback(
    (name: string, code: string): Area => {
      const next: Area = {
        id: makeId('area'),
        tenantId: activeTenant.id,
        name: name.trim(),
        code: code.trim().toUpperCase().slice(0, 4),
      };
      updateTenant((t) => ({ ...t, areas: [...t.areas, next] }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .createArea(next.name, next.code)
          .then((res) => {
            if (res?.area) {
              const mapped = mapArea(res.area);
              updateTenant((t) => ({
                ...t,
                areas: t.areas.map((a) => (a.id === next.id ? mapped : a)),
              }));
            }
          })
          .catch(handleRemoteError);
      }
      showToast(`Added zone ${next.name}`);
      return next;
    },
    [activeTenant.id, showToast, updateTenant]
  );

  const deleteArea = useCallback(
    (areaId: string) => {
      const inUse = customers.some((c) => c.areaId === areaId);
      if (inUse) {
        showToast('Zone has assigned customers');
        return;
      }
      updateTenant((t) => ({
        ...t,
        areas: t.areas.filter((a) => a.id !== areaId),
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api.deleteArea(areaId).catch((err) => {
          handleRemoteError(err);
          syncFromRemote(session!.role);
        });
      }
      showToast('Zone removed');
    },
    [customers, showToast, updateTenant]
  );

  const updateSettings = useCallback(
    (patch: Partial<CRMSettings>) => {
      if (!isAdmin) {
        showToast('Only the owner can edit business settings');
        return;
      }
      updateTenant((t) => ({
        ...t,
        settings: { ...t.settings, ...patch },
      }));
      if (API_CONFIG.isConfigured && session?.role !== 'superadmin') {
        api
          .updateSettings(patch as Record<string, unknown>)
          .catch(handleRemoteError);
      }
      showToast('Settings saved');
    },
    [isAdmin, showToast, updateTenant]
  );

  const resetDemoData = useCallback(async () => {
    const fresh = createSeedTenants();
    setTenants(fresh);
    setSuperAdmin(DEFAULT_SUPER_ADMIN);
    setAuditLogs(createSeedAuditLogs());
    setImpersonatingTenantId(null);
    setLockedByBiometrics(false);
    setSession(null);
    setActiveRoleState({ type: 'admin' });
    billHistoryCacheRef.current.clear();
    await Promise.all([
      AsyncStorage.removeItem(DATA_STORAGE_KEY).catch(() => { }),
      secureDeleteItem(SECURE_SESSION_KEY).catch(() => { }),
    ]);
  }, []);

  const value = useMemo<CRMContextValue>(
    () => ({
      hydrated,
      superAdmin,
      isSuperAdmin,
      impersonatingTenantId,
      tenants,
      activeTenant,
      billingState,
      platformBilling,
      session,
      lockedByBiometrics,
      securityPrefs,
      auditLogs,
      settings,
      areas,
      plans,
      collectors,
      customers,
      visibleCustomers,
      bills,
      payments,
      settlements,
      activeRole,
      activeCollector,
      toast,
      dismissToast,
      requestLoginOtp,
      verifyLoginOtp,
      requestRegistrationOtp,
      completeRegistrationWithMandate,
      commitPendingSession,
      logout,
      unlockWithBiometrics,
      updateSecurityPrefs,
      toggleMandateAutoDebit,
      cancelOwnMandate,
      createTenantAdmin,
      updateTenantAdmin,
      deleteTenant,
      impersonateTenant,
      exitImpersonation,
      updateSuperAdminConfig,
      updatePlatformBilling,
      isAdmin,
      can,
      setActiveRole,
      getArea,
      getPlan,
      getCollector,
      getCustomer,
      getBill,
      fetchCustomerBills,
      refreshWorkspace,
      fetchActivityLogs,
      markCustomerPaid,
      markCustomerUnpaid,
      toggleCustomerQuick,
      recordAdvance,
      updateFollowUp,
      sendBillOnWhatsApp,
      sendFollowUpOnWhatsApp,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      addCollector,
      updateCollector,
      toggleCollectorPermission,
      settleCollectorCash,
      addPlan,
      updatePlan,
      deletePlan,
      addArea,
      deleteArea,
      updateSettings,
      resetDemoData,
    }),
    [
      hydrated,
      superAdmin,
      isSuperAdmin,
      impersonatingTenantId,
      tenants,
      activeTenant,
      billingState,
      platformBilling,
      session,
      lockedByBiometrics,
      securityPrefs,
      auditLogs,
      settings,
      areas,
      plans,
      collectors,
      customers,
      visibleCustomers,
      bills,
      payments,
      settlements,
      activeRole,
      activeCollector,
      toast,
      dismissToast,
      requestLoginOtp,
      verifyLoginOtp,
      requestRegistrationOtp,
      completeRegistrationWithMandate,
      commitPendingSession,
      logout,
      unlockWithBiometrics,
      updateSecurityPrefs,
      toggleMandateAutoDebit,
      cancelOwnMandate,
      createTenantAdmin,
      updateTenantAdmin,
      deleteTenant,
      impersonateTenant,
      exitImpersonation,
      updateSuperAdminConfig,
      updatePlatformBilling,
      isAdmin,
      can,
      setActiveRole,
      getArea,
      getPlan,
      getCollector,
      getCustomer,
      getBill,
      fetchCustomerBills,
      refreshWorkspace,
      fetchActivityLogs,
      markCustomerPaid,
      markCustomerUnpaid,
      toggleCustomerQuick,
      recordAdvance,
      updateFollowUp,
      sendBillOnWhatsApp,
      sendFollowUpOnWhatsApp,
      addCustomer,
      updateCustomer,
      deleteCustomer,
      addCollector,
      updateCollector,
      toggleCollectorPermission,
      settleCollectorCash,
      addPlan,
      updatePlan,
      deletePlan,
      addArea,
      deleteArea,
      updateSettings,
      resetDemoData,
    ]
  );

  return <CRMContext.Provider value={value}>{children}</CRMContext.Provider>;
};

export function useCRM(): CRMContextValue {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRM must be used within CRMProvider');
  return ctx;
}
