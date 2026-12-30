export type PaymentMode = 'online' | 'offline';

export type PaymentStatus = 'paid' | 'unpaid';

export type PlanTermMonths = 1 | 3 | 6 | 12;

export const PLAN_TERMS: {
  months: PlanTermMonths;
  label: string;
  short: string;
  days: number;
}[] = [
  { months: 1, label: '1 Month', short: '1 mo', days: 30 },
  { months: 3, label: '3 Months', short: '3 mo', days: 90 },
  { months: 6, label: '6 Months', short: '6 mo', days: 180 },
  { months: 12, label: '12 Months', short: '12 mo', days: 365 },
];

export const BRAND_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Forest', hex: '#2E5B4E' },
  { name: 'Graphite', hex: '#1F2421' },
  { name: 'Navy', hex: '#1E3A5F' },
  { name: 'Slate', hex: '#334E68' },
  { name: 'Burgundy', hex: '#6B2D38' },
  { name: 'Espresso', hex: '#4A3728' },
];

/** Single, unified SaaS plan pricing — every ISP gets every feature. */
export const PLATFORM_PRICING = {
  planName: 'Standard Plan',
  monthlyPrice: 999,
  currencySymbol: '₹',
  trialDays: 7,
  mandateAuthAmount: 1, // ₹1 refundable e-Mandate / UPI Autopay verification
} as const;

export interface PlatformPlanTier {
  months: 1 | 3 | 6 | 12;
  price: number;
  regularPrice: number;
  monthlyEquivalent: number;
  discountPct: number;
  badge?: string;
}

export const PLATFORM_PLAN_TIERS: PlatformPlanTier[] = [
  {
    months: 1,
    price: 999,
    regularPrice: 999,
    monthlyEquivalent: 999,
    discountPct: 0,
  },
  {
    months: 3,
    price: 2699,
    regularPrice: 2997,
    monthlyEquivalent: 900,
    discountPct: 10,
    badge: 'Popular',
  },
  {
    months: 6,
    price: 5099,
    regularPrice: 5994,
    monthlyEquivalent: 850,
    discountPct: 15,
  },
  {
    months: 12,
    price: 9590,
    regularPrice: 11988,
    monthlyEquivalent: 799,
    discountPct: 20,
    badge: 'Best Value',
  },
];

export function getPlatformPlanTier(months: 1 | 3 | 6 | 12): PlatformPlanTier {
  return (
    PLATFORM_PLAN_TIERS.find((t) => t.months === months) ??
    PLATFORM_PLAN_TIERS[0]
  );
}

export type CustomerFilter =
  | 'all'
  | 'paid'
  | 'due_today'
  | 'due_tomorrow'
  | 'unpaid'
  | 'followup'
  | 'advance';

export type PaymentModeFilter = 'all' | 'online' | 'offline';

export type PermissionKey =
  | 'collect_offline'
  | 'collect_online'
  | 'record_advance'
  | 'add_customer'
  | 'edit_customer'
  | 'manage_followups'
  | 'view_all_customers'
  | 'view_revenue'
  | 'undo_payment';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
}

export const PERMISSION_DEFINITIONS: PermissionMeta[] = [
  {
    key: 'collect_offline',
    label: 'Collect offline (cash)',
    description: 'Mark bills paid via cash collection',
  },
  {
    key: 'collect_online',
    label: 'Collect online',
    description: 'Mark bills paid via UPI or bank transfer',
  },
  {
    key: 'record_advance',
    label: 'Record advance',
    description: 'Accept and log advance balance payments',
  },
  {
    key: 'add_customer',
    label: 'Add customers',
    description: 'Create new subscriber records',
  },
  {
    key: 'edit_customer',
    label: 'Edit customers',
    description: 'Update contact details, plan, and address',
  },
  {
    key: 'manage_followups',
    label: 'Manage follow-ups',
    description: 'Schedule follow-ups & send reminders',
  },
  {
    key: 'undo_payment',
    label: 'Revert payments',
    description: 'Toggle a paid bill back to unpaid',
  },
  {
    key: 'view_all_customers',
    label: 'View all customers',
    description: 'Access customers outside assigned zones',
  },
  {
    key: 'view_revenue',
    label: 'View full revenue',
    description: 'See total revenue beyond own collections',
  },
];

export type CollectorPermissions = Record<PermissionKey, boolean>;

export interface Area {
  id: string;
  tenantId?: string;
  name: string;
  code: string;
}

export interface Plan {
  id: string;
  tenantId?: string;
  name: string;
  speedMbps: number;
  price: number;
  cycleDays: number;
}

export interface Collector {
  id: string;
  tenantId?: string;
  name: string;
  phone: string; // Contact phone
  email?: string; // Registered email used for Email OTP login
  code: string;
  areaIds: string[];
  active: boolean;
  joinedDate: string;
  permissions: CollectorPermissions;
  unsettledCash: number;
  lastSettledDate?: string;
}

