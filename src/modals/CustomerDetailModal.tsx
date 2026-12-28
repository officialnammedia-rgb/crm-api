import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Bill, PaymentMode, PLAN_TERMS, PlanTermMonths } from '../types/crm';
import {
  addDaysISO,
  formatDueLabel,
  formatFullDate,
  formatShortDate,
  formatTermLabel,
  formatTimeAgo,
  getTodayISO,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import {
  HairlineCard,
  PillChip,
  SegmentedTabs,
  SheetModal,
} from '../components/MinimalPrimitives';

type DetailTab = 'billing' | 'details' | 'bills';
type BillFilter = 'all' | 'paid' | 'void';

interface CustomerDetailModalProps {
  customerId: string | null;
  onClose: () => void;
  onEdit: (customerId: string) => void;
  onOpenBill: (billId: string) => void;
  onOpenQr: (customerId: string) => void;
}

export const CustomerDetailModal: React.FC<CustomerDetailModalProps> = ({
  customerId,
  onClose,
  onEdit,
  onOpenBill,
  onOpenQr,
}) => {
  const {
    settings,
    payments,
    bills,
    isAdmin,
    can,
    getCustomer,
    getArea,
    getPlan,
    getCollector,
    fetchCustomerBills,
    markCustomerPaid,
    markCustomerUnpaid,
    recordAdvance,
    updateFollowUp,
    sendBillOnWhatsApp,
    sendFollowUpOnWhatsApp,
    deleteCustomer,
  } = useCRM();

  const [tab, setTab] = useState<DetailTab>('billing');
  const [billAmountDraft, setBillAmountDraft] = useState('');
  const [billTermDraft, setBillTermDraft] = useState<PlanTermMonths>(1);
  const [advInput, setAdvInput] = useState('');
  const [advMode, setAdvMode] = useState<PaymentMode>('offline');
  const [advNote, setAdvNote] = useState('');
  const [clientBills, setClientBills] = useState<Bill[]>([]);
  const [billsLoading, setBillsLoading] = useState(false);
  const [billFilter, setBillFilter] = useState<BillFilter>('all');

  const customer = customerId ? getCustomer(customerId) : undefined;
  const plan = customer ? getPlan(customer.planId) : undefined;
  const area = customer ? getArea(customer.areaId) : undefined;
  const collector = customer ? getCollector(customer.collectorId) : undefined;

  useEffect(() => {
    if (customer) {
      setBillTermDraft(customer.termMonths || 1);
      setBillAmountDraft(String(customer.monthlyAmount));
    }
  }, [customer?.id, customer?.termMonths, customer?.monthlyAmount]);

  useEffect(() => {
    if (!customerId) {
      setClientBills([]);
      setBillFilter('all');
      setBillsLoading(false);
      return;
    }
    let active = true;
    setBillsLoading(true);
    fetchCustomerBills(customerId, 12)
      .then((rows) => {
        if (active) setClientBills(rows);
      })
      .finally(() => {
        if (active) setBillsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [customerId, customer?.status, customer?.latestBillId, fetchCustomerBills]);

  const draftBaseAmount = plan ? plan.price * billTermDraft : customer?.monthlyAmount ?? 0;
  const draftNum = Number(billAmountDraft);
  const draftDiscount =
    Number.isFinite(draftNum) && draftNum > 0
      ? Math.max(0, draftBaseAmount - Math.round(draftNum))
      : 0;

  const advancePayments = useMemo(
    () =>
      customer
        ? payments
            .filter((p) => p.customerId === customer.id && p.kind === 'advance')
            .slice(0, 12)
        : [],
    [customer, payments]
  );

  const hasVoidBills = useMemo(
    () => clientBills.some((b) => b.status === 'void'),
    [clientBills]
  );

  const filteredClientBills = useMemo(() => {
    if (billFilter === 'all') return clientBills;
    return clientBills.filter((b) => b.status === billFilter);
  }, [clientBills, billFilter]);

  const totalPaid12m = useMemo(
    () =>
      clientBills
        .filter((b) => b.status === 'paid')
        .reduce((sum, b) => sum + b.amount, 0),
    [clientBills]
  );

  const paidBillCount12m = useMemo(
    () => clientBills.filter((b) => b.status === 'paid').length,
    [clientBills]
  );

  const latestBill = useMemo(
    () =>
      customer?.latestBillId
        ? bills.find((b) => b.id === customer.latestBillId) ??
          clientBills.find((b) => b.id === customer.latestBillId)
        : undefined,
    [customer, bills, clientBills]
  );

  if (!customer) return null;

  const isPaid = customer.status === 'paid';

  const handleCall = () => {
    const clean = customer.phone.replace(/[^\d+]/g, '');
    if (clean) Linking.openURL(`tel:${clean}`).catch(() => {});
  };

  const handleRecordAdvance = () => {
    const amt = Number(advInput);
    if (!Number.isFinite(amt) || amt <= 0) return;
    if (recordAdvance(customer.id, amt, advMode, advNote)) {
      setAdvInput('');
      setAdvNote('');
    }
  };

  const handleDelete = () => {
    if (Platform.OS === 'web') {
      if (deleteCustomer(customer.id)) onClose();
      return;
    }
    Alert.alert(
      'Delete customer?',
      `Remove ${customer.name} (${customer.userId}) permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (deleteCustomer(customer.id)) onClose();
          },
        },
      ]
    );
  };

  return (
    <SheetModal
      visible={Boolean(customerId)}
      onClose={onClose}
      title={customer.name}
      subtitle={`${customer.userId} · ${plan?.name ?? 'Plan'}`}
      initialHeightRatio={0.8}
      allowExpandFull
      headerRight={
        can('edit_customer') ? (
          <TouchableOpacity
            onPress={() => {
              onClose();
              onEdit(customer.id);
            }}
            style={styles.editIconBtn}
            activeOpacity={0.7}
            accessibilityLabel="Edit customer"
          >
            <Feather name="edit-2" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null
      }
    >
      {/* Calm Apple summary strip: Username · Plan · Amount Paid · Green Tick */}
      <HairlineCard padded={false}>
        <View style={styles.summaryStrip}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.summaryUserId}>{customer.userId}</Text>
            <Text style={styles.summaryPlan} numberOfLines={1}>
              {plan ? `${plan.name} · ${plan.speedMbps} Mbps` : 'Broadband plan'}
            </Text>
          </View>

          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={[styles.summaryAmount, typography.tabular]}>
              {formatCurrency(customer.monthlyAmount, settings.currencySymbol)}
            </Text>
            <View
              style={[
                styles.summaryStatusRow,
                { backgroundColor: isPaid ? colors.paidBg : colors.unpaidBg },
              ]}
            >
              {isPaid ? (
                <Feather name="check" size={12} color={colors.paidText} />
              ) : null}
              <Text
                style={[
                  styles.summaryStatusText,
                  { color: isPaid ? colors.paidText : colors.unpaidText },
                ]}
              >
                {isPaid
                  ? 'Paid'
                  : formatDueLabel(customer.dueDate, customer.status)}
              </Text>
            </View>
          </View>
        </View>
      </HairlineCard>

      <SegmentedTabs<DetailTab>
        value={tab}
        onChange={setTab}
        items={[
          { key: 'billing', label: 'Billing' },
          { key: 'details', label: 'Details' },
          { key: 'bills', label: `Bills (${clientBills.length})` },
        ]}
      />

      {tab === 'billing' ? (
        <View style={styles.tabStack}>
          {/* Status + Payment Mode */}
          <HairlineCard>
            <View style={styles.billTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.microLabel}>
                  {formatTermLabel(billTermDraft)} bill · Edit for discount
                </Text>
                <View style={styles.billEditRow}>
                  <Text style={styles.billCurr}>{settings.currencySymbol}</Text>
                  <TextInput
                    value={billAmountDraft}
                    onChangeText={setBillAmountDraft}
                    keyboardType="numeric"
                    editable={can('collect_offline') || can('collect_online') || can('edit_customer')}
                    style={[styles.billAmountInput, typography.tabular]}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                  />
                  {draftDiscount > 0 ? (
                    <Text style={[styles.discBadge, typography.tabular]}>
                      -{formatCurrency(draftDiscount, settings.currencySymbol)} off
                    </Text>
                  ) : null}
                </View>
                {isPaid && customer.validTill ? (
                  <Text style={styles.validTillText}>
                    Valid till {formatFullDate(customer.validTill)}
                  </Text>
                ) : draftDiscount > 0 ? (
                  <Text style={styles.baseStrike}>
                    Standard {formatCurrency(draftBaseAmount, settings.currencySymbol)}
                  </Text>
                ) : null}
              </View>
              <View
                style={[
                  styles.statusPill,
                  { backgroundColor: isPaid ? colors.paidBg : colors.unpaidBg },
                ]}
              >
                <Text
                  style={[
                    styles.statusPillText,
                    { color: isPaid ? colors.paidText : colors.unpaidText },
                  ]}
                >
                  {isPaid
                    ? `Paid · ${customer.paymentMode === 'online' ? 'Online' : 'Offline'}`
                    : formatDueLabel(customer.dueDate, customer.status)}
                </Text>
              </View>
            </View>

            <View style={styles.toggleRow}>
              <TouchableOpacity
                onPress={() =>
                  markCustomerPaid(customer.id, 'offline', {
                    onOpenBill,
                    amountOverride:
                      Number.isFinite(draftNum) && draftNum > 0
                        ? draftNum
                        : undefined,
                    termMonthsOverride: billTermDraft,
                  })
                }
                disabled={!can('collect_offline')}
                activeOpacity={0.75}
                style={[
                  styles.modeBtn,
                  isPaid && customer.paymentMode === 'offline' && styles.modeBtnOfflineActive,
                  !can('collect_offline') && { opacity: 0.4 },
                ]}
              >
                <Feather
                  name="dollar-sign"
                  size={13}
                  color={
                    isPaid && customer.paymentMode === 'offline'
                      ? colors.textInverse
                      : colors.offlineText
                  }
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    isPaid && customer.paymentMode === 'offline' && { color: colors.textInverse },
                  ]}
                >
                  Offline
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() =>
                  markCustomerPaid(customer.id, 'online', {
                    onOpenBill,
                    amountOverride:
                      Number.isFinite(draftNum) && draftNum > 0
                        ? draftNum
                        : undefined,
                    termMonthsOverride: billTermDraft,
                  })
                }
                disabled={!can('collect_online')}
                activeOpacity={0.75}
                style={[
                  styles.modeBtn,
                  isPaid && customer.paymentMode === 'online' && styles.modeBtnOnlineActive,
                  !can('collect_online') && { opacity: 0.4 },
                ]}
              >
                <Feather
                  name="smartphone"
                  size={13}
                  color={
                    isPaid && customer.paymentMode === 'online'
                      ? colors.textInverse
                      : colors.onlineText
                  }
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    { color: colors.onlineText },
                    isPaid && customer.paymentMode === 'online' && { color: colors.textInverse },
                  ]}
                >
                  Online
                </Text>
              </TouchableOpacity>

              {isPaid ? (
                <TouchableOpacity
                  onPress={() => markCustomerUnpaid(customer.id)}
                  disabled={!can('undo_payment')}
                  activeOpacity={0.75}
                  style={[styles.modeBtn, !can('undo_payment') && { opacity: 0.4 }]}
                >
                  <Feather name="rotate-ccw" size={12.5} color={colors.unpaidText} />
                  <Text style={[styles.modeBtnText, { color: colors.unpaidText }]}>
                    Unpaid
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Quick Plan Term Selector */}
            {plan ? (
              <View style={styles.termSection}>
                <Text style={styles.microLabel}>Plan term</Text>
                <View style={styles.termChipsRow}>
                  {PLAN_TERMS.map((t) => (
                    <PillChip
                      key={t.months}
                      label={t.short}
                      compact
                      active={billTermDraft === t.months}
                      onPress={() => {
                        const term: PlanTermMonths = t.months;
                        setBillTermDraft(term);
                        setBillAmountDraft(String(plan.price * term));
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </HairlineCard>

          {/* One-Click WhatsApp Actions */}
          {isPaid && latestBill ? (
            <HairlineCard>
              <View style={styles.actionHeader}>
                <Text style={styles.sectionMini}>Auto-Generated Receipt</Text>
                <Text style={[styles.billNumTag, typography.tabular]}>
                  {latestBill.billNumber}
                </Text>
              </View>
              <View style={styles.twoBtnRow}>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onOpenBill(latestBill.id);
                  }}
                  activeOpacity={0.8}
                  style={styles.waPrimaryBtn}
                >
                  <Feather name="image" size={14} color={colors.textInverse} />
                  <Text style={styles.waPrimaryText}>Bill Image · Share</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => sendBillOnWhatsApp(latestBill.id)}
                  activeOpacity={0.75}
                  style={styles.secondaryBtn}
                >
                  <Feather name="send" size={14} color={colors.text} />
                  <Text style={styles.secondaryBtnText}>WA Text</Text>
                </TouchableOpacity>
              </View>
            </HairlineCard>
          ) : (
            <HairlineCard>
              <View style={styles.actionHeader}>
                <Text style={styles.sectionMini}>Follow-Up & Payment QR</Text>
                {customer.lastQrSentAt ? (
                  <Text style={styles.sentCaption}>
                    QR {formatTimeAgo(customer.lastQrSentAt)}
                  </Text>
                ) : customer.lastReminderSentAt ? (
                  <Text style={styles.sentCaption}>
                    Msg {formatTimeAgo(customer.lastReminderSentAt)}
                  </Text>
                ) : null}
              </View>
              <View style={styles.twoBtnRow}>
                <TouchableOpacity
                  onPress={() => sendFollowUpOnWhatsApp(customer.id, false)}
                  disabled={!can('manage_followups')}
                  activeOpacity={0.8}
                  style={[
                    styles.waPrimaryBtn,
                    !can('manage_followups') && { opacity: 0.45 },
                  ]}
                >
                  <Feather name="send" size={14} color={colors.textInverse} />
                  <Text style={styles.waPrimaryText}>Send Follow-up</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onClose();
                    onOpenQr(customer.id);
                  }}
                  disabled={!can('manage_followups')}
                  activeOpacity={0.75}
                  style={[
                    styles.secondaryBtn,
                    !can('manage_followups') && { opacity: 0.45 },
                  ]}
                >
                  <Feather name="grid" size={14} color={colors.text} />
                  <Text style={styles.secondaryBtnText}>Payment QR</Text>
                </TouchableOpacity>
              </View>
            </HairlineCard>
          )}

          {/* Follow-up Scheduler */}
          {can('manage_followups') ? (
            <HairlineCard>
              <View style={styles.actionHeader}>
                <Text style={styles.sectionMini}>Schedule Follow-up</Text>
                <Text style={styles.fuCurrent}>
                  {customer.followUpDate
                    ? formatShortDate(customer.followUpDate)
                    : 'None'}
                </Text>
              </View>
              <View style={styles.fuChips}>
                <PillChip
                  label="Today"
                  compact
                  active={customer.followUpDate === getTodayISO()}
                  onPress={() =>
                    updateFollowUp(customer.id, getTodayISO(), customer.followUpNote)
                  }
                />
                <PillChip
                  label="Tomorrow"
                  compact
                  active={customer.followUpDate === addDaysISO(1)}
                  onPress={() =>
                    updateFollowUp(customer.id, addDaysISO(1), customer.followUpNote)
                  }
                />
                <PillChip
                  label="+3 days"
                  compact
                  active={customer.followUpDate === addDaysISO(3)}
                  onPress={() =>
                    updateFollowUp(customer.id, addDaysISO(3), customer.followUpNote)
                  }
                />
                {customer.followUpDate ? (
                  <PillChip
                    label="Clear"
                    compact
                    onPress={() => updateFollowUp(customer.id, undefined, undefined)}
                  />
                ) : null}
              </View>
            </HairlineCard>
          ) : null}

          {/* Advance Payment */}
          {can('record_advance') ? (
            <HairlineCard>
              <View style={styles.actionHeader}>
                <Text style={styles.sectionMini}>Record Advance</Text>
                <Text style={[styles.advBal, typography.tabular]}>
                  Bal {formatCurrency(customer.advanceBalance, settings.currencySymbol)}
                </Text>
              </View>
              <View style={styles.advRow}>
                <TextInput
                  value={advInput}
                  onChangeText={setAdvInput}
                  keyboardType="numeric"
                  placeholder={`Amount (${settings.currencySymbol})`}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.advInput, typography.tabular]}
                />
                <PillChip
                  label="Off"
                  compact
                  active={advMode === 'offline'}
                  onPress={() => setAdvMode('offline')}
                />
                <PillChip
                  label="On"
                  compact
                  active={advMode === 'online'}
                  onPress={() => setAdvMode('online')}
                />
                <TouchableOpacity
                  onPress={handleRecordAdvance}
                  disabled={!Number(advInput)}
                  style={[
                    styles.advSaveBtn,
                    !Number(advInput) && { opacity: 0.45 },
                  ]}
                >
                  <Text style={styles.advSaveText}>Add</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                value={advNote}
                onChangeText={setAdvNote}
                placeholder="Optional note"
                placeholderTextColor={colors.textMuted}
                style={[styles.advNoteInput, { marginTop: 8 }]}
              />
            </HairlineCard>
          ) : null}
        </View>
      ) : null}

      {tab === 'details' ? (
        <View style={styles.tabStack}>
          <TouchableOpacity
            onPress={handleCall}
            style={styles.callBtn}
            activeOpacity={0.75}
          >
            <Feather name="phone" size={14} color={colors.accent} />
            <Text style={styles.callBtnText}>Call {customer.phone || 'customer'}</Text>
          </TouchableOpacity>

          <HairlineCard padded={false}>
            <InfoRow label="User ID" value={customer.userId} mono />
            <InfoRow label="Phone" value={customer.phone || '—'} />
            <InfoRow label="Address" value={customer.address || '—'} />
            <InfoRow
              label="Plan"
              value={plan ? `${plan.name} · ${plan.speedMbps} Mbps` : '—'}
            />
            <InfoRow
              label="Plan term"
              value={formatTermLabel(customer.termMonths)}
            />
            <InfoRow label="Area" value={area?.name ?? '—'} />
            <InfoRow
              label="Collector"
              value={collector ? `${collector.name} (${collector.code})` : '—'}
            />
            <InfoRow
              label={isPaid ? 'Valid till / Next due' : 'Due date'}
              value={formatFullDate(isPaid ? customer.validTill ?? customer.dueDate : customer.dueDate)}
              valueColor={isPaid ? colors.accent : undefined}
            />
            <InfoRow
              label="Advance"
              value={formatCurrency(customer.advanceBalance, settings.currencySymbol)}
              valueColor={customer.advanceBalance > 0 ? colors.advanceText : undefined}
              last={!customer.notes}
            />
            {customer.notes ? (
              <InfoRow label="Notes" value={customer.notes} last />
            ) : null}
          </HairlineCard>

          {isAdmin ? (
            <TouchableOpacity
              onPress={handleDelete}
              style={styles.deleteBtn}
              activeOpacity={0.75}
            >
              <Feather name="trash-2" size={14} color={colors.unpaidText} />
              <Text style={styles.deleteBtnText}>Remove customer</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {tab === 'bills' ? (
        <View style={styles.tabStack}>
          {/* Past 12 Months Summary */}
          <HairlineCard>
            <View style={styles.billsHeaderRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.microLabel}>Past 12 months</Text>
                <Text style={[styles.billsTotalAmt, typography.tabular]}>
                  {formatCurrency(totalPaid12m, settings.currencySymbol)}
                </Text>
              </View>
              <View style={styles.billsCountBadge}>
                <Text style={[styles.billsCountText, typography.tabular]}>
                  {paidBillCount12m} paid {paidBillCount12m === 1 ? 'bill' : 'bills'}
                </Text>
              </View>
            </View>
            {hasVoidBills ? (
              <View style={styles.billsFilterRow}>
                {(['all', 'paid', 'void'] as BillFilter[]).map((f) => (
                  <PillChip
                    key={f}
                    label={f === 'all' ? 'All' : f === 'paid' ? 'Paid' : 'Void'}
                    compact
                    active={billFilter === f}
                    onPress={() => setBillFilter(f)}
                  />
                ))}
              </View>
            ) : null}
          </HairlineCard>

          <HairlineCard padded={false}>
            {billsLoading && clientBills.length === 0 ? (
              <View style={styles.billsLoading}>
                <ActivityIndicator size="small" color={colors.textMuted} />
                <Text style={styles.emptyHist}>Loading past 12 months…</Text>
              </View>
            ) : filteredClientBills.length === 0 ? (
              <Text style={styles.emptyHist}>
                No bills issued in the last 12 months.
              </Text>
            ) : (
              filteredClientBills.map((b, idx) => {
                const isVoid = b.status === 'void';
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => {
                      onClose();
                      onOpenBill(b.id);
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.histRow,
                      idx < filteredClientBills.length - 1 && styles.rowBorder,
                    ]}
                    accessibilityLabel={`Open bill ${b.billNumber}`}
                  >
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={styles.billRowTop}>
                        <Text style={styles.histTitle}>
                          {b.billingCycle || formatShortDate(b.issuedDate)}
                        </Text>
                        <Text style={[styles.billNumMini, typography.tabular]}>
                          {b.billNumber}
                        </Text>
                        <View
                          style={[
                            styles.billMiniBadge,
                            {
                              backgroundColor: isVoid
                                ? colors.unpaidBg
                                : colors.paidBg,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.billMiniBadgeText,
                              {
                                color: isVoid
                                  ? colors.unpaidText
                                  : colors.paidText,
                              },
                            ]}
                          >
                            {isVoid ? 'Void' : 'Paid'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.histDate} numberOfLines={1}>
                        {formatTermLabel(b.termMonths, true)} ·{' '}
                        {b.mode === 'online' ? 'Online' : 'Offline'} · Till{' '}
                        {formatShortDate(b.validTill)}
                        {b.whatsappSentAt ? ' · WA' : ''}
                      </Text>
                    </View>
                    <View style={styles.billRowRight}>
                      <Text
                        style={[
                          styles.histAmt,
                          typography.tabular,
                          isVoid && { color: colors.textMuted, textDecorationLine: 'line-through' },
                        ]}
                      >
                        {formatCurrency(b.amount, settings.currencySymbol)}
                      </Text>
                      <View style={styles.billRowHint}>
                        <Feather name="image" size={11} color={colors.textMuted} />
                        <Feather
                          name="chevron-right"
                          size={13}
                          color="rgba(235, 235, 245, 0.28)"
                        />
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </HairlineCard>

          {advancePayments.length > 0 ? (
            <HairlineCard padded={false}>
              <View style={styles.advSectionHeader}>
                <Text style={styles.sectionMini}>Advance Payments</Text>
              </View>
              {advancePayments.map((p, idx) => (
                <View
                  key={p.id}
                  style={[
                    styles.histRow,
                    idx < advancePayments.length - 1 && styles.rowBorder,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histTitle}>
                      Advance · {p.mode === 'online' ? 'Online' : 'Offline'}
                    </Text>
                    <Text style={styles.histDate}>
                      {formatShortDate(p.date)}
                      {p.note ? ` · ${p.note}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.histAmt,
                      typography.tabular,
                      { color: colors.advanceText },
                    ]}
                  >
                    +{formatCurrency(p.amount, settings.currencySymbol)}
                  </Text>
                </View>
              ))}
            </HairlineCard>
          ) : null}
        </View>
      ) : null}
    </SheetModal>
  );
};

