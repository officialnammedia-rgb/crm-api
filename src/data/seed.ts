import {
  Area,
  AuditLogEntry,
  Bill,
  Collector,
  CollectorPermissions,
  CRMSettings,
  Customer,
  MandateRecord,
  PaymentRecord,
  Plan,
  PlanTermMonths,
  PLATFORM_PRICING,
  SettlementRecord,
  SuperAdminConfig,
  TenantStatus,
  TenantWorkspace,
} from '../types/crm';
import { addDaysISO, getTermDays, getTodayISO } from '../utils/dates';
import { derivePrefix } from '../utils/format';

export const DEFAULT_SUPER_ADMIN: SuperAdminConfig = {
  phone: '8810541185',
  email: 'ceo.namxdigtal@gmail.com',
  platformName: 'Next 19',
};

export const DEFAULT_COLLECTOR_PERMISSIONS: CollectorPermissions = {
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

export const FULL_COLLECTOR_PERMISSIONS: CollectorPermissions = {
  collect_offline: true,
  collect_online: true,
  record_advance: true,
  add_customer: true,
  edit_customer: true,
  manage_followups: true,
  undo_payment: true,
  view_all_customers: false,
  view_revenue: false,
};

export function createDemoTenant(): TenantWorkspace {
  const today = getTodayISO();
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
  const cycle = new Date().toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });

  const settings: CRMSettings = {
    businessName: 'Skyline Fiber',
    tagline: 'High-Speed Broadband Services',
    logoUri: undefined,
    brandColor: '#1E3A5F',
    ownerName: 'Arjun Mehta',
    ownerPhone: '+91 98450 19190',
    address: '42, 12th Main Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    website: 'skylinefiber.in',
    supportEmail: 'billing@skylinefiber.in',
    supportPhone: '+91 98450 19190',
    gstEnabled: true,
    gstin: '29AABCS1429B1Z5',
    taxLabel: 'GST',
    taxRate: 18,
    taxInclusive: true,
    bankName: 'HDFC Bank',
    bankAccountNumber: '50200048192014',
    bankIfsc: 'HDFC0000184',
    currencySymbol: '₹',
    countryCode: '91',
    upiId: 'skylinefiber@okaxis',
    upiPayeeName: 'Skyline Fiber',
    billPrefix: 'SKY',
    userPrefix: 'SF',
    invoiceTerms:
      'Computer-generated receipt. No physical signature required. Please retain for billing records.',
    nextUserNumber: 1025,
    nextBillNumber: 1011,
  };

  const areas: Area[] = [
    { id: 'area-1', name: 'Indiranagar', code: 'IND' },
    { id: 'area-2', name: 'Koramangala', code: 'KRM' },
    { id: 'area-3', name: 'HSR Layout', code: 'HSR' },
    { id: 'area-4', name: 'Whitefield', code: 'WTF' },
    { id: 'area-5', name: 'Jayanagar', code: 'JYN' },
  ];

  const plans: Plan[] = [
    { id: 'plan-1', name: 'Basic 50', speedMbps: 50, price: 499, cycleDays: 30 },
    { id: 'plan-2', name: 'Home 100', speedMbps: 100, price: 699, cycleDays: 30 },
    { id: 'plan-3', name: 'Fiber 150', speedMbps: 150, price: 899, cycleDays: 30 },
    { id: 'plan-4', name: 'Ultra 300', speedMbps: 300, price: 1299, cycleDays: 30 },
    { id: 'plan-5', name: 'Office 500', speedMbps: 500, price: 2499, cycleDays: 30 },
  ];

  const collectors: Collector[] = [
    {
      id: 'col-1',
      name: 'Rohan Kulkarni',
      phone: '+91 98450 22104',
      code: 'CL-01',
      areaIds: ['area-1', 'area-2'],
      active: true,
      joinedDate: addDaysISO(-420),
      permissions: { ...FULL_COLLECTOR_PERMISSIONS },
      unsettledCash: 2597,
      lastSettledDate: addDaysISO(-3),
    },
    {
      id: 'col-2',
      name: 'Imran Shaikh',
      phone: '+91 98801 44390',
      code: 'CL-02',
      areaIds: ['area-3'],
      active: true,
      joinedDate: addDaysISO(-260),
      permissions: {
        ...DEFAULT_COLLECTOR_PERMISSIONS,
        add_customer: true,
      },
      unsettledCash: 1598,
      lastSettledDate: addDaysISO(-5),
    },
    {
      id: 'col-3',
      name: 'Vikram Nair',
      phone: '+91 97412 88512',
      code: 'CL-03',
      areaIds: ['area-4'],
      active: true,
      joinedDate: addDaysISO(-190),
      permissions: {
        ...DEFAULT_COLLECTOR_PERMISSIONS,
        collect_online: true,
        record_advance: false,
      },
      unsettledCash: 699,
      lastSettledDate: addDaysISO(-2),
    },
    {
      id: 'col-4',
      name: 'Deepak Verma',
      phone: '+91 99002 11765',
      code: 'CL-04',
      areaIds: ['area-5'],
      active: true,
      joinedDate: addDaysISO(-95),
      permissions: {
        ...DEFAULT_COLLECTOR_PERMISSIONS,
        view_all_customers: true,
        view_revenue: false,
      },
      unsettledCash: 499,
      lastSettledDate: addDaysISO(-7),
    },
  ];

  const rawCustomers: Omit<Customer, 'termMonths' | 'validTill'>[] = [
    {
      id: 'cust-1',
      userId: 'SF-1001',
      name: 'Ananya Deshmukh',
      phone: '98451 10201',
      address: '14, 12th Main, HAL 2nd Stage',
      areaId: 'area-1',
      planId: 'plan-3',
      collectorId: 'col-1',
      monthlyAmount: 899,
      dueDate: addDaysISO(-2),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: today,
      paidByCollectorId: 'col-1',
      latestBillId: 'bill-1',
      advanceBalance: 0,
      notes: 'Prefers cash receipt after 6 PM',
      createdAt: addDaysISO(-310),
    },
    {
      id: 'cust-2',
      userId: 'SF-1002',
      name: 'Karthik Reddy',
      phone: '98451 10202',
      address: '202, Cedar Apartments, 4th Block',
      areaId: 'area-2',
      planId: 'plan-4',
      collectorId: 'col-1',
      monthlyAmount: 3599,
      dueDate: addDaysISO(89),
      status: 'paid',
      paymentMode: 'online',
      paidDate: today,
      paidByCollectorId: 'col-1',
      latestBillId: 'bill-2',
      advanceBalance: 500,
      notes: '3-month plan with discount',
      createdAt: addDaysISO(-280),
    },
    {
      id: 'cust-3',
      userId: 'SF-1003',
      name: 'Meera Iyer',
      phone: '98802 33011',
      address: '88, 17th Cross, Sector 2',
      areaId: 'area-3',
      planId: 'plan-2',
      collectorId: 'col-2',
      monthlyAmount: 699,
      dueDate: addDaysISO(-4),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: addDaysISO(-1),
      paidByCollectorId: 'col-2',
      latestBillId: 'bill-3',
      advanceBalance: 0,
      createdAt: addDaysISO(-250),
    },
    {
      id: 'cust-4',
      userId: 'SF-1004',
      name: 'Siddharth Menon',
      phone: '97413 44901',
      address: 'B-404, Lakeview Residency',
      areaId: 'area-4',
      planId: 'plan-5',
      collectorId: 'col-3',
      monthlyAmount: 2499,
      dueDate: addDaysISO(28),
      status: 'paid',
      paymentMode: 'online',
      paidDate: addDaysISO(-2),
      paidByCollectorId: 'col-3',
      latestBillId: 'bill-4',
      advanceBalance: 2499,
      notes: 'Studio office — paid next month in advance',
      createdAt: addDaysISO(-220),
    },
    {
      id: 'cust-5',
      userId: 'SF-1005',
      name: 'Priya Sharma',
      phone: '98451 10205',
      address: '51, Defence Colony',
      areaId: 'area-1',
      planId: 'plan-2',
      collectorId: 'col-1',
      monthlyAmount: 699,
      dueDate: addDaysISO(30),
      status: 'paid',
      paymentMode: 'online',
      paidDate: today,
      paidByCollectorId: 'col-1',
      latestBillId: 'bill-5',
      advanceBalance: 0,
      createdAt: addDaysISO(-200),
    },
    {
      id: 'cust-6',
      userId: 'SF-1006',
      name: 'Nikhil Joshi',
      phone: '98802 33018',
      address: '19, 27th Main, Sector 1',
      areaId: 'area-3',
      planId: 'plan-3',
      collectorId: 'col-2',
      monthlyAmount: 899,
      dueDate: addDaysISO(30),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: today,
      paidByCollectorId: 'col-2',
      latestBillId: 'bill-6',
      advanceBalance: 0,
      createdAt: addDaysISO(-195),
    },
    {
      id: 'cust-7',
      userId: 'SF-1007',
      name: 'Farah Khan',
      phone: '97413 44909',
      address: '301, Maple Heights, ECC Road',
      areaId: 'area-4',
      planId: 'plan-2',
      collectorId: 'col-3',
      monthlyAmount: 699,
      dueDate: addDaysISO(29),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: addDaysISO(-1),
      paidByCollectorId: 'col-3',
      latestBillId: 'bill-7',
      advanceBalance: 0,
      createdAt: addDaysISO(-180),
    },
    {
      id: 'cust-8',
      userId: 'SF-1008',
      name: 'Arvind Rao',
      phone: '99003 55110',
      address: '7, 9th Block East',
      areaId: 'area-5',
      planId: 'plan-1',
      collectorId: 'col-4',
      monthlyAmount: 499,
      dueDate: addDaysISO(30),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: today,
      paidByCollectorId: 'col-4',
      latestBillId: 'bill-8',
      advanceBalance: 0,
      createdAt: addDaysISO(-170),
    },
    {
      id: 'cust-9',
      userId: 'SF-1009',
      name: 'Kavya Bhat',
      phone: '98451 10209',
      address: '108, Palm Grove, 6th Block',
      areaId: 'area-2',
      planId: 'plan-3',
      collectorId: 'col-1',
      monthlyAmount: 899,
      dueDate: addDaysISO(28),
      status: 'paid',
      paymentMode: 'offline',
      paidDate: addDaysISO(-2),
      paidByCollectorId: 'col-1',
      latestBillId: 'bill-9',
      advanceBalance: 0,
      createdAt: addDaysISO(-165),
    },
    {
      id: 'cust-10',
      userId: 'SF-1010',
      name: 'Raghav Gupta',
      phone: '99003 55119',
      address: '42, 4th T Block',
      areaId: 'area-5',
      planId: 'plan-3',
      collectorId: 'col-4',
      monthlyAmount: 899,
      dueDate: addDaysISO(29),
      status: 'paid',
      paymentMode: 'online',
      paidDate: addDaysISO(-1),
      paidByCollectorId: 'col-4',
      latestBillId: 'bill-10',
      advanceBalance: 900,
      notes: 'Gave advance for next cycle',
      createdAt: addDaysISO(-150),
    },
    // DUE TODAY
    {
      id: 'cust-11',
      userId: 'SF-1011',
      name: 'Sneha Patel',
      phone: '98451 10211',
      address: '74, 10th Main, 1st Stage',
      areaId: 'area-1',
      planId: 'plan-3',
      collectorId: 'col-1',
      monthlyAmount: 899,
      dueDate: today,
      status: 'unpaid',
      advanceBalance: 0,
      followUpDate: today,
      followUpNote: 'Visit around 5:30 PM',
      lastReminderSentAt: hoursAgo(3),
      createdAt: addDaysISO(-140),
    },
    {
      id: 'cust-12',
      userId: 'SF-1012',
      name: 'Harshavardhan M',
      phone: '98802 33022',
      address: '12, 14th Main, Sector 3',
      areaId: 'area-3',
      planId: 'plan-4',
      collectorId: 'col-2',
      monthlyAmount: 1299,
      dueDate: today,
      status: 'unpaid',
      advanceBalance: 0,
      lastQrSentAt: hoursAgo(2),
      notes: 'Asks for WhatsApp QR link',
      createdAt: addDaysISO(-132),
    },
    {
      id: 'cust-13',
      userId: 'SF-1013',
      name: 'Divya Krishnan',
      phone: '97413 44913',
      address: '605, Silver Springs, ITPL Main',
      areaId: 'area-4',
      planId: 'plan-2',
      collectorId: 'col-3',
      monthlyAmount: 699,
      dueDate: today,
      status: 'unpaid',
      advanceBalance: 300,
      followUpDate: today,
      followUpNote: 'Balance pending after advance',
      createdAt: addDaysISO(-120),
    },
    // DUE TOMORROW
    {
      id: 'cust-14',
      userId: 'SF-1014',
      name: 'Manish Tiwari',
      phone: '98451 10214',
      address: '26, 8th Block, Near Park',
      areaId: 'area-2',
      planId: 'plan-2',
      collectorId: 'col-1',
      monthlyAmount: 699,
      dueDate: addDaysISO(1),
      status: 'unpaid',
      advanceBalance: 0,
      createdAt: addDaysISO(-115),
    },
    {
      id: 'cust-15',
      userId: 'SF-1015',
      name: 'Neha Agarwal',
      phone: '99003 55125',
      address: '103, Banyan Enclave, 3rd Block',
      areaId: 'area-5',
      planId: 'plan-4',
      collectorId: 'col-4',
      monthlyAmount: 1299,
      dueDate: addDaysISO(1),
      status: 'unpaid',
      advanceBalance: 0,
      createdAt: addDaysISO(-102),
    },
    {
      id: 'cust-16',
      userId: 'SF-1016',
      name: 'Tanvi Kapoor',
      phone: '98802 33031',
      address: '55, Sector 7, Near Agara',
      areaId: 'area-3',
      planId: 'plan-1',
      collectorId: 'col-2',
      monthlyAmount: 499,
      dueDate: addDaysISO(1),
      status: 'unpaid',
      advanceBalance: 0,
      createdAt: addDaysISO(-90),
    },
    // OVERDUE
    {
      id: 'cust-17',
      userId: 'SF-1017',
      name: 'Suresh Gowda',
      phone: '98451 10217',
      address: '309, CMH Road, Indiranagar',
      areaId: 'area-1',
      planId: 'plan-5',
      collectorId: 'col-1',
      monthlyAmount: 2499,
      dueDate: addDaysISO(-6),
      status: 'unpaid',
      advanceBalance: 0,
      followUpDate: today,
      followUpNote: 'Promised payment today',
      notes: 'Small design agency, 2nd floor',
      createdAt: addDaysISO(-210),
    },
    {
      id: 'cust-18',
      userId: 'SF-1018',
      name: 'Zoya Merchant',
      phone: '98451 10218',
      address: '17, 1st Block, Jakkasandra',
      areaId: 'area-2',
      planId: 'plan-3',
      collectorId: 'col-1',
      monthlyAmount: 899,
      dueDate: addDaysISO(-4),
      status: 'unpaid',
      advanceBalance: 0,
      followUpDate: today,
      followUpNote: 'Call before dropping by',
      createdAt: addDaysISO(-130),
    },
    {
      id: 'cust-19',
      userId: 'SF-1019',
      name: 'Pranav Hegde',
      phone: '97413 44919',
      address: '9, Brookefield Cross',
      areaId: 'area-4',
      planId: 'plan-4',
      collectorId: 'col-3',
      monthlyAmount: 1299,
      dueDate: addDaysISO(-8),
      status: 'unpaid',
      advanceBalance: 0,
      followUpDate: addDaysISO(1),
      followUpNote: 'Out of station until tomorrow',
      createdAt: addDaysISO(-175),
    },
    {
      id: 'cust-20',
      userId: 'SF-1020',
      name: 'Rekha Sundaram',
      phone: '99003 55130',
      address: '64, 5th Block, Near Library',
      areaId: 'area-5',
      planId: 'plan-2',
      collectorId: 'col-4',
      monthlyAmount: 699,
      dueDate: addDaysISO(-3),
      status: 'unpaid',
      advanceBalance: 0,
      followUpDate: today,
      followUpNote: 'Collect cash at reception',
      createdAt: addDaysISO(-84),
    },
  ];

  const termOverrides: Record<string, PlanTermMonths> = {
    'cust-2': 3,
    'cust-14': 3,
  };

  const customers: Customer[] = rawCustomers.map((c) => {
    const termMonths: PlanTermMonths = termOverrides[c.id] ?? 1;
    const paidFrom = c.paidDate ?? today;
    const validTill =
      c.status === 'paid'
        ? addDaysISO(getTermDays(termMonths), paidFrom)
        : undefined;
    return { ...c, termMonths, validTill };
  });

  const bills: Bill[] = customers
    .filter((c) => c.status === 'paid')
    .map((c, idx) => {
      const area = areas.find((a) => a.id === c.areaId);
      const plan = plans.find((p) => p.id === c.planId);
      const col = collectors.find(
        (x) => x.id === (c.paidByCollectorId ?? c.collectorId)
      );
      const issuedDate = c.paidDate ?? today;
      const validTill = addDaysISO(getTermDays(c.termMonths), issuedDate);
      const base = plan ? plan.price * c.termMonths : c.monthlyAmount;
      const discount = Math.max(0, base - c.monthlyAmount);
      return {
        id: `bill-${idx + 1}`,
        billNumber: `SKY-${1001 + idx}`,
        customerId: c.id,
        customerUserId: c.userId,
        customerName: c.name,
        customerPhone: c.phone,
        customerAddress: c.address,
        areaName: area?.name ?? 'Zone',
        planName: plan?.name ?? 'Plan',
        speedMbps: plan?.speedMbps ?? 100,
        termMonths: c.termMonths,
        baseAmount: discount > 0 ? base : undefined,
        discountAmount: discount > 0 ? discount : undefined,
        amount: c.monthlyAmount,
        mode: c.paymentMode ?? 'offline',
        collectorId: col?.id ?? c.collectorId,
        collectorName: col?.name ?? settings.ownerName,
        billingCycle: cycle,
        validFrom: issuedDate,
        validTill,
        issuedDate,
        issuedAt: hoursAgo(idx * 2 + 1),
        status: 'paid',
      };
    });

  const payments: PaymentRecord[] = bills.slice(0, 10).map((b, i) => ({
    id: `pay-${i + 1}`,
    customerId: b.customerId,
    collectorId: b.collectorId,
    amount: b.amount,
    mode: b.mode,
    kind: 'bill',
    billId: b.id,
    date: i < 4 ? today : i < 6 ? addDaysISO(-1) : i < 8 ? addDaysISO(-2) : addDaysISO(-4),
    timestamp: hoursAgo(i * 3 + 1),
  }));

  const settlements: SettlementRecord[] = [
    {
      id: 'set-1',
      collectorId: 'col-1',
      amount: 4200,
      date: addDaysISO(-3),
      timestamp: hoursAgo(72),
      note: 'Handed over at office',
    },
    {
      id: 'set-2',
      collectorId: 'col-3',
      amount: 1898,
      date: addDaysISO(-2),
      timestamp: hoursAgo(49),
      note: 'Cash deposit verified',
    },
  ];

  const mandate: MandateRecord = {
    mandateId: 'sub_live_skyline01',
    provider: 'razorpay_upi_autopay',
    status: 'active',
    authAmount: PLATFORM_PRICING.mandateAuthAmount,
    authPaidAt: hoursAgo(24 * 60),
    upiHandle: 'skylinefiber@okaxis',
    recurringAmount: PLATFORM_PRICING.monthlyPrice,
    trialStartsAt: addDaysISO(-60),
    trialEndsAt: addDaysISO(-53),
    nextDebitDate: addDaysISO(21),
    lastDebitAt: hoursAgo(24 * 9),
    lastDebitAmount: PLATFORM_PRICING.monthlyPrice,
    autoDebitEnabled: true,
  };

  return {
    id: 'tenant-demo-skyline',
    createdAt: addDaysISO(-120),
    status: 'active',
    mandate,
    saasMonthlyFee: PLATFORM_PRICING.monthlyPrice,
    renewalDate: addDaysISO(21),
    adminNotes: 'Active autopay mandate · GST enabled',
    settings,
    areas,
    plans,
    collectors,
    customers,
    bills,
    payments,
    settlements,
  };
}

