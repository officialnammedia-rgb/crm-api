import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Customer, PaymentMode, PLAN_TERMS, PlanTermMonths } from '../types/crm';
import {
  diffDaysFromToday,
  formatDueLabel,
  formatShortDate,
  formatTermLabel,
  getTodayISO,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';

interface CustomerRowProps {
  customer: Customer;
  planName: string;
  planMonthlyPrice: number;
  areaName: string;
  collectorName: string;
  currencySymbol: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onOpenDetail: () => void;
  onMarkPaid: (
    mode: PaymentMode,
    options?: { amountOverride?: number; termMonthsOverride?: PlanTermMonths }
  ) => void;
  onMarkUnpaid: () => void;
  onQuickCheck: () => void;
  onSendBillWA: () => void;
  onOpenBill: () => void;
  onSendFollowUpWA: () => void;
  onOpenQr: () => void;
  canOffline: boolean;
  canOnline: boolean;
  canUndo: boolean;
  canFollowUp: boolean;
  isLast?: boolean;
}

export const CustomerRow: React.FC<CustomerRowProps> = ({
  customer,
  planName,
  planMonthlyPrice,
  areaName,
  currencySymbol,
  expanded,
  onToggleExpand,
  onOpenDetail,
  onMarkPaid,
  onMarkUnpaid,
  onQuickCheck,
  onSendBillWA,
  onOpenBill,
  onSendFollowUpWA,
  onOpenQr,
  canOffline,
  canOnline,
  canUndo,
  canFollowUp,
  isLast = false,
}) => {
  const [draftTerm, setDraftTerm] = useState<PlanTermMonths>(customer.termMonths || 1);
  const [draftAmount, setDraftAmount] = useState(String(customer.monthlyAmount));

  useEffect(() => {
    if (expanded) {
      setDraftTerm(customer.termMonths || 1);
      setDraftAmount(String(customer.monthlyAmount));
    }
  }, [expanded, customer.termMonths, customer.monthlyAmount]);

  const baseForDraft = planMonthlyPrice > 0 ? planMonthlyPrice * draftTerm : customer.monthlyAmount;
  const parsedDraft = Number(draftAmount);
  const discountDiff =
    Number.isFinite(parsedDraft) && parsedDraft > 0
      ? Math.max(0, baseForDraft - Math.round(parsedDraft))
      : 0;
  const today = getTodayISO();
  const isPaid = customer.status === 'paid';
  const diff = diffDaysFromToday(customer.dueDate);
  const isDueSoon = !isPaid && (diff === 0 || diff === 1);
  const isFollowUpToday = customer.followUpDate === today;

  const badgeBg = isPaid
    ? colors.paidBg
    : isDueSoon
    ? colors.dueBg
    : colors.unpaidBg;
  const badgeText = isPaid
    ? colors.paidText
    : isDueSoon
    ? colors.dueText
    : colors.unpaidText;
  const dotColor = isPaid
    ? colors.paidDot
    : isDueSoon
    ? colors.dueDot
    : colors.unpaidDot;

  // Single concise status label
  const statusLabel = isPaid
    ? customer.paymentMode === 'online'
      ? 'Paid · Online'
      : 'Paid · Offline'
    : formatDueLabel(customer.dueDate, customer.status);

  // At most one crisp secondary tag to keep rows calm & clutter-free
  let subtleMeta: string | null = null;
  if (customer.advanceBalance > 0) {
    subtleMeta = `Adv ${formatCurrency(customer.advanceBalance, currencySymbol)}`;
  } else if (isPaid && customer.validTill) {
    subtleMeta =
      customer.termMonths > 1
        ? `${formatTermLabel(customer.termMonths, true)} · ${formatShortDate(customer.validTill)}`
        : `Till ${formatShortDate(customer.validTill)}`;
  } else if (!isPaid && customer.lastQrSentAt) {
    subtleMeta = 'QR sent';
  } else if (!isPaid && customer.lastReminderSentAt) {
    subtleMeta = 'Reminded';
  } else if (!isPaid && isFollowUpToday) {
    subtleMeta = 'Follow-up';
  } else if (!isPaid && customer.termMonths > 1) {
    subtleMeta = formatTermLabel(customer.termMonths, true);
  }

  return (
    <View style={[styles.wrap, !isLast && styles.divider]}>
      <View style={styles.mainRow}>
        {/* Instant 1-tap check circle */}
        <TouchableOpacity
          onPress={onQuickCheck}
          hitSlop={8}
          activeOpacity={0.7}
          style={[
            styles.checkCircle,
            isPaid && styles.checkCirclePaid,
            !isPaid && isDueSoon && styles.checkCircleDue,
          ]}
          accessibilityLabel={
            isPaid
              ? `Mark ${customer.userId} unpaid`
              : `Mark ${customer.userId} paid`
          }
        >
          {isPaid ? (
            <Feather name="check" size={12} color={colors.textInverse} />
          ) : (
            <View
              style={[
                styles.innerDot,
                { backgroundColor: isDueSoon ? colors.dueDot : 'transparent' },
              ]}
            />
          )}
        </TouchableOpacity>

        {/* Aligned 2-line center block */}
        <TouchableOpacity
          onPress={onOpenDetail}
          activeOpacity={0.7}
          style={styles.center}
        >
          <View style={styles.lineOne}>
            <Text style={styles.name} numberOfLines={1}>
              {customer.name}
            </Text>
            <TouchableOpacity
              onPress={onToggleExpand}
              activeOpacity={0.72}
              hitSlop={6}
              style={[
                styles.idPill,
                { backgroundColor: expanded ? colors.text : badgeBg },
              ]}
            >
              <View
                style={[
                  styles.idDot,
                  { backgroundColor: expanded ? colors.textInverse : dotColor },
                ]}
              />
              <Text
                style={[
                  styles.idText,
                  typography.tabular,
                  { color: expanded ? colors.textInverse : badgeText },
                ]}
              >
                {customer.userId}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.lineTwo}>
            <Text
              style={[
                styles.statusText,
                { color: isPaid ? colors.paidText : isDueSoon ? colors.dueText : colors.unpaidText },
              ]}
              numberOfLines={1}
            >
              {statusLabel}
            </Text>
            <Text style={styles.sep}>·</Text>
            <Text style={styles.metaText} numberOfLines={1}>
              {planName} · {areaName}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Clean right-aligned numeric column */}
        <TouchableOpacity
          onPress={onOpenDetail}
          activeOpacity={0.7}
          style={styles.right}
        >
          <Text
            style={[
              styles.amount,
              typography.tabular,
              isPaid && { color: colors.textSecondary },
            ]}
          >
            {formatCurrency(customer.monthlyAmount, currencySymbol)}
          </Text>
          {subtleMeta ? (
            <Text
              style={[
                styles.subtleMeta,
                customer.advanceBalance > 0
                  ? { color: colors.advanceText }
                  : { color: colors.textMuted },
              ]}
              numberOfLines={1}
            >
              {subtleMeta}
            </Text>
          ) : (
            <Text style={styles.subtleMeta}> </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Clean inline quick-action bar revealed on User ID tap */}
      {expanded ? (
        <View style={styles.quickStripWrap}>
          {/* Slim inline Term + Editable Bill Amount (for multi-month discounts) */}
          {!isPaid ? (
            <View style={styles.inlineEditor}>
              <View style={styles.termMiniGroup}>
                {PLAN_TERMS.map((t) => {
                  const active = draftTerm === t.months;
                  return (
                    <TouchableOpacity
                      key={t.months}
                      onPress={() => {
                        setDraftTerm(t.months);
                        if (planMonthlyPrice > 0) {
                          setDraftAmount(String(planMonthlyPrice * t.months));
                        }
                      }}
                      activeOpacity={0.75}
                      style={[
                        styles.termMiniBtn,
                        active && styles.termMiniBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.termMiniText,
                          typography.tabular,
                          active && styles.termMiniTextActive,
                        ]}
                      >
                        {t.months}m
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.amountEditWrap}>
                <Text style={styles.currPrefix}>{currencySymbol}</Text>
                <TextInput
                  value={draftAmount}
                  onChangeText={setDraftAmount}
                  keyboardType="numeric"
                  style={[styles.amountInput, typography.tabular]}
                  placeholder="Amount"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {discountDiff > 0 ? (
                <Text style={[styles.discTag, typography.tabular]}>
                  -{formatCurrency(discountDiff, currencySymbol)}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.quickStrip}>
            {!isPaid ? (
              <>
                <ActionPill
                  icon="dollar-sign"
                  label="Offline"
                  disabled={!canOffline}
                  onPress={() =>
                    onMarkPaid('offline', {
                      amountOverride:
                        Number.isFinite(parsedDraft) && parsedDraft > 0
                          ? parsedDraft
                          : undefined,
                      termMonthsOverride: draftTerm,
                    })
                  }
                  tone="sage"
                />
                <ActionPill
                  icon="smartphone"
                  label="Online"
                  disabled={!canOnline}
                  onPress={() =>
                    onMarkPaid('online', {
                      amountOverride:
                        Number.isFinite(parsedDraft) && parsedDraft > 0
                          ? parsedDraft
                          : undefined,
                      termMonthsOverride: draftTerm,
                    })
                  }
                  tone="blue"
                />
                <ActionPill
                  icon="send"
                  label="Remind"
                  disabled={!canFollowUp}
                  onPress={onSendFollowUpWA}
                  tone="neutral"
                />
                <ActionPill
                  icon="grid"
                  label="QR"
                  disabled={!canFollowUp}
                  onPress={onOpenQr}
                  tone="neutral"
                />
              </>
            ) : (
              <>
                <ActionPill
                  icon="send"
                  label="Send Bill"
                  onPress={onSendBillWA}
                  tone="sage"
                />
                <ActionPill
                  icon="file-text"
                  label="Receipt"
                  onPress={onOpenBill}
                  tone="neutral"
                />
                <ActionPill
                  icon={customer.paymentMode === 'offline' ? 'smartphone' : 'dollar-sign'}
                  label={customer.paymentMode === 'offline' ? 'Set Online' : 'Set Offline'}
                  disabled={
                    customer.paymentMode === 'offline' ? !canOnline : !canOffline
                  }
                  onPress={() =>
                    onMarkPaid(customer.paymentMode === 'offline' ? 'online' : 'offline')
                  }
                  tone="blue"
                />
                <ActionPill
                  icon="rotate-ccw"
                  label="Unpaid"
                  disabled={!canUndo}
                  onPress={onMarkUnpaid}
                  tone="danger"
                />
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
};

const ActionPill: React.FC<{
  icon: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone: 'sage' | 'blue' | 'danger' | 'neutral';
}> = ({ icon, label, onPress, disabled, tone }) => {
  const bg =
    tone === 'sage'
      ? colors.accentSoft
      : tone === 'blue'
      ? colors.onlineBg
      : tone === 'danger'
      ? colors.unpaidBg
      : colors.surface;
  const fg =
    tone === 'sage'
      ? colors.accent
      : tone === 'blue'
      ? colors.onlineText
      : tone === 'danger'
      ? colors.unpaidText
      : colors.textSecondary;
  const border =
    tone === 'sage'
      ? colors.accentBorder
      : tone === 'blue'
      ? 'rgba(77, 124, 254, 0.30)'
      : tone === 'danger'
      ? 'rgba(248, 113, 113, 0.30)'
      : colors.border;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.74}
      style={[
        styles.pillBtn,
        { backgroundColor: bg, borderColor: border },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Feather name={icon} size={11.5} color={fg} />
      <Text style={[styles.pillBtnText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    gap: 11,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  checkCirclePaid: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  checkCircleDue: {
    borderColor: colors.dueDot,
  },
  innerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  center: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  lineOne: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  name: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.text,
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  idPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    borderRadius: radius.xs + 1,
  },
  idDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
  },
  idText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  lineTwo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 0,
  },
  sep: {
    fontSize: 11,
    color: colors.borderStrong,
  },
  metaText: {
    fontSize: 12,
    color: colors.textMuted,
    flexShrink: 1,
  },
  right: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 64,
    gap: 2,
  },
  amount: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.text,
  },
  subtleMeta: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  quickStripWrap: {
    paddingLeft: 49,
    paddingRight: spacing.lg,
    paddingBottom: 11,
    paddingTop: 9,
    backgroundColor: colors.surfaceSubtle,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  inlineEditor: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  termMiniGroup: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    padding: 2,
    gap: 2,
  },
  termMiniBtn: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: radius.xs + 1,
  },
  termMiniBtnActive: {
    backgroundColor: colors.text,
  },
  termMiniText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  termMiniTextActive: {
    color: colors.textInverse,
  },
  amountEditWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    minWidth: 82,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    gap: 2,
  },
  currPrefix: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  amountInput: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    minWidth: 50,
    paddingVertical: 0,
  },
  discTag: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.paidText,
    backgroundColor: colors.paidBg,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: radius.xs,
  },
  quickStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  pillBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
