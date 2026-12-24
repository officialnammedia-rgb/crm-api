import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  formatShortDate,
  formatTermLabel,
  formatTimeAgo,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { buildUpiUri } from '../utils/whatsapp';
import { BRAND_SWATCHES } from '../types/crm';
import { pickBrandLogo } from '../utils/logoPicker';
import { BrandMark } from '../components/BrandMark';
import { shareBillImage } from '../utils/billImage';
import { BillInvoiceView } from '../components/BillInvoiceView';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  EmptyState,
  HairlineCard,
  MinimalSwitch,
  PillChip,
  SegmentedTabs,
  SheetModal,
} from '../components/MinimalPrimitives';

export const BillReceiptModal: React.FC<{
  billId: string | null;
  onClose: () => void;
}> = ({ billId, onClose }) => {
  const { settings, getBill, sendBillOnWhatsApp } = useCRM();
  const invoiceRef = useRef<React.ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setFeedback(null);
    setBusy(null);
  }, [billId]);

  const bill = billId ? getBill(billId) : undefined;
  if (!bill) return null;

  const handleExport = async (mode: 'share' | 'download') => {
    setFeedback(null);
    setBusy(mode);
    const res = await shareBillImage({
      viewRef: invoiceRef,
      bill,
      settings,
      mode,
    });
    setBusy(null);
    if (!res.ok) {
      setFeedback(res.message ?? 'Could not export image');
    } else if (res.method === 'download') {
      setFeedback(res.message ?? 'Bill image saved as PNG');
    }
  };

  return (
    <SheetModal
      visible={Boolean(billId)}
      onClose={onClose}
      title="Bill Image"
      subtitle={`${bill.billNumber} · Ready to share as PNG`}
      maxHeightPct="94%"
      footer={
        <View style={{ gap: 8 }}>
          {feedback ? (
            <Text style={styles.exportFeedback}>{feedback}</Text>
          ) : null}
          <TouchableOpacity
            onPress={() => handleExport('share')}
            disabled={busy !== null}
            activeOpacity={0.82}
            style={[styles.waBtn, busy !== null && { opacity: 0.7 }]}
          >
            {busy === 'share' ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <Feather name="share" size={15} color={colors.textInverse} />
            )}
            <Text style={styles.waBtnText}>
              {busy === 'share' ? 'Preparing image…' : 'Send Bill Image (WhatsApp)'}
            </Text>
          </TouchableOpacity>

          <View style={styles.footerSplit}>
            <TouchableOpacity
              onPress={() => handleExport('download')}
              disabled={busy !== null}
              activeOpacity={0.78}
              style={styles.splitOutlineBtn}
            >
              {busy === 'download' ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Feather name="download" size={13.5} color={colors.accent} />
              )}
              <Text style={styles.splitOutlineText}>Save PNG</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => sendBillOnWhatsApp(bill.id)}
              activeOpacity={0.78}
              style={styles.splitOutlineBtn}
            >
              <Feather name="message-circle" size={13.5} color={colors.textSecondary} />
              <Text style={[styles.splitOutlineText, { color: colors.textSecondary }]}>
                Open WA chat
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      }
    >
      <BillInvoiceView ref={invoiceRef} bill={bill} settings={settings} />
    </SheetModal>
  );
};

