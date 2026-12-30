import {
  Area,
  AuditLogEntry,
  Bill,
  BillingState,
  Collector,
  CRMSettings,
  Customer,
  MandateRecord,
  PaymentRecord,
  Plan,
  PlanTermMonths,
  PLATFORM_PRICING,
  PlatformBillingInfo,
  SettlementRecord,
  TenantWorkspace,
} from '../types/crm';
import { DEFAULT_COLLECTOR_PERMISSIONS } from '../data/seed';

const dateOnly = (v: any): string => {
  if (!v) return '';
  return String(v).slice(0, 10);
};

export function mapArea(row: any): Area {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    code: row.code,
  };
}

export function mapPlan(row: any): Plan {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    speedMbps: Number(row.speed_mbps || 0),
    price: Number(row.price || 0),
    cycleDays: Number(row.cycle_days || 30),
  };
}

export function mapCollector(row: any): Collector {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    phone: row.phone,
    email: row.email || undefined,
    code: row.code,
    areaIds: Array.isArray(row.area_ids) ? row.area_ids : [],
    active: Boolean(row.active),
    joinedDate: dateOnly(row.joined_date),
    permissions: { ...DEFAULT_COLLECTOR_PERMISSIONS, ...(row.permissions || {}) },
    unsettledCash: Number(row.unsettled_cash || 0),
    lastSettledDate: row.last_settled_date ? dateOnly(row.last_settled_date) : undefined,
  };
}

export function mapCustomer(row: any): Customer {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    userId: row.user_id,
    name: row.name,
    phone: row.phone || '',
    address: row.address || '',
    areaId: row.area_id || '',
    planId: row.plan_id || '',
    termMonths: ([1, 3, 6, 12].includes(Number(row.term_months))
      ? Number(row.term_months)
      : 1) as PlanTermMonths,
    collectorId: row.collector_id || '',
    monthlyAmount: Number(row.monthly_amount || 0),
    dueDate: dateOnly(row.due_date),
    validTill: row.valid_till ? dateOnly(row.valid_till) : undefined,
    status: row.status === 'paid' ? 'paid' : 'unpaid',
    paymentMode: row.payment_mode || undefined,
    paidDate: row.paid_date ? dateOnly(row.paid_date) : undefined,
    paidByCollectorId: row.paid_by_collector_id || undefined,
    latestBillId: row.latest_bill_id || undefined,
    advanceBalance: Number(row.advance_balance || 0),
    followUpDate: row.follow_up_date ? dateOnly(row.follow_up_date) : undefined,
    followUpNote: row.follow_up_note || undefined,
    lastReminderSentAt: row.last_reminder_sent_at || undefined,
    lastQrSentAt: row.last_qr_sent_at || undefined,
    notes: row.notes || undefined,
    createdAt: dateOnly(row.created_at),
  };
}

export function mapBill(row: any): Bill {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    billNumber: row.bill_number,
    customerId: row.customer_id,
    customerUserId: row.customer_user_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone || '',
    customerAddress: row.customer_address || '',
    areaName: row.area_name || 'Zone',
    planName: row.plan_name || 'Plan',
    speedMbps: Number(row.speed_mbps || 100),
    termMonths: ([1, 3, 6, 12].includes(Number(row.term_months))
      ? Number(row.term_months)
      : 1) as PlanTermMonths,
    baseAmount: row.base_amount != null ? Number(row.base_amount) : undefined,
    discountAmount: row.discount_amount != null ? Number(row.discount_amount) : undefined,
    taxLabel: row.tax_label || undefined,
    taxRate: row.tax_rate != null ? Number(row.tax_rate) : undefined,
    taxAmount: row.tax_amount != null ? Number(row.tax_amount) : undefined,
    taxInclusive: row.tax_inclusive != null ? Boolean(row.tax_inclusive) : undefined,
    amount: Number(row.amount || 0),
    mode: row.mode === 'online' ? 'online' : 'offline',
    collectorId: row.collector_id || '',
    collectorName: row.collector_name || '',
    billingCycle: row.billing_cycle || '',
    validFrom: dateOnly(row.valid_from),
    validTill: dateOnly(row.valid_till),
    issuedDate: dateOnly(row.issued_date),
    issuedAt: String(row.issued_at || new Date().toISOString()),
    status: row.status === 'void' ? 'void' : 'paid',
    whatsappSentAt: row.whatsapp_sent_at || undefined,
  };
}

export function mapPayment(row: any): PaymentRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    customerId: row.customer_id,
    collectorId: row.collector_id || '',
    amount: Number(row.amount || 0),
    mode: row.mode === 'online' ? 'online' : 'offline',
    kind: row.kind === 'advance' ? 'advance' : 'bill',
    billId: row.bill_id || undefined,
    date: dateOnly(row.date),
    timestamp: String(row.timestamp || new Date().toISOString()),
    note: row.note || undefined,
  };
}

export function mapSettlement(row: any): SettlementRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    collectorId: row.collector_id,
    amount: Number(row.amount || 0),
    date: dateOnly(row.date),
    timestamp: String(row.timestamp || new Date().toISOString()),
    note: row.note || undefined,
  };
}

export function mapAuditLog(row: any): AuditLogEntry {
  return {
    id: row.id,
    tenantId: row.tenant_id || undefined,
    actor: row.actor || 'System',
    role: row.role || 'system',
    event: row.event || '',
    timestamp: String(row.created_at || new Date().toISOString()),
  };
}

