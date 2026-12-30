import React, { forwardRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bill, CRMSettings } from '../types/crm';
import { formatFullDate, formatTermLabel } from '../utils/dates';
import { amountInWords, formatCurrency } from '../utils/format';
import { BrandMark } from './BrandMark';
import { typography } from '../theme/tokens';

interface BillInvoiceViewProps {
  bill: Bill;
  settings: CRMSettings;
}

/**
 * Authentic telecom-grade Payment Receipt / Tax Invoice.
 * Supports optional GST/Tax breakdown, optional Bank details, custom footer notice,
 * and white-label logo (or business initials). Clean corporate layout with zero QR clutter.
 */
export const BillInvoiceView = forwardRef<
  React.ComponentRef<typeof View>,
  BillInvoiceViewProps
>(({ bill, settings }, ref) => {
  const brand = settings.brandColor || '#1F2421';
  const isPaid = bill.status === 'paid';
  const discount = bill.discountAmount ?? 0;
  const hasGst =
    Boolean(bill.taxAmount && bill.taxAmount > 0 && bill.taxRate) ||
    (settings.gstEnabled && settings.taxRate > 0);

  const taxRate = bill.taxRate ?? (settings.gstEnabled ? settings.taxRate : 0);
  const taxLabel = bill.taxLabel ?? settings.taxLabel ?? 'GST';
  const taxInclusive = bill.taxInclusive ?? settings.taxInclusive;
  const computedTax =
    bill.taxAmount !== undefined
      ? bill.taxAmount
      : settings.gstEnabled && taxRate > 0
      ? taxInclusive
        ? Math.round((bill.amount * taxRate) / (100 + taxRate))
        : Math.round((bill.amount * taxRate) / 100)
      : 0;

  // Reconcile subtotal so (Taxable Value - Discount + Tax) === Total Paid (bill.amount)
  const preTaxNet = hasGst
    ? Math.max(0, bill.amount - computedTax)
    : bill.amount;
  const rawBase = bill.baseAmount && discount > 0 ? bill.baseAmount : undefined;
  const baseBeforeTax = rawBase
    ? taxInclusive && taxRate > 0
      ? Math.round(rawBase / (1 + taxRate / 100))
      : rawBase
    : preTaxNet + discount;
  const subtotal = Math.max(preTaxNet, baseBeforeTax);

  const monthlyRate =
    bill.termMonths > 0 ? Math.round(subtotal / bill.termMonths) : subtotal;
  const modeLabel =
    bill.mode === 'online' ? 'Online (UPI / Bank)' : 'Cash (Offline)';
  const docTitle =
    hasGst && settings.gstin ? 'TAX INVOICE / RECEIPT' : 'PAYMENT RECEIPT';

  const fullAddress = [
    settings.address,
    [settings.city, settings.state, settings.postalCode]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join('\n');

  const contactLine = [
    settings.supportPhone,
    settings.supportEmail,
    settings.website,
  ]
    .filter(Boolean)
    .join('  ·  ');

  const hasBank = Boolean(
    settings.bankName || settings.bankAccountNumber || settings.bankIfsc
  );

  return (
    <View ref={ref} collapsable={false} style={styles.sheet}>
      {/* Letterhead */}
      <View style={styles.letterhead}>
        <View style={styles.issuerCol}>
          <View style={styles.issuerBrandRow}>
            <BrandMark
              businessName={settings.businessName}
              logoUri={settings.logoUri}
              brandColor={brand}
              size={34}
              rounded={4}
            />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.issuerName} numberOfLines={1}>
                {settings.businessName}
              </Text>
              <Text style={styles.issuerTagline} numberOfLines={1}>
                {settings.tagline || 'Broadband & Internet Services'}
              </Text>
            </View>
          </View>
          {fullAddress ? (
            <Text style={styles.issuerMeta} numberOfLines={3}>
              {fullAddress}
            </Text>
          ) : null}
          {settings.gstEnabled && settings.gstin ? (
            <Text style={[styles.issuerMeta, typography.tabular]}>
              GSTIN: {settings.gstin}
            </Text>
          ) : null}
          {contactLine ? (
            <Text style={styles.issuerMeta} numberOfLines={2}>
              {contactLine}
            </Text>
          ) : null}
        </View>

        <View style={styles.docCol}>
          <Text style={[styles.docHeading, { color: brand }]}>{docTitle}</Text>
          <View style={styles.docKv}>
            <Text style={styles.docKey}>Receipt No.</Text>
            <Text style={[styles.docVal, typography.tabular]}>
              {bill.billNumber}
            </Text>
          </View>
          <View style={styles.docKv}>
            <Text style={styles.docKey}>Date</Text>
            <Text style={[styles.docVal, typography.tabular]}>
              {formatFullDate(bill.issuedDate)}
            </Text>
          </View>
          <View
            style={[
              styles.statusBox,
              { borderColor: isPaid ? brand : '#8B2626' },
            ]}
          >
            <Text
              style={[
                styles.statusText,
                { color: isPaid ? brand : '#8B2626' },
              ]}
            >
              {isPaid ? 'PAID' : 'VOID'}
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.solidRule, { backgroundColor: brand }]} />

      {/* Two-column Info Block */}
      <View style={styles.infoGrid}>
        <View style={styles.infoLeft}>
          <Text style={styles.blockLabel}>BILLED TO</Text>
          <Text style={styles.custName} numberOfLines={1}>
            {bill.customerName}
          </Text>
          <Text style={[styles.infoLineBold, typography.tabular]}>
            Account ID: {bill.customerUserId}
          </Text>
          {bill.customerPhone ? (
            <Text style={styles.infoLine}>Ph: {bill.customerPhone}</Text>
          ) : null}
          {bill.customerAddress ? (
            <Text style={styles.infoLine} numberOfLines={2}>
              {bill.customerAddress}
            </Text>
          ) : null}
          <Text style={styles.infoLine}>Zone: {bill.areaName}</Text>
        </View>

        <View style={styles.infoDivider} />

        <View style={styles.infoRight}>
          <Text style={styles.blockLabel}>SUBSCRIPTION DETAILS</Text>
          <SummaryLine
            label="Period Start"
            value={formatFullDate(bill.validFrom)}
          />
          <SummaryLine
            label="Valid Till"
            value={formatFullDate(bill.validTill)}
            bold
            valueColor="#111315"
          />
          <SummaryLine
            label="Next Due Date"
            value={formatFullDate(bill.validTill)}
          />
          <SummaryLine label="Payment Mode" value={modeLabel} />
          <SummaryLine label="Collected By" value={bill.collectorName} />
        </View>
      </View>

      {/* Ledger Table */}
      <View style={styles.table}>
        <View style={styles.tHead}>
          <Text style={[styles.th, { flex: 2.2 }]}>DESCRIPTION</Text>
          <Text style={[styles.th, { flex: 0.75, textAlign: 'center' }]}>
            TERM
          </Text>
          <Text style={[styles.th, { flex: 0.85, textAlign: 'right' }]}>
            RATE
          </Text>
          <Text style={[styles.th, { flex: 1, textAlign: 'right' }]}>
            AMOUNT
          </Text>
        </View>

        <View style={styles.tRow}>
          <View style={{ flex: 2.2, paddingRight: 6 }}>
            <Text style={styles.itemName}>
              {bill.planName} ({bill.speedMbps} Mbps)
            </Text>
            <Text style={styles.itemSub}>
              Internet broadband subscription · {bill.billingCycle}
              {hasGst && taxInclusive ? ` (incl. ${taxLabel})` : ''}
            </Text>
          </View>
          <Text
            style={[
              styles.td,
              typography.tabular,
              { flex: 0.75, textAlign: 'center' },
            ]}
          >
            {formatTermLabel(bill.termMonths, true)}
          </Text>
          <Text
            style={[
              styles.td,
              typography.tabular,
              { flex: 0.85, textAlign: 'right' },
            ]}
          >
            {formatCurrency(monthlyRate, settings.currencySymbol)}
          </Text>
          <Text
            style={[
              styles.tdBold,
              typography.tabular,
              { flex: 1, textAlign: 'right' },
            ]}
          >
            {formatCurrency(subtotal, settings.currencySymbol)}
          </Text>
        </View>

        {discount > 0 ? (
          <View style={[styles.tRow, styles.tRowLightBorder]}>
            <Text style={[styles.itemDiscount, { flex: 2.2 }]}>
              Less: Term / Plan Discount
            </Text>
            <Text style={[styles.td, { flex: 0.75, textAlign: 'center' }]}>
              —
            </Text>
            <Text style={[styles.td, { flex: 0.85, textAlign: 'right' }]}>
              —
            </Text>
            <Text
              style={[
                styles.tdDiscount,
                typography.tabular,
                { flex: 1, textAlign: 'right' },
              ]}
            >
              -{formatCurrency(discount, settings.currencySymbol)}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Summary & Amount in Words */}
      <View style={styles.bottomTotals}>
        <View style={styles.wordsCol}>
          <Text style={styles.blockLabel}>AMOUNT IN WORDS</Text>
          <Text style={styles.wordsText}>
            {amountInWords(bill.amount, settings.currencySymbol)}
          </Text>
          {hasBank ? (
            <View style={{ marginTop: 6 }}>
              <Text style={styles.blockLabel}>BANK DETAILS</Text>
              <Text style={[styles.bankLine, typography.tabular]}>
                {[
                  settings.bankName,
                  settings.bankAccountNumber
                    ? `A/c ${settings.bankAccountNumber}`
                    : '',
                  settings.bankIfsc ? `IFSC ${settings.bankIfsc}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.totalsCol}>
          <View style={styles.totLine}>
            <Text style={styles.totKey}>
              {hasGst && taxInclusive ? 'Taxable Value' : 'Subtotal'}
            </Text>
            <Text style={[styles.totVal, typography.tabular]}>
              {formatCurrency(subtotal, settings.currencySymbol)}
            </Text>
          </View>
          {discount > 0 ? (
            <View style={styles.totLine}>
              <Text style={styles.totKey}>Discount</Text>
              <Text
                style={[
                  styles.totVal,
                  typography.tabular,
                  { color: '#1F513A' },
                ]}
              >
                -{formatCurrency(discount, settings.currencySymbol)}
              </Text>
            </View>
          ) : null}
          {hasGst && computedTax > 0 ? (
            taxLabel.toUpperCase() === 'GST' ? (
              <>
                <View style={styles.totLine}>
                  <Text style={styles.totKey}>
                    CGST ({(taxRate / 2).toFixed(taxRate % 2 ? 1 : 0)}%)
                  </Text>
                  <Text style={[styles.totVal, typography.tabular]}>
                    {formatCurrency(Math.floor(computedTax / 2), settings.currencySymbol)}
                  </Text>
                </View>
                <View style={styles.totLine}>
                  <Text style={styles.totKey}>
                    SGST ({(taxRate / 2).toFixed(taxRate % 2 ? 1 : 0)}%)
                  </Text>
                  <Text style={[styles.totVal, typography.tabular]}>
                    {formatCurrency(
                      computedTax - Math.floor(computedTax / 2),
                      settings.currencySymbol
                    )}
                  </Text>
                </View>
              </>
            ) : (
              <View style={styles.totLine}>
                <Text style={styles.totKey}>
                  {taxLabel} ({taxRate}%)
                </Text>
                <Text style={[styles.totVal, typography.tabular]}>
                  {formatCurrency(computedTax, settings.currencySymbol)}
                </Text>
              </View>
            )
          ) : null}
          <View style={styles.grandRow}>
            <Text style={styles.grandKey}>
              {isPaid ? 'Total Paid' : 'Total Due'}
            </Text>
            <Text
              style={[styles.grandVal, typography.tabular, { color: brand }]}
            >
              {formatCurrency(bill.amount, settings.currencySymbol)}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.hairRule} />

      {/* Legal Footer */}
      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.termsHeading}>Terms & Notice</Text>
            <Text style={styles.termsBody}>
              {settings.invoiceTerms ||
                `Computer-generated receipt issued by ${settings.businessName}. No signature required.`}
            </Text>
          </View>
        </View>

        <View style={styles.sigCol}>
          <Text style={styles.sigFor} numberOfLines={1}>
            For {settings.businessName}
          </Text>
          <View style={styles.sigLine} />
          <Text style={styles.sigLabel}>Authorized Signatory</Text>
        </View>
      </View>
    </View>
  );
});

BillInvoiceView.displayName = 'BillInvoiceView';

const SummaryLine: React.FC<{
  label: string;
  value: string;
  bold?: boolean;
  valueColor?: string;
}> = ({ label, value, bold, valueColor }) => (
  <View style={styles.sumLine}>
    <Text style={styles.sumKey}>{label}</Text>
    <Text
      style={[
        styles.sumVal,
        typography.tabular,
        bold && { fontWeight: '700' },
        valueColor ? { color: valueColor } : null,
      ]}
      numberOfLines={1}
    >
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C9CED6',
    borderRadius: 2,
    paddingHorizontal: 15,
    paddingVertical: 15,
    gap: 11,
    width: '100%',
  },
  letterhead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  issuerCol: {
    flex: 1.25,
    gap: 2,
  },
  issuerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  issuerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111315',
    letterSpacing: -0.25,
  },
  issuerTagline: {
    fontSize: 8.6,
    color: '#5C636E',
  },
  issuerMeta: {
    fontSize: 8.2,
    color: '#5C636E',
    lineHeight: 11.5,
  },
  docCol: {
    alignItems: 'flex-end',
    gap: 2,
    minWidth: 108,
  },
  docHeading: {
    fontSize: 9.2,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
    textAlign: 'right',
  },
  docKv: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  docKey: {
    fontSize: 8.2,
    color: '#6B7280',
  },
  docVal: {
    fontSize: 9,
    fontWeight: '700',
    color: '#111315',
  },
  statusBox: {
    marginTop: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: 1,
  },
  statusText: {
    fontSize: 7.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  solidRule: {
    height: 2,
    width: '100%',
  },
  infoGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  infoLeft: {
    flex: 1,
    gap: 1.5,
  },
  infoDivider: {
    width: 1,
    backgroundColor: '#E5E7EB',
  },
  infoRight: {
    flex: 1.12,
    gap: 2.5,
  },
  blockLabel: {
    fontSize: 7.4,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: '#6B7280',
    marginBottom: 2,
  },
  custName: {
    fontSize: 11.2,
    fontWeight: '700',
    color: '#111315',
  },
  infoLineBold: {
    fontSize: 8.5,
    fontWeight: '600',
    color: '#111315',
  },
  infoLine: {
    fontSize: 8.3,
    color: '#4B5563',
    lineHeight: 11.5,
  },
  sumLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  sumKey: {
    fontSize: 8.2,
    color: '#6B7280',
  },
  sumVal: {
    fontSize: 8.4,
    fontWeight: '500',
    color: '#1F2937',
    flexShrink: 1,
    textAlign: 'right',
  },
  table: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#1F2937',
  },
  tHead: {
    flexDirection: 'row',
    backgroundColor: '#F5F6F8',
    paddingVertical: 5.5,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#D1D5DB',
  },
  th: {
    fontSize: 7.4,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#374151',
  },
  tRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  tRowLightBorder: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  itemName: {
    fontSize: 9.8,
    fontWeight: '600',
    color: '#111315',
  },
  itemSub: {
    fontSize: 7.9,
    color: '#6B7280',
    marginTop: 1,
  },
  itemDiscount: {
    fontSize: 9,
    fontWeight: '500',
    color: '#1F513A',
  },
  td: {
    fontSize: 8.8,
    color: '#374151',
  },
  tdBold: {
    fontSize: 9.2,
    fontWeight: '700',
    color: '#111315',
  },
  tdDiscount: {
    fontSize: 9,
    fontWeight: '600',
    color: '#1F513A',
  },
  bottomTotals: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  wordsCol: {
    flex: 1.15,
    gap: 2,
  },
  wordsText: {
    fontSize: 8.3,
    fontStyle: 'italic',
    color: '#374151',
    lineHeight: 11.5,
  },
  bankLine: {
    fontSize: 7.6,
    color: '#4B5563',
    lineHeight: 10.5,
  },
  totalsCol: {
    flex: 1,
    gap: 2.5,
  },
  totLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totKey: {
    fontSize: 8.4,
    color: '#6B7280',
  },
  totVal: {
    fontSize: 8.9,
    fontWeight: '600',
    color: '#111315',
  },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 3,
    paddingTop: 5,
    paddingBottom: 4,
    borderTopWidth: 1.5,
    borderBottomWidth: 1,
    borderTopColor: '#111315',
    borderBottomColor: '#D1D5DB',
  },
  grandKey: {
    fontSize: 9.2,
    fontWeight: '700',
    color: '#111315',
  },
  grandVal: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  hairRule: {
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  footerLeft: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  termsHeading: {
    fontSize: 7.5,
    fontWeight: '700',
    color: '#374151',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  termsBody: {
    fontSize: 7.4,
    color: '#6B7280',
    lineHeight: 10,
  },
  sigCol: {
    flex: 0.9,
    alignItems: 'center',
  },
  sigFor: {
    fontSize: 7.4,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 18,
  },
  sigLine: {
    width: '100%',
    height: 1,
    backgroundColor: '#9CA3AF',
    marginBottom: 3,
  },
  sigLabel: {
    fontSize: 7.2,
    color: '#6B7280',
  },
});