export const PaymentQrModal: React.FC<{
  customerId: string | null;
  onClose: () => void;
  onPaidOpenBill: (billId: string) => void;
}> = ({ customerId, onClose, onPaidOpenBill }) => {
  const {
    settings,
    can,
    getCustomer,
    getPlan,
    sendFollowUpOnWhatsApp,
    markCustomerPaid,
  } = useCRM();

  const customer = customerId ? getCustomer(customerId) : undefined;
  const plan = customer ? getPlan(customer.planId) : undefined;

  if (!customer) return null;

  const upiUri = buildUpiUri({
    upiId: settings.upiId || 'isp@upi',
    payeeName: settings.upiPayeeName || settings.businessName,
    amount: customer.monthlyAmount,
    note: `${customer.userId} ${plan?.name ?? 'Bill'}`,
  });

  const handleMarkOnlinePaid = () => {
    const bill = markCustomerPaid(customer.id, 'online');
    if (bill) {
      onClose();
      onPaidOpenBill(bill.id);
    }
  };

  return (
    <SheetModal
      visible={Boolean(customerId)}
      onClose={onClose}
      title="Payment QR"
      subtitle={`${customer.name} · ${customer.userId}`}
      footer={
        <View style={{ gap: 8 }}>
          <TouchableOpacity
            onPress={() => sendFollowUpOnWhatsApp(customer.id, true)}
            activeOpacity={0.82}
            style={styles.waBtn}
          >
            <Feather name="send" size={15} color={colors.textInverse} />
            <Text style={styles.waBtnText}>Send QR & reminder via WhatsApp</Text>
          </TouchableOpacity>
          {can('collect_online') && customer.status === 'unpaid' ? (
            <TouchableOpacity
              onPress={handleMarkOnlinePaid}
              activeOpacity={0.78}
              style={styles.outlineBtn}
            >
              <Feather name="check" size={14} color={colors.accent} />
              <Text style={styles.outlineBtnText}>Mark paid online & generate bill</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      }
    >
      <View style={styles.qrCenter}>
        <QrCodeSvg value={upiUri} size={196} color={colors.text} />
        <Text style={[styles.qrAmount, typography.tabular]}>
          {formatCurrency(customer.monthlyAmount, settings.currencySymbol)}
        </Text>
        <Text style={styles.qrPayee}>
          {settings.upiPayeeName || settings.businessName}
        </Text>
        <View style={styles.upiPill}>
          <Text style={[styles.upiIdText, typography.tabular]}>
            {settings.upiId || 'Configure UPI ID in More → Payment QR'}
          </Text>
        </View>

        {customer.lastQrSentAt ? (
          <Text style={styles.sentMeta}>
            Last QR sent {formatTimeAgo(customer.lastQrSentAt)}
          </Text>
        ) : (
          <Text style={styles.qrHint}>
            Scan directly with any UPI app, or send the payment link via WhatsApp.
          </Text>
        )}
      </View>
    </SheetModal>
  );
};

export const BillsListModal: React.FC<{
  visible: boolean;
  onClose: () => void;
  onOpenBill: (billId: string) => void;
}> = ({ visible, onClose, onOpenBill }) => {
  const { settings, bills, isAdmin, activeCollector } = useCRM();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bills
      .filter((b) => {
        if (!isAdmin && activeCollector && b.collectorId !== activeCollector.id) {
          return false;
        }
        if (!q) return true;
        return (
          b.billNumber.toLowerCase().includes(q) ||
          b.customerName.toLowerCase().includes(q) ||
          b.customerUserId.toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [bills, isAdmin, activeCollector, query]);

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Bills & Receipts"
      subtitle={`${filtered.length} auto-generated`}
    >
      <View style={styles.searchBox}>
        <Feather name="search" size={14} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search bill no., name or User ID…"
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="file-text"
          title="No bills yet"
          subtitle="Bills are generated automatically whenever a customer is marked paid."
        />
      ) : (
        <HairlineCard padded={false}>
          {filtered.map((b, idx) => (
            <View
              key={b.id}
              style={[
                styles.billRow,
                idx < filtered.length - 1 && styles.rowBorder,
              ]}
            >
              <TouchableOpacity
                onPress={() => onOpenBill(b.id)}
                style={{ flex: 1, gap: 2 }}
                activeOpacity={0.7}
              >
                <View style={styles.billTopLine}>
                  <Text style={[styles.billNo, typography.tabular]}>
                    {b.billNumber}
                  </Text>
                  <Text
                    style={[
                      styles.billStatusTag,
                      b.status === 'void' && {
                        backgroundColor: colors.unpaidBg,
                        color: colors.unpaidText,
                      },
                    ]}
                  >
                    {b.status === 'paid'
                      ? b.mode === 'online'
                        ? 'Online'
                        : 'Offline'
                      : 'Void'}
                  </Text>
                </View>
                <Text style={styles.billCust} numberOfLines={1}>
                  {b.customerName} · {b.customerUserId}
                </Text>
                <Text style={styles.billDate}>
                  {formatTermLabel(b.termMonths, true)} · Valid till{' '}
                  {formatShortDate(b.validTill)}
                  {b.whatsappSentAt ? ' · WA' : ''}
                </Text>
              </TouchableOpacity>
              <View style={styles.billRight}>
                <Text style={[styles.billAmt, typography.tabular]}>
                  {formatCurrency(b.amount, settings.currencySymbol)}
                </Text>
                {b.status === 'paid' ? (
                  <TouchableOpacity
                    onPress={() => onOpenBill(b.id)}
                    hitSlop={8}
                    style={styles.miniWaBtn}
                    activeOpacity={0.72}
                  >
                    <Feather name="image" size={11} color={colors.accent} />
                    <Text style={styles.miniWaText}>Bill</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))}
        </HairlineCard>
      )}
    </SheetModal>
  );
};

type BrandSettingsTab = 'brand' | 'tax' | 'payment';

export const UpiSettingsModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { settings, updateSettings } = useCRM();
  const [tab, setTab] = useState<BrandSettingsTab>('brand');

  const [businessName, setBusinessName] = useState(settings.businessName);
  const [tagline, setTagline] = useState(settings.tagline);
  const [logoUri, setLogoUri] = useState<string | undefined>(settings.logoUri);
  const [brandColor, setBrandColor] = useState(settings.brandColor);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [address, setAddress] = useState(settings.address);
  const [city, setCity] = useState(settings.city);
  const [stateName, setStateName] = useState(settings.state);
  const [postalCode, setPostalCode] = useState(settings.postalCode);
  const [website, setWebsite] = useState(settings.website);
  const [supportPhone, setSupportPhone] = useState(settings.supportPhone);
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail);

  // Optional GST / Tax
  const [gstEnabled, setGstEnabled] = useState(settings.gstEnabled);
  const [gstin, setGstin] = useState(settings.gstin);
  const [taxLabel, setTaxLabel] = useState(settings.taxLabel);
  const [taxRate, setTaxRate] = useState(String(settings.taxRate || 18));
  const [taxInclusive, setTaxInclusive] = useState(settings.taxInclusive);

  // Optional Bank details
  const [bankName, setBankName] = useState(settings.bankName);
  const [bankAccountNumber, setBankAccountNumber] = useState(settings.bankAccountNumber);
  const [bankIfsc, setBankIfsc] = useState(settings.bankIfsc);

  // Payment & invoice numbering
  const [billPrefix, setBillPrefix] = useState(settings.billPrefix);
  const [userPrefix, setUserPrefix] = useState(settings.userPrefix);
  const [upiId, setUpiId] = useState(settings.upiId);
  const [payee, setPayee] = useState(settings.upiPayeeName);
  const [countryCode, setCountryCode] = useState(settings.countryCode);
  const [invoiceTerms, setInvoiceTerms] = useState(settings.invoiceTerms);

  useEffect(() => {
    if (!visible) return;
    setTab('brand');
    setBusinessName(settings.businessName);
    setTagline(settings.tagline);
    setLogoUri(settings.logoUri);
    setBrandColor(settings.brandColor);
    setOwnerName(settings.ownerName);
    setAddress(settings.address);
    setCity(settings.city);
    setStateName(settings.state);
    setPostalCode(settings.postalCode);
    setWebsite(settings.website);
    setSupportPhone(settings.supportPhone);
    setSupportEmail(settings.supportEmail);
    setGstEnabled(settings.gstEnabled);
    setGstin(settings.gstin);
    setTaxLabel(settings.taxLabel || 'GST');
    setTaxRate(String(settings.taxRate ?? 18));
    setTaxInclusive(settings.taxInclusive);
    setBankName(settings.bankName);
    setBankAccountNumber(settings.bankAccountNumber);
    setBankIfsc(settings.bankIfsc);
    setBillPrefix(settings.billPrefix);
    setUserPrefix(settings.userPrefix);
    setUpiId(settings.upiId);
    setPayee(settings.upiPayeeName);
    setCountryCode(settings.countryCode);
    setInvoiceTerms(settings.invoiceTerms);
  }, [visible, settings]);

  const handlePickLogo = async () => {
    const uri = await pickBrandLogo();
    if (uri) setLogoUri(uri);
  };

  const handleSave = () => {
    const name = businessName.trim() || settings.businessName;
    updateSettings({
      businessName: name,
      tagline: tagline.trim() || 'Broadband & Internet Services',
      logoUri,
      brandColor,
      ownerName: ownerName.trim() || settings.ownerName,
      address: address.trim(),
      city: city.trim(),
      state: stateName.trim(),
      postalCode: postalCode.trim(),
      website: website.trim(),
      supportPhone: supportPhone.trim(),
      supportEmail: supportEmail.trim(),
      gstEnabled,
      gstin: gstin.trim().toUpperCase(),
      taxLabel: taxLabel.trim() || 'GST',
      taxRate: Math.max(0, Math.min(50, Number(taxRate) || 0)),
      taxInclusive,
      bankName: bankName.trim(),
      bankAccountNumber: bankAccountNumber.trim(),
      bankIfsc: bankIfsc.trim().toUpperCase(),
      billPrefix: billPrefix.trim().toUpperCase() || settings.billPrefix,
      userPrefix: userPrefix.trim().toUpperCase() || settings.userPrefix,
      upiId: upiId.trim(),
      upiPayeeName: payee.trim() || name,
      countryCode: countryCode.replace(/[^\d]/g, '') || '91',
      invoiceTerms: invoiceTerms.trim(),
    });
    onClose();
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Brand & Business Profile"
      subtitle="Fully customizable white-label settings"
      maxHeightPct="92%"
      footer={
        <TouchableOpacity
          onPress={handleSave}
          style={[styles.waBtn, { backgroundColor: brandColor }]}
          activeOpacity={0.82}
        >
          <Text style={[styles.waBtnText, { color: '#FFFFFF' }]}>
            Save Settings
          </Text>
        </TouchableOpacity>
      }
    >
      <SegmentedTabs<BrandSettingsTab>
        value={tab}
        onChange={setTab}
        items={[
          { key: 'brand', label: 'Brand' },
          { key: 'tax', label: 'GST & Bank' },
          { key: 'payment', label: 'Payment' },
        ]}
      />

      {tab === 'brand' ? (
        <View style={{ gap: 14 }}>
          <HairlineCard>
            <View style={styles.brandEditRow}>
              <BrandMark
                businessName={businessName || 'ISP'}
                logoUri={logoUri}
                brandColor={brandColor}
                size={52}
                rounded={6}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.brandEditName} numberOfLines={1}>
                  {businessName || 'Your ISP Name'}
                </Text>
                <Text style={styles.brandEditSub}>
                  {logoUri ? 'Custom logo active' : 'Using business initials'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={handlePickLogo}
                style={styles.uploadBtn}
                activeOpacity={0.75}
              >
                <Feather name="upload" size={12} color={colors.text} />
                <Text style={styles.uploadBtnText}>
                  {logoUri ? 'Change' : 'Upload'}
                </Text>
              </TouchableOpacity>
              {logoUri ? (
                <TouchableOpacity onPress={() => setLogoUri(undefined)} hitSlop={8}>
                  <Feather name="trash-2" size={14} color={colors.unpaidText} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.swatchRow}>
              {BRAND_SWATCHES.map((sw) => (
                <TouchableOpacity
                  key={sw.hex}
                  onPress={() => setBrandColor(sw.hex)}
                  style={[
                    styles.swatch,
                    { backgroundColor: sw.hex },
                    brandColor === sw.hex && styles.swatchSelected,
                  ]}
                  activeOpacity={0.8}
                >
                  {brandColor === sw.hex ? (
                    <Feather name="check" size={12} color="#FFFFFF" />
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          </HairlineCard>

          <View style={styles.field}>
            <Text style={styles.label}>Business name (white-label)</Text>
            <TextInput
              value={businessName}
              onChangeText={setBusinessName}
              style={styles.input}
              placeholder="Your ISP name"
              placeholderTextColor={colors.textMuted}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Tagline</Text>
            <TextInput
              value={tagline}
              onChangeText={setTagline}
              style={styles.input}
              placeholder="Broadband & Internet Services"
              placeholderTextColor={colors.textMuted}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[styles.field, { flex: 1.2 }]}>
              <Text style={styles.label}>Owner name</Text>
              <TextInput
                value={ownerName}
                onChangeText={setOwnerName}
                style={styles.input}
                placeholder="Owner name"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Support phone</Text>
              <TextInput
                value={supportPhone}
                onChangeText={setSupportPhone}
                keyboardType="phone-pad"
                style={styles.input}
                placeholder="+91 98450 00000"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[styles.field, { flex: 1.2 }]}>
              <Text style={styles.label}>Support email</Text>
              <TextInput
                value={supportEmail}
                onChangeText={setSupportEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
                placeholder="billing@yourisp.com"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Website</Text>
              <TextInput
                value={website}
                onChangeText={setWebsite}
                autoCapitalize="none"
                style={styles.input}
                placeholder="yourisp.in"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Street address</Text>
            <TextInput
              value={address}
              onChangeText={setAddress}
              style={styles.input}
              placeholder="Office address shown on bills"
              placeholderTextColor={colors.textMuted}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={[styles.field, { flex: 1.1 }]}>
              <Text style={styles.label}>City</Text>
              <TextInput
                value={city}
                onChangeText={setCity}
                style={styles.input}
                placeholder="City"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>State</Text>
              <TextInput
                value={stateName}
                onChangeText={setStateName}
                style={styles.input}
                placeholder="State"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 0.75 }]}>
              <Text style={styles.label}>PIN</Text>
              <TextInput
                value={postalCode}
                onChangeText={setPostalCode}
                keyboardType="number-pad"
                style={[styles.input, typography.tabular]}
                placeholder="560038"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
        </View>
      ) : null}

      {tab === 'tax' ? (
        <View style={{ gap: 14 }}>
          <HairlineCard>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.brandEditName}>Enable GST / Tax on Bills</Text>
                <Text style={styles.brandEditSub}>
                  Optional — turn off to issue simple non-GST payment receipts
                </Text>
              </View>
              <MinimalSwitch value={gstEnabled} onValueChange={setGstEnabled} />
            </View>

            {gstEnabled ? (
              <View style={{ gap: 12, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View style={styles.field}>
                  <Text style={styles.label}>GSTIN / Tax Registration No.</Text>
                  <TextInput
                    value={gstin}
                    onChangeText={setGstin}
                    autoCapitalize="characters"
                    style={[styles.input, typography.tabular]}
                    placeholder="29AABCS1429B1Z5"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>Tax label</Text>
                    <TextInput
                      value={taxLabel}
                      onChangeText={setTaxLabel}
                      style={styles.input}
                      placeholder="GST"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                  <View style={[styles.field, { flex: 0.8 }]}>
                    <Text style={styles.label}>Rate (%)</Text>
                    <TextInput
                      value={taxRate}
                      onChangeText={setTaxRate}
                      keyboardType="numeric"
                      style={[styles.input, typography.tabular]}
                      placeholder="18"
                      placeholderTextColor={colors.textMuted}
                    />
                  </View>
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>Tax calculation</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <PillChip
                      label="Inclusive in price"
                      compact
                      active={taxInclusive}
                      onPress={() => setTaxInclusive(true)}
                    />
                    <PillChip
                      label="Add on top"
                      compact
                      active={!taxInclusive}
                      onPress={() => setTaxInclusive(false)}
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </HairlineCard>

          <HairlineCard>
            <Text style={styles.sectionMiniLbl}>Optional Bank Details (Invoice Footer)</Text>
            <View style={{ gap: 10, marginTop: 10 }}>
              <View style={styles.field}>
                <Text style={styles.label}>Bank name</Text>
                <TextInput
                  value={bankName}
                  onChangeText={setBankName}
                  style={styles.input}
                  placeholder="HDFC Bank"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Account number</Text>
                <TextInput
                  value={bankAccountNumber}
                  onChangeText={setBankAccountNumber}
                  keyboardType="number-pad"
                  style={[styles.input, typography.tabular]}
                  placeholder="Optional"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>IFSC / Routing code</Text>
                <TextInput
                  value={bankIfsc}
                  onChangeText={setBankIfsc}
                  autoCapitalize="characters"
                  style={[styles.input, typography.tabular]}
                  placeholder="HDFC0000184"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>
          </HairlineCard>
        </View>
      ) : null}

      {tab === 'payment' ? (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>Bill prefix</Text>
              <TextInput
                value={billPrefix}
                onChangeText={setBillPrefix}
                autoCapitalize="characters"
                maxLength={5}
                style={[styles.input, typography.tabular]}
                placeholder="SKY"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>User ID prefix</Text>
              <TextInput
                value={userPrefix}
                onChangeText={setUserPrefix}
                autoCapitalize="characters"
                maxLength={4}
                style={[styles.input, typography.tabular]}
                placeholder="SF"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={[styles.field, { flex: 0.7 }]}>
              <Text style={styles.label}>Code</Text>
              <TextInput
                value={countryCode}
                onChangeText={setCountryCode}
                keyboardType="number-pad"
                style={[styles.input, typography.tabular]}
                placeholder="91"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>UPI ID (for unpaid Payment QR)</Text>
            <TextInput
              value={upiId}
              onChangeText={setUpiId}
              autoCapitalize="none"
              style={styles.input}
              placeholder="yourisp@okaxis"
              placeholderTextColor={colors.textMuted}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Payee display name</Text>
            <TextInput
              value={payee}
              onChangeText={setPayee}
              style={styles.input}
              placeholder={businessName || 'Your ISP name'}
              placeholderTextColor={colors.textMuted}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Custom invoice footer / terms</Text>
            <TextInput
              value={invoiceTerms}
              onChangeText={setInvoiceTerms}
              multiline
              style={[
                styles.input,
                { minHeight: 72, textAlignVertical: 'top', paddingTop: 10 },
              ]}
              placeholder="Shown at the bottom of every bill image"
              placeholderTextColor={colors.textMuted}
            />
          </View>
        </View>
      ) : null}
    </SheetModal>
  );
};

export const SettlementsListModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { settings, settlements, getCollector, isAdmin, activeCollector } = useCRM();

  const list = useMemo(
    () =>
      isAdmin
        ? settlements
        : settlements.filter((s) => s.collectorId === activeCollector?.id),
    [settlements, isAdmin, activeCollector]
  );

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Cash Handovers"
      subtitle={`${list.length} settled handovers`}
    >
      {list.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="No handovers yet"
          subtitle="Settled cash collections from collectors appear here."
        />
      ) : (
        <HairlineCard padded={false}>
          {list.map((s, idx) => {
            const col = getCollector(s.collectorId);
            return (
              <View
                key={s.id}
                style={[styles.billRow, idx < list.length - 1 && styles.rowBorder]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.billNo}>{col?.name ?? 'Collector'}</Text>
                  <Text style={styles.billDate}>
                    {formatShortDate(s.date)}
                    {s.note ? ` · ${s.note}` : ''}
                  </Text>
                </View>
                <Text style={[styles.billAmt, typography.tabular, { color: colors.paidText }]}>
                  {formatCurrency(s.amount, settings.currencySymbol)}
                </Text>
              </View>
            );
          })}
        </HairlineCard>
      )}
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  waBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  waBtnText: {
    color: colors.textInverse,
    fontSize: 14.5,
    fontWeight: '600',
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSoft,
  },
  outlineBtnText: {
    color: colors.accent,
    fontSize: 13.5,
    fontWeight: '600',
  },
  exportFeedback: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.paidText,
    textAlign: 'center',
  },
  footerSplit: {
    flexDirection: 'row',
    gap: 8,
  },
  splitOutlineBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  splitOutlineText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.accent,
  },
  receipt: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  receiptTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptBrand: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  receiptSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  receiptBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  receiptBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  dashedLine: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderBottomColor: colors.borderStrong,
    marginVertical: 16,
  },
  receiptAmountBlock: {
    alignItems: 'center',
    gap: 3,
  },
  receiptAmountLabel: {
    fontSize: 11.5,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontWeight: '600',
  },
  receiptAmount: {
    fontSize: 32,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.8,
  },
  receiptCycle: {
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  validBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  validBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
  receiptRows: {
    gap: 10,
  },
  rRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rLabel: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  rValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  qrCenter: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 8,
  },
  qrAmount: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    marginTop: 6,
  },
  qrPayee: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  upiPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  upiIdText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.text,
  },
  qrHint: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
    marginTop: 4,
  },
  sentMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.paidText,
    marginTop: 4,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.text,
  },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  billTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  billNo: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.text,
  },
  billStatusTag: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.paidText,
    backgroundColor: colors.paidBg,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radius.xs,
  },
  billCust: {
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  billDate: {
    fontSize: 11,
    color: colors.textMuted,
  },
  billRight: {
    alignItems: 'flex-end',
    gap: 5,
  },
  billAmt: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  miniWaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  miniWaText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.accent,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  input: {
    height: 42,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.text,
  },
  brandEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 12,
  },
  brandEditName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  brandEditSub: {
    fontSize: 12,
    color: colors.textMuted,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionMiniLbl: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSubtle,
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchSelected: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