export interface Bill {
  id: string;
  tenantId?: string;
  billNumber: string;
  customerId: string;
  customerUserId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  areaName: string;
  planName: string;
  speedMbps: number;
  termMonths: PlanTermMonths;
  baseAmount?: number;
  discountAmount?: number;
  taxLabel?: string;
  taxRate?: number;
  taxAmount?: number;
  taxInclusive?: boolean;
  amount: number;
  mode: PaymentMode;
  collectorId: string;
  collectorName: string;
  billingCycle: string;
  validFrom: string;
  validTill: string;
  issuedDate: string;
  issuedAt: string;
  status: 'paid' | 'void';
  whatsappSentAt?: string;
}

export interface PaymentRecord {
  id: string;
  tenantId?: string;
  customerId: string;
  collectorId: string;
  amount: number;
  mode: PaymentMode;
  kind: 'bill' | 'advance';
  billId?: string;
  date: string;
  timestamp: string;
  note?: string;
}

export interface SettlementRecord {
  id: string;
  tenantId?: string;
  collectorId: string;
  amount: number;
  date: string;
  timestamp: string;
  note?: string;
}

export interface Customer {
  id: string;
  tenantId?: string;
  userId: string;
  name: string;
  phone: string;
  address: string;
  areaId: string;
  planId: string;
  termMonths: PlanTermMonths;
  collectorId: string;
  monthlyAmount: number;
  dueDate: string;
  validTill?: string;
  status: PaymentStatus;
  paymentMode?: PaymentMode;
  paidDate?: string;
  paidByCollectorId?: string;
  latestBillId?: string;
  advanceBalance: number;
  followUpDate?: string;
  followUpNote?: string;
  lastReminderSentAt?: string;
  lastQrSentAt?: string;
  notes?: string;
  createdAt: string;
}

export interface ActiveRole {
  type: 'admin' | 'collector';
  collectorId?: string;
}

export type TenantStatus = 'trial' | 'active' | 'past_due' | 'suspended';

export interface BillingState {
  mode: 'active' | 'grace_readonly' | 'locked';
  renewalDate: string | null;
  daysPastDue: number;
  graceDaysLeft: number;
  daysUntilRenewal: number;
}

export interface PlatformBillingInfo {
  platformName?: string;
  upiId: string;
  payeeName: string;
  whatsapp: string;
  monthlyPrice: number;
  planPrices?: Record<1 | 3 | 6 | 12, number>;
  graceDays: number;
}

export type MandateStatus =
  | 'pending_mandate'
  | 'trial_active'
  | 'active'
  | 'past_due'
  | 'cancelled';

export interface MandateRecord {
  mandateId: string; // e.g. sub_live_... (Razorpay Subscription / UPI Autopay ID)
  provider: 'razorpay_upi_autopay';
  status: MandateStatus;
  authAmount: number; // ₹1
  authPaidAt?: string; // ISO
  upiHandle?: string; // e.g. skyline@okaxis
  recurringAmount: number; // ₹999
  trialStartsAt: string; // YYYY-MM-DD
  trialEndsAt: string; // YYYY-MM-DD (7 days after auth)
  nextDebitDate: string; // YYYY-MM-DD (first ₹999 auto-debit after trial)
  lastDebitAt?: string;
  lastDebitAmount?: number;
  autoDebitEnabled: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO
  actor: string; // Masked phone or role
  role: 'superadmin' | 'admin' | 'collector' | 'system';
  event: string;
  tenantId?: string;
}

export interface SuperAdminConfig {
  phone: string; // Super Admin phone fallback
  email?: string; // Super Admin Email OTP login
  platformName: string;
}

export interface AuthSession {
  authenticated: boolean;
  sessionToken: string;
  tenantId?: string;
  phone: string;
  email?: string;
  role: 'superadmin' | 'admin' | 'collector';
  collectorId?: string;
  signedInAt: string;
  expiresAt: string;
}

export interface SecurityPreferences {
  biometricLockEnabled: boolean;
  sessionTimeoutMinutes: number;
}

export interface CRMSettings {
  businessName: string;
  tagline: string;
  logoUri?: string;
  brandColor: string;
  ownerName: string;
  ownerPhone: string; // Contact & WhatsApp phone
  ownerEmail?: string; // Registered email for Email OTP login
  address: string;
  city: string;
  state: string;
  postalCode: string;
  website: string;
  supportEmail: string;
  supportPhone: string;

  // Optional Tax / GST configuration
  gstEnabled: boolean;
  gstin: string;
  taxLabel: string;
  taxRate: number;
  taxInclusive: boolean;

  // Optional Bank details for invoice footer
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;

  // Receipt customization
  currencySymbol: string;
  countryCode: string;
  upiId: string;
  upiPayeeName: string;
  billPrefix: string;
  userPrefix: string;
  invoiceTerms: string;

  // Counters
  nextUserNumber: number;
  nextBillNumber: number;
}

export interface TenantWorkspace {
  id: string;
  createdAt: string;
  status: TenantStatus;
  mandate: MandateRecord;
  saasMonthlyFee: number; // Always ₹999 flat introductory plan
  renewalDate: string;
  adminNotes?: string;
  settings: CRMSettings;
  areas: Area[];
  plans: Plan[];
  collectors: Collector[];
  customers: Customer[];
  bills: Bill[];
  payments: PaymentRecord[];
  settlements: SettlementRecord[];
}

export interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  secondaryActionLabel?: string;
  onAction?: () => void;
  onSecondaryAction?: () => void;
}
