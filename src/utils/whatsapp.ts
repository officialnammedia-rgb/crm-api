import { Linking } from 'react-native';
import { Bill, CRMSettings, Customer, Plan } from '../types/crm';
import { formatFullDate, formatShortDate, formatTermLabel } from './dates';
import { formatCurrency } from './format';

export function normalizeWhatsAppPhone(
  rawPhone: string,
  defaultCountryCode = '91'
): string {
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `${defaultCountryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${defaultCountryCode}${digits.slice(1)}`;
  }
  return digits;
}

export function buildUpiUri(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
  currency?: string;
}): string {
  const pa = encodeURIComponent(params.upiId.trim());
  const pn = encodeURIComponent(params.payeeName.trim());
  const safeAmt =
    Number.isFinite(params.amount) && params.amount > 0 ? params.amount : 0;
  const am = safeAmt.toFixed(2);
  const tn = encodeURIComponent(params.note.trim());
  const cu = encodeURIComponent(params.currency ?? 'INR');
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=${cu}&tn=${tn}`;
}

export function formatBillingCycle(isoDate?: string): string {
  const m = isoDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : isoDate
    ? new Date(isoDate)
    : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function buildBillWhatsAppMessage(
  bill: Bill,
  settings: CRMSettings
): string {
  const modeText = bill.mode === 'online' ? 'Online (UPI/Bank)' : 'Offline (Cash)';
  const lines = [
    `*${settings.businessName} — Payment Receipt*`,
    `Bill No: ${bill.billNumber}`,
    `──────────────────`,
    `Customer: ${bill.customerName} (${bill.customerUserId})`,
    `Plan: ${bill.planName} · ${bill.speedMbps} Mbps`,
    `Term: ${formatTermLabel(bill.termMonths)}`,
    bill.discountAmount && bill.discountAmount > 0 && bill.baseAmount
      ? `Plan value: ${formatCurrency(bill.baseAmount, settings.currencySymbol)}`
      : '',
    bill.discountAmount && bill.discountAmount > 0
      ? `Discount: -${formatCurrency(bill.discountAmount, settings.currencySymbol)}`
      : '',
    bill.taxAmount && bill.taxAmount > 0 && bill.taxRate
      ? `${bill.taxLabel || 'GST'} (${bill.taxRate}%${bill.taxInclusive ? ' incl.' : ''}): ${formatCurrency(bill.taxAmount, settings.currencySymbol)}`
      : '',
    `Amount Paid: *${formatCurrency(bill.amount, settings.currencySymbol)}*`,
    `Mode: ${modeText}`,
    `Paid on: ${formatFullDate(bill.issuedDate)}`,
    `Valid till: *${formatFullDate(bill.validTill)}*`,
    `Next payment due: ${formatFullDate(bill.validTill)}`,
    `Collected by: ${bill.collectorName}`,
    `Status: PAID`,
    `──────────────────`,
    `Thank you for staying connected with ${settings.businessName}.`,
  ].filter(Boolean);
  if (settings.supportPhone) {
    lines.push(`Support: ${settings.supportPhone}`);
  }
  return lines.join('\n');
}

export function buildFollowUpWhatsAppMessage(params: {
  customer: Customer;
  plan?: Plan;
  settings: CRMSettings;
  includeQrDetails: boolean;
}): string {
  const { customer, plan, settings, includeQrDetails } = params;
  const amountText = formatCurrency(customer.monthlyAmount, settings.currencySymbol);
  const dueText = formatShortDate(customer.dueDate);

  const lines = [
    `Hello ${customer.name},`,
    ``,
    `Friendly reminder from *${settings.businessName}* regarding your internet bill:`,
    `User ID: ${customer.userId}`,
    plan ? `Plan: ${plan.name} (${plan.speedMbps} Mbps)` : '',
    `Term: ${formatTermLabel(customer.termMonths)}`,
    `Amount Due: *${amountText}*`,
    `Due Date: ${dueText}`,
  ].filter(Boolean);

  if (includeQrDetails && settings.upiId) {
    const upiLink = buildUpiUri({
      upiId: settings.upiId,
      payeeName: settings.upiPayeeName || settings.businessName,
      amount: customer.monthlyAmount,
      note: `${customer.userId} Bill`,
    });
    lines.push('');
    lines.push(`*Pay via UPI:*`);
    lines.push(`UPI ID: ${settings.upiId}`);
    lines.push(`Direct Pay Link: ${upiLink}`);
    lines.push(`(Share confirmation screenshot after payment.)`);
  } else {
    lines.push('');
    lines.push(`Please reply if you prefer cash pickup or online payment.`);
  }

  if (settings.supportPhone) {
    lines.push('');
    lines.push(`Need help? ${settings.supportPhone}`);
  }
  return lines.join('\n');
}

export async function openWhatsAppChat(
  rawPhone: string,
  message: string,
  defaultCountryCode = '91'
): Promise<boolean> {
  const phone = normalizeWhatsAppPhone(rawPhone, defaultCountryCode);
  const encoded = encodeURIComponent(message);
  const url = phone
    ? `https://wa.me/${phone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