export function createSeedTenants(): TenantWorkspace[] {
  const skyline = createDemoTenant();

  const metro = createRegisteredTenant({
    businessName: 'MetroNet Broadband',
    tagline: 'Reliable Home Fiber',
    brandColor: '#2E5B4E',
    ownerName: 'Sameer Deshpande',
    ownerPhone: '+91 98220 45120',
    supportPhone: '+91 98220 45120',
    address: '18, FC Road, Shivajinagar',
    city: 'Pune',
    state: 'Maharashtra',
    gstEnabled: false,
    upiId: 'metronet@ybl',
    mandateUpiHandle: 'metronet@ybl',
    status: 'active',
    mandateStatus: 'active',
    renewalDate: addDaysISO(12),
  });

  const apex = createRegisteredTenant({
    businessName: 'Apex Link Fiber',
    tagline: 'High-Speed Local ISP',
    brandColor: '#6B2D38',
    ownerName: 'Nitin Verma',
    ownerPhone: '+91 99100 77812',
    supportPhone: '+91 99100 77812',
    address: 'Sector 62, Main Market',
    city: 'Noida',
    state: 'Uttar Pradesh',
    gstEnabled: false,
    mandateUpiHandle: 'apexlink@okhdfc',
    status: 'trial',
    mandateStatus: 'trial_active',
    renewalDate: addDaysISO(5),
  });

  return [skyline, metro, apex];
}

