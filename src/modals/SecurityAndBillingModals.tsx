import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { useTheme } from '../theme/ThemeContext';
import { getPlatformPlanTier, PLATFORM_PLAN_TIERS, PLATFORM_PRICING } from '../types/crm';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  formatExactDateTime,
  formatFullDate,
  formatTimeAgo,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { hapticLight, hapticSelection } from '../utils/haptics';
import { checkBiometricSupport, maskPhone } from '../utils/security';
import { buildUpiUri, openWhatsAppChat } from '../utils/whatsapp';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  HairlineCard,
  MinimalSwitch,
  SheetModal,
} from '../components/MinimalPrimitives';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const PLAN_LABELS: Record<1 | 3 | 6 | 12, string> = {
  1: '1 Month',
  3: '3 Months',
  6: '6 Months',
  12: '12 Months',
};

const SpringButton: React.FC<{
  onPress: () => void;
  style?: object;
  accessibilityLabel: string;
  children: React.ReactNode;
}> = ({ onPress, style, accessibilityLabel, children }) => {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (value: number) => {
    Animated.spring(scale, {
      toValue: value,
      damping: 22,
      stiffness: 380,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={() => {
        hapticLight();
        onPress();
      }}
      onPressIn={() => animateTo(0.972)}
      onPressOut={() => animateTo(1)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

export const SubscriptionMandateModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { activeTenant, settings, billingState, platformBilling } = useCRM();
  const { isDark, palette } = useTheme();
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(3);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) {
      setQrExpanded(false);
      setUpiCopied(false);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    }
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, [visible]);

  const baseMonthlyPrice =
    platformBilling.planPrices?.[1] ?? PLATFORM_PRICING.monthlyPrice;
  const resolvedTiers = PLATFORM_PLAN_TIERS.map((t) => {
    const price = platformBilling.planPrices?.[t.months] ?? t.price;
    const regularPrice =
      t.months === 1 ? price : Math.max(price, baseMonthlyPrice * t.months);
    const savings = Math.max(0, regularPrice - price);
    const discountPct =
      regularPrice > 0 ? Math.round((savings / regularPrice) * 100) : 0;
    const monthlyEquivalent = Math.round(price / t.months);
    return {
      ...t,
      price,
      regularPrice,
      savings,
      discountPct,
      monthlyEquivalent,
    };
  });

  const selectedTier =
    resolvedTiers.find((t) => t.months === months) ??
    resolvedTiers.find((t) => t.months === 3) ??
    resolvedTiers[0];
  const amount = selectedTier.price;
  const isGrace = billingState.mode === 'grace_readonly';
  const hasUpi = Boolean(platformBilling.upiId);
  const appName = platformBilling.platformName || 'Next 19';
  const upiUri = hasUpi
    ? buildUpiUri({
        upiId: platformBilling.upiId,
        payeeName: platformBilling.payeeName || appName,
        amount,
        note: appName,
      })
    : '';

  // Accessible high-contrast semantic tokens for both Dark and Light mode
  const surface = palette.surface;
  const textPrimary = palette.text;
  const textSecondary = isDark
    ? 'rgba(235, 235, 245, 0.68)'
    : 'rgba(17, 19, 21, 0.64)';
  const divider = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(17, 19, 21, 0.08)';
  const cardBorder = isDark
    ? 'rgba(255, 255, 255, 0.12)'
    : 'rgba(17, 19, 21, 0.09)';
  const activeGreen = isDark ? '#30D158' : '#1B7A34';
  const activeGreenTint = isDark
    ? 'rgba(48, 209, 88, 0.10)'
    : 'rgba(27, 122, 52, 0.08)';
  const warningText = isDark ? '#FFB340' : '#A14200';
  const warningTint = isDark
    ? 'rgba(255, 159, 10, 0.13)'
    : 'rgba(255, 149, 0, 0.12)';
  const ctaBg = isDark ? '#F5F5F7' : '#111315';
  const ctaText = isDark ? '#08080A' : '#FFFFFF';
  const qrFrameBg = isDark ? '#F7F7F9' : '#FFFFFF';

  const handleSelectPlan = (nextMonths: 1 | 3 | 6 | 12) => {
    if (nextMonths === months) return;
    hapticSelection();
    setMonths(nextMonths);
  };

  const handleToggleQrSize = () => {
    hapticSelection();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setQrExpanded((prev) => !prev);
  };

  const handleShareOrCopyUpi = async () => {
    if (!platformBilling.upiId) return;
    hapticSelection();
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(platformBilling.upiId);
        setUpiCopied(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setUpiCopied(false), 1800);
        return;
      } catch {
        // Fall through to Share
      }
    }
    Share.share({ message: platformBilling.upiId }).catch(() => {});
  };

  const handlePayUpi = () => {
    if (upiUri) Linking.openURL(upiUri).catch(() => {});
  };

  const handleSendScreenshot = () => {
    const tierFallback = getPlatformPlanTier(months);
    const pct = selectedTier.discountPct || tierFallback.discountPct;
    const msg = `Hi! I have paid ${formatCurrency(amount, '₹')} for *${settings.businessName}* (${settings.ownerEmail || settings.ownerPhone}) — *${months} Month${months === 1 ? '' : 's'}* subscription${pct > 0 ? ` (${pct}% off)` : ''}. Sharing screenshot here.`;
    openWhatsAppChat(platformBilling.whatsapp, msg, '91');
  };

  const statusLabel = isGrace
    ? `Read-only · ${billingState.graceDaysLeft} day${billingState.graceDaysLeft === 1 ? '' : 's'} left to renew`
    : `Active · Valid until ${formatFullDate(
        billingState.renewalDate || activeTenant.renewalDate
      )}`;

  const footerContent = (
    <View style={styles.footerWrap}>
      {hasUpi ? (
        <SpringButton
          onPress={handlePayUpi}
          accessibilityLabel={`Pay ${formatCurrency(amount, '₹')} for ${PLAN_LABELS[months]} via UPI`}
          style={[styles.primaryPayBtn, { backgroundColor: ctaBg }]}
        >
          <View style={styles.primaryPayCenter}>
            <Text style={[styles.primaryPayText, typography.tabular, { color: ctaText }]}>
              Pay {formatCurrency(amount, '₹')} via UPI
            </Text>
          </View>
          <View
            style={[
              styles.primaryPayArrowWrap,
              {
                backgroundColor: isDark
                  ? 'rgba(8, 8, 10, 0.08)'
                  : 'rgba(255, 255, 255, 0.14)',
              },
            ]}
          >
            <Feather name="arrow-up-right" size={16} color={ctaText} />
          </View>
        </SpringButton>
      ) : (
        <SpringButton
          onPress={handleSendScreenshot}
          accessibilityLabel="Send payment screenshot on WhatsApp"
          style={[styles.primaryPayBtn, { backgroundColor: ctaBg }]}
        >
          <Feather name="send" size={16} color={ctaText} />
          <Text style={[styles.primaryPayText, { color: ctaText }]}>
            Send Payment Screenshot on WhatsApp
          </Text>
        </SpringButton>
      )}

      {hasUpi ? (
        <TouchableOpacity
          onPress={() => {
            hapticSelection();
            handleSendScreenshot();
          }}
          activeOpacity={0.68}
          hitSlop={{ top: 6, bottom: 6, left: 16, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel="Already paid? Send payment screenshot on WhatsApp"
          style={styles.secondaryActionBtn}
        >
          <Feather name="check-circle" size={14} color={activeGreen} />
          <Text style={[styles.secondaryActionText, { color: textSecondary }]}>
            Already paid?{' '}
            <Text style={{ color: textPrimary, fontWeight: '600' }}>
              Send screenshot
            </Text>
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={isGrace ? 'Renew Subscription' : 'Plan & Access'}
      subtitle={`${PLATFORM_PRICING.planName} · All features included`}
      footer={footerContent}
    >
      {/* Status Banner (icon + label, never color alone) */}
      <View
        style={[
          styles.statusPill,
          {
            backgroundColor: isGrace ? warningTint : activeGreenTint,
            borderColor: isGrace
              ? isDark
                ? 'rgba(255, 159, 10, 0.28)'
                : 'rgba(181, 71, 8, 0.22)'
              : isDark
              ? 'rgba(48, 209, 88, 0.26)'
              : 'rgba(27, 122, 52, 0.18)',
          },
        ]}
      >
        <Feather
          name={isGrace ? 'alert-circle' : 'check-circle'}
          size={15}
          color={isGrace ? warningText : activeGreen}
        />
        <Text
          style={[
            styles.statusPillText,
            { color: isGrace ? warningText : activeGreen },
          ]}
        >
          {statusLabel}
        </Text>
      </View>

      {isGrace ? (
        <Text style={[styles.graceHint, { color: textSecondary }]}>
          Your data is safe and unlocks right after payment verification.
        </Text>
      ) : null}

      {/* Apple-style Grouped Inset Plan Picker — all 4 durations side-by-side */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.sectionEyebrow, { color: textSecondary }]}>
          Billing Cycle
        </Text>
        <View
          accessibilityRole="radiogroup"
          style={[
            styles.planListCard,
            { backgroundColor: surface, borderColor: cardBorder },
          ]}
        >
          {resolvedTiers.map((t, index) => {
            const selected = months === t.months;
            const isLast = index === resolvedTiers.length - 1;
            const badgeText =
              t.months === 3
                ? 'Popular'
                : t.months === 12
                ? 'Best Value'
                : undefined;

            return (
              <Pressable
                key={t.months}
                onPress={() => handleSelectPlan(t.months)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={`${PLAN_LABELS[t.months]}${badgeText ? `, ${badgeText}` : ''}, ${formatCurrency(t.price, '₹')}, ${formatCurrency(t.monthlyEquivalent, '₹')} per month${t.savings > 0 ? `, save ${formatCurrency(t.savings, '₹')}, ${t.discountPct}% off` : ''}`}
                style={({ pressed }) => [
                  styles.planRow,
                  !isLast && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: divider,
                  },
                  selected && {
                    backgroundColor: activeGreenTint,
                  },
                  pressed && {
                    opacity: 0.82,
                  },
                ]}
              >
                {/* Leading Selection Indicator (shape + fill, never color alone) */}
                <View
                  style={[
                    styles.radioCircle,
                    selected
                      ? { backgroundColor: activeGreen, borderColor: activeGreen }
                      : {
                          backgroundColor: 'transparent',
                          borderColor: isDark
                            ? 'rgba(235, 235, 245, 0.30)'
                            : 'rgba(17, 19, 21, 0.24)',
                        },
                  ]}
                >
                  {selected ? (
                    <Feather
                      name="check"
                      size={12}
                      color={isDark ? '#08080A' : '#FFFFFF'}
                    />
                  ) : null}
                </View>

                {/* Duration & Effective Rate */}
                <View style={styles.planMeta}>
                  <View style={styles.planTitleRow}>
                    <Text style={[styles.planTitle, { color: textPrimary }]}>
                      {PLAN_LABELS[t.months]}
                    </Text>
                    {badgeText ? (
                      <View
                        style={[
                          styles.planBadge,
                          {
                            backgroundColor:
                              t.months === 12
                                ? activeGreenTint
                                : isDark
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'rgba(17, 19, 21, 0.06)',
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.planBadgeText,
                            {
                              color:
                                t.months === 12 ? activeGreen : textSecondary,
                            },
                          ]}
                        >
                          {badgeText}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.planSub,
                      typography.tabular,
                      { color: textSecondary },
                    ]}
                  >
                    {formatCurrency(t.monthlyEquivalent, '₹')} / mo
                    {t.savings > 0 ? (
                      <Text style={{ color: activeGreen, fontWeight: '600' }}>
                        {` · Save ${t.discountPct}%`}
                      </Text>
                    ) : null}
                  </Text>
                </View>

                {/* Trailing Price */}
                <View style={styles.planPriceCol}>
                  <Text
                    style={[
                      styles.planPrice,
                      typography.tabular,
                      { color: textPrimary },
                    ]}
                  >
                    {formatCurrency(t.price, '₹')}
                  </Text>
                  {t.savings > 0 ? (
                    <Text
                      style={[
                        styles.planStrike,
                        typography.tabular,
                        { color: textSecondary },
                      ]}
                    >
                      {formatCurrency(t.regularPrice, '₹')}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Wallet-style Horizontal UPI QR Pass (tap QR to enlarge inline) */}
      {hasUpi ? (
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionEyebrow, { color: textSecondary }]}>
            Scan to Pay
          </Text>
          <View
            style={[
              styles.qrPassCard,
              { backgroundColor: surface, borderColor: cardBorder },
              qrExpanded && styles.qrPassCardExpanded,
            ]}
          >
            <TouchableOpacity
              onPress={handleToggleQrSize}
              activeOpacity={0.86}
              accessibilityRole="button"
              accessibilityLabel={
                qrExpanded ? 'Shrink UPI QR code' : 'Enlarge UPI QR code'
              }
              style={styles.qrTapWrap}
            >
              <QrCodeSvg
                value={upiUri}
                size={qrExpanded ? 204 : 108}
                padding={qrExpanded ? 14 : 9}
                frameRadius={qrExpanded ? radius.lg : radius.md}
                bgColor={qrFrameBg}
                borderColor={
                  isDark
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'rgba(17, 19, 21, 0.08)'
                }
              />
            </TouchableOpacity>

            <View
              style={[
                styles.qrInfoCol,
                qrExpanded && styles.qrInfoColExpanded,
              ]}
            >
              <Text
                style={[
                  styles.qrHeadline,
                  { color: textPrimary },
                  qrExpanded && { textAlign: 'center' },
                ]}
              >
                {qrExpanded
                  ? `${formatCurrency(amount, '₹')} · ${PLAN_LABELS[months]}`
                  : 'Scan from another phone'}
              </Text>
              <Text
                style={[
                  styles.qrApps,
                  { color: textSecondary },
                  qrExpanded && { textAlign: 'center' },
                ]}
              >
                GPay · PhonePe · Paytm · Any UPI
              </Text>

              <TouchableOpacity
                onPress={handleShareOrCopyUpi}
                activeOpacity={0.72}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Share UPI ID ${platformBilling.upiId}`}
                style={[
                  styles.upiIdRow,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.06)'
                      : 'rgba(17, 19, 21, 0.045)',
                    borderColor: divider,
                  },
                  qrExpanded && { alignSelf: 'center' },
                ]}
              >
                <Text
                  style={[styles.upiIdText, { color: textPrimary }]}
                  numberOfLines={1}
                >
                  {upiCopied ? 'Copied UPI ID' : platformBilling.upiId}
                </Text>
                <Feather
                  name={upiCopied ? 'check' : Platform.OS === 'web' ? 'copy' : 'share'}
                  size={13}
                  color={upiCopied ? activeGreen : textSecondary}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleToggleQrSize}
                activeOpacity={0.68}
                hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
                style={qrExpanded ? { alignSelf: 'center' } : undefined}
              >
                <Text style={[styles.qrHintLink, { color: textSecondary }]}>
                  {qrExpanded ? 'Tap QR to shrink' : 'Tap QR to enlarge'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}

      <Text style={[styles.footnote, { color: textSecondary }]}>
        {isGrace
          ? `Paying ${formatCurrency(amount, '₹')} adds ${months} month${months === 1 ? '' : 's'} immediately after verification.`
          : `Early renewals stack onto your expiry date (${formatFullDate(
              billingState.renewalDate || activeTenant.renewalDate
            )}).`}
      </Text>
    </SheetModal>
  );
};

export const SecurityCenterModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const {
    session,
    activeTenant,
    isAdmin,
    isSuperAdmin,
    securityPrefs,
    updateSecurityPrefs,
    auditLogs,
    fetchActivityLogs,
    logout,
  } = useCRM();

  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioLabel, setBioLabel] = useState('Biometric lock');
  const [liveLogs, setLiveLogs] = useState(auditLogs);

  useEffect(() => {
    if (!visible) {
      setLiveLogs([]);
      return;
    }
    let active = true;
    checkBiometricSupport().then((res) => {
      if (!active) return;
      setBioAvailable(res.available);
      setBioLabel(res.label);
    });
    if (isSuperAdmin || isAdmin) {
      fetchActivityLogs().then((rows) => {
        if (active) setLiveLogs(rows);
      });
    }
    return () => {
      active = false;
    };
  }, [visible, isSuperAdmin, isAdmin, fetchActivityLogs]);

  const scopedLogs = isSuperAdmin
    ? liveLogs.slice(0, 50)
    : isAdmin
    ? liveLogs.filter((l) => l.tenantId === activeTenant.id).slice(0, 50)
    : [];

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Security & Audit Log"
      subtitle="Session protection & tenant isolation"
    >
      <HairlineCard padded={false}>
        <InfoRow label="Authentication" value="Email OTP (passwordless)" />
        <InfoRow
          label="Active Account"
          value={session?.email || (session ? maskPhone(session.phone) : '—')}
          mono
        />
        <InfoRow label="Token Storage" value="Keychain / Keystore" />
        <InfoRow
          label="Tenant Scope"
          value={`Isolated (${activeTenant.id.slice(0, 12)}…)`}
          last
        />
      </HairlineCard>

      <HairlineCard>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.rowTitle}>{bioLabel}</Text>
            <Text style={styles.rowSub}>
              {bioAvailable
                ? 'Require device verification to reopen app'
                : 'Not available on this device / web browser'}
            </Text>
          </View>
          <MinimalSwitch
            value={securityPrefs.biometricLockEnabled}
            disabled={!bioAvailable}
            onValueChange={(v) => updateSecurityPrefs({ biometricLockEnabled: v })}
          />
        </View>
      </HairlineCard>

      {isSuperAdmin || isAdmin ? (
        <HairlineCard padded={false}>
          <View style={styles.logHeader}>
            <Text style={styles.microLabel}>ACTIVITY & SECURITY LOG</Text>
          </View>
          {scopedLogs.length === 0 ? (
            <Text style={styles.emptyLog}>No events recorded yet.</Text>
          ) : (
            scopedLogs.map((log, idx) => (
              <View
                key={log.id}
                style={[
                  styles.logRow,
                  idx < scopedLogs.length - 1 && styles.rowBorder,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.logEvent}>{log.event}</Text>
                  <Text style={styles.logMeta}>
                    {log.actor} · {formatExactDateTime(log.timestamp)} ({formatTimeAgo(log.timestamp)})
                  </Text>
                </View>
              </View>
            ))
          )}
        </HairlineCard>
      ) : null}

      <TouchableOpacity onPress={logout} style={styles.cancelBtn}>
        <Feather name="log-out" size={14} color={colors.unpaidText} />
        <Text style={styles.cancelBtnText}>Sign out & revoke session</Text>
      </TouchableOpacity>
    </SheetModal>
  );
};

const InfoRow: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  last?: boolean;
}> = ({ label, value, mono, last }) => (
  <View style={[styles.infoRow, !last && styles.rowBorder]}>
    <Text style={styles.infoKey}>{label}</Text>
    <Text style={[styles.infoVal, mono && typography.tabular]} numberOfLines={1}>
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  microLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoKey: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  infoVal: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  rowSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  logHeader: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  logRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  logEvent: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  logMeta: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 1,
  },
  emptyLog: {
    padding: spacing.lg,
    textAlign: 'center',
    fontSize: 13,
    color: colors.textMuted,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.unpaidText,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  graceHint: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: -6,
    paddingHorizontal: 2,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  planListCard: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planMeta: {
    flex: 1,
    gap: 2,
  },
  planTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  planTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  planBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  planSub: {
    fontSize: 13,
  },
  planPriceCol: {
    alignItems: 'flex-end',
    gap: 1,
  },
  planPrice: {
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  planStrike: {
    fontSize: 12,
    textDecorationLine: 'line-through',
    opacity: 0.72,
  },
  qrPassCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  qrPassCardExpanded: {
    flexDirection: 'column',
    alignItems: 'center',
    paddingVertical: 18,
  },
  qrTapWrap: {
    flexShrink: 0,
  },
  qrInfoCol: {
    flex: 1,
    gap: 5,
  },
  qrInfoColExpanded: {
    flex: 0,
    width: '100%',
    alignItems: 'center',
    marginTop: 2,
  },
  qrHeadline: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  qrApps: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  upiIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 3,
    maxWidth: '100%',
  },
  upiIdText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  qrHintLink: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  footnote: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    paddingHorizontal: 12,
    marginTop: -2,
  },
  footerWrap: {
    gap: 6,
  },
  primaryPayBtn: {
    minHeight: 52,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 52,
    paddingVertical: 12,
    gap: 8,
  },
  primaryPayCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryPayText: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  primaryPayArrowWrap: {
    position: 'absolute',
    right: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryActionText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
});