export function mapSettings(tenant: any): CRMSettings {
  return {
    businessName: tenant.business_name || 'My ISP',
    tagline: tenant.tagline || 'Broadband & Internet Services',
    logoUri: tenant.logo_url || undefined,
    brandColor: tenant.brand_color || '#1E3A5F',
    ownerName: tenant.owner_name || '',
    ownerPhone: tenant.owner_phone || '',
    ownerEmail: tenant.owner_email || undefined,
    address: tenant.address || '',
    city: tenant.city || '',
    state: tenant.state || '',
    postalCode: tenant.postal_code || '',
    website: tenant.website || '',
    supportEmail: tenant.support_email || '',
    supportPhone: tenant.support_phone || tenant.owner_phone || '',
    gstEnabled: Boolean(tenant.gst_enabled),
    gstin: tenant.gstin || '',
    taxLabel: tenant.tax_label || 'GST',
    taxRate: Number(tenant.tax_rate ?? 18),
    taxInclusive: tenant.tax_inclusive !== false,
    bankName: tenant.bank_name || '',
    bankAccountNumber: tenant.bank_account_number || '',
    bankIfsc: tenant.bank_ifsc || '',
    currencySymbol: tenant.currency_symbol || '₹',
    countryCode: tenant.country_code || '91',
    upiId: tenant.upi_id || '',
    upiPayeeName: tenant.upi_payee_name || tenant.business_name || '',
    billPrefix: tenant.bill_prefix || 'INV',
    userPrefix: tenant.user_prefix || 'ID',
    invoiceTerms: tenant.invoice_terms || '',
    nextUserNumber: Number(tenant.next_user_number || 1001),
    nextBillNumber: Number(tenant.next_bill_number || 1001),
  };
}

export function mapMandate(row: any, tenantRow?: any): MandateRecord {
  const renewal = dateOnly(tenantRow?.renewal_date || row?.next_debit_date);
  return {
    mandateId: row?.mandate_id || `free_access_${tenantRow?.id?.slice?.(0, 6) || '0'}`,
    provider: row?.provider || 'razorpay_upi_autopay',
    status: (row?.status || 'active') as MandateRecord['status'],
    authAmount: Number(row?.auth_amount ?? 0),
    authPaidAt: row?.auth_paid_at || undefined,
    upiHandle: row?.upi_handle || undefined,
    recurringAmount: Number(row?.recurring_amount ?? PLATFORM_PRICING.monthlyPrice),
    trialStartsAt: dateOnly(row?.trial_starts_at || tenantRow?.created_at),
    trialEndsAt: dateOnly(row?.trial_ends_at || renewal),
    nextDebitDate: dateOnly(row?.next_debit_date || renewal),
    lastDebitAt: row?.last_debit_at || undefined,
    lastDebitAmount: row?.last_debit_amount != null ? Number(row.last_debit_amount) : undefined,
    autoDebitEnabled: Boolean(row?.auto_debit_enabled),
  };
}

export function mapWorkspacePayload(payload: any): {
  tenant: TenantWorkspace;
  auditLogs: AuditLogEntry[];
  billing?: BillingState;
  platformBilling?: PlatformBillingInfo;
} {
  if (!payload?.tenant?.id) {
    throw new Error('Malformed workspace response from server.');
  }
  const t = payload.tenant;
  return {
    tenant: {
      id: t.id,
      createdAt: dateOnly(t.created_at),
      status: t.status || 'active',
      mandate: mapMandate(payload.mandate, t),
      saasMonthlyFee: Number(t.saas_monthly_fee || PLATFORM_PRICING.monthlyPrice),
      renewalDate: dateOnly(t.renewal_date),
      adminNotes: t.admin_notes || '',
      settings: mapSettings(t),
      areas: (payload.areas || []).map(mapArea),
      plans: (payload.plans || []).map(mapPlan),
      collectors: (payload.collectors || []).map(mapCollector),
      customers: (payload.customers || []).map(mapCustomer),
      bills: (payload.bills || []).map(mapBill),
      payments: (payload.payments || []).map(mapPayment),
      settlements: (payload.settlements || []).map(mapSettlement),
    },
    auditLogs: (payload.auditLogs || []).map(mapAuditLog),
    billing: payload.billing || undefined,
    platformBilling: payload.platformBilling || undefined,
  };
}

export function mapAdminTenantSummary(row: any): TenantWorkspace {
  return {
    id: row.id,
    createdAt: dateOnly(row.created_at),
    status: row.status || 'active',
    mandate: mapMandate(
      {
        mandate_id: row.mandate_id,
        status: row.mandate_status || 'active',
        upi_handle: row.upi_handle,
        trial_ends_at: row.trial_ends_at,
        next_debit_date: row.next_debit_date,
        auto_debit_enabled: row.auto_debit_enabled,
      },
      row
    ),
    saasMonthlyFee: Number(row.saas_monthly_fee || PLATFORM_PRICING.monthlyPrice),
    renewalDate: dateOnly(row.renewal_date),
    adminNotes: row.admin_notes || '',
    settings: mapSettings(row),
    areas: [],
    plans: [],
    collectors: [],
    customers: [],
    bills: [],
    payments: [],
    settlements: [],
  };
}