export function createSeedAuditLogs(): AuditLogEntry[] {
  const now = Date.now();
  const hrs = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
  return [
    {
      id: 'aud-1',
      timestamp: hrs(2),
      actor: '+91 ••••• •190',
      role: 'admin',
      event: 'Signed in via verified OTP',
      tenantId: 'tenant-demo-skyline',
    },
    {
      id: 'aud-2',
      timestamp: hrs(18),
      actor: 'System',
      role: 'system',
      event: '₹1 UPI Autopay mandate verified for Apex Link Fiber (7-day trial started)',
    },
    {
      id: 'aud-3',
      timestamp: hrs(24 * 9),
      actor: 'Razorpay Autopay',
      role: 'system',
      event: 'Automated ₹2,500 monthly debit succeeded for Skyline Fiber',
      tenantId: 'tenant-demo-skyline',
    },
  ];
}

export function createRegisteredTenant(input: {
  businessName: string;
  tagline?: string;
  logoUri?: string;
  brandColor: string;
  ownerName: string;
  ownerPhone: string;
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
  status?: TenantStatus;
  mandateStatus?: MandateRecord['status'];
  renewalDate?: string;
}): TenantWorkspace {
  const today = getTodayISO();
  const trialEnds = addDaysISO(PLATFORM_PRICING.trialDays, today);
  const renewal = input.renewalDate ?? trialEnds;
  const prefix = derivePrefix(input.businessName, 'ISP');
  const id = `tenant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const mandateStatus = input.mandateStatus ?? 'trial_active';

  const mandate: MandateRecord = {
    mandateId: `sub_live_${Math.random().toString(36).slice(2, 10)}`,
    provider: 'razorpay_upi_autopay',
    status: mandateStatus,
    authAmount: PLATFORM_PRICING.mandateAuthAmount,
    authPaidAt: new Date().toISOString(),
    upiHandle: input.mandateUpiHandle || input.upiId || undefined,
    recurringAmount: PLATFORM_PRICING.monthlyPrice,
    trialStartsAt: today,
    trialEndsAt: mandateStatus === 'active' ? addDaysISO(-1, today) : renewal,
    nextDebitDate: renewal,
    lastDebitAt: mandateStatus === 'active' ? new Date().toISOString() : undefined,
    lastDebitAmount: mandateStatus === 'active' ? PLATFORM_PRICING.monthlyPrice : undefined,
    autoDebitEnabled: mandateStatus !== 'cancelled',
  };

  return {
    id,
    createdAt: today,
    status: input.status ?? 'trial',
    mandate,
    saasMonthlyFee: PLATFORM_PRICING.monthlyPrice,
    renewalDate: renewal,
    settings: {
      businessName: input.businessName.trim(),
      tagline: input.tagline?.trim() || 'Broadband & Internet Services',
      logoUri: input.logoUri,
      brandColor: input.brandColor || '#1F2421',
      ownerName: input.ownerName.trim(),
      ownerPhone: input.ownerPhone.trim(),
      address: input.address?.trim() || '',
      city: input.city?.trim() || '',
      state: input.state?.trim() || '',
      postalCode: input.postalCode?.trim() || '',
      website: input.website?.trim() || '',
      supportEmail: input.supportEmail?.trim() || '',
      supportPhone: input.supportPhone?.trim() || input.ownerPhone.trim(),
      gstEnabled: Boolean(input.gstEnabled),
      gstin: input.gstin?.trim().toUpperCase() || '',
      taxLabel: input.taxLabel?.trim() || 'GST',
      taxRate: input.taxRate ?? 18,
      taxInclusive: input.taxInclusive ?? true,
      bankName: input.bankName?.trim() || '',
      bankAccountNumber: input.bankAccountNumber?.trim() || '',
      bankIfsc: input.bankIfsc?.trim().toUpperCase() || '',
      currencySymbol: '₹',
      countryCode: '91',
      upiId: input.upiId?.trim() || '',
      upiPayeeName: input.businessName.trim(),
      billPrefix: prefix,
      userPrefix: prefix.slice(0, 2) || 'ID',
      invoiceTerms:
        'Computer-generated receipt. No physical signature required. Please retain for billing records.',
      nextUserNumber: 1001,
      nextBillNumber: 1001,
    },
    areas: [{ id: `area-${Date.now()}`, tenantId: id, name: 'Zone 1', code: 'Z1' }],
    plans: [
      { id: `plan-1-${Date.now()}`, tenantId: id, name: 'Basic 50', speedMbps: 50, price: 499, cycleDays: 30 },
      { id: `plan-2-${Date.now()}`, tenantId: id, name: 'Home 100', speedMbps: 100, price: 699, cycleDays: 30 },
      { id: `plan-3-${Date.now()}`, tenantId: id, name: 'Fiber 200', speedMbps: 200, price: 999, cycleDays: 30 },
    ],
    collectors: [],
    customers: [],
    bills: [],
    payments: [],
    settlements: [],
  };
}