const InfoRow: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  valueColor?: string;
  last?: boolean;
}> = ({ label, value, mono, valueColor, last }) => (
  <View style={[styles.infoRow, !last && styles.rowBorder]}>
    <Text style={styles.infoLabel}>{label}</Text>
    <Text
      style={[
        styles.infoValue,
        mono && typography.tabular,
        valueColor ? { color: valueColor } : null,
      ]}
      numberOfLines={2}
    >
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  editIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabStack: {
    gap: spacing.md,
  },
  billTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  microLabel: {
    fontSize: 11.5,
    color: colors.textMuted,
    fontWeight: '500',
  },
  validTillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    marginTop: 2,
  },
  termSection: {
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  termChipsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  billAmount: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    marginTop: 2,
  },
  billEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  billCurr: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.textMuted,
  },
  billAmountInput: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
    minWidth: 88,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  discBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.paidText,
    backgroundColor: colors.paidBg,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  baseStrike: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 3,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeBtnOfflineActive: {
    backgroundColor: colors.emerald,
    borderColor: colors.emerald,
  },
  modeBtnOnlineActive: {
    backgroundColor: colors.sapphire,
    borderColor: colors.sapphire,
  },
  modeBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.offlineText,
  },
  actionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionMini: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  billNumTag: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
  },
  sentCaption: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.paidText,
  },
  twoBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: 16,
  },
  summaryUserId: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
    letterSpacing: 0.3,
  },
  summaryPlan: {
    fontSize: 15.5,
    fontWeight: '600',
    color: colors.text,
  },
  summaryAmount: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  summaryStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  summaryStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  waPrimaryBtn: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.text,
  },
  waPrimaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textInverse,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  fuCurrent: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.dueText,
  },
  fuChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  advBal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.advanceText,
  },
  advRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  advInput: {
    flex: 1,
    height: 38,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    fontSize: 13.5,
    color: colors.text,
  },
  advNoteInput: {
    height: 36,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    fontSize: 13,
    color: colors.text,
  },
  advSaveBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  advSaveText: {
    color: colors.textInverse,
    fontSize: 12.5,
    fontWeight: '600',
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  callBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.accent,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoLabel: {
    fontSize: 12.5,
    color: colors.textMuted,
    minWidth: 80,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
    flex: 1,
    textAlign: 'right',
  },
  histRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  histTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  histDate: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 1,
  },
  histAmt: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.paidText,
  },
  emptyHist: {
    padding: spacing.lg,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
  billsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  billsTotalAmt: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  billsCountBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  billsCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  billsFilterRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  billsLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  billRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  billNumMini: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  billMiniBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radius.xs,
  },
  billMiniBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  billRowRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  billRowHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  advSectionHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.unpaidText,
  },
});
