import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { getPlatformPlanTier, PLATFORM_PLAN_TIERS, PLATFORM_PRICING } from '../types/crm';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  formatExactDateTime,
  formatFullDate,
  formatTimeAgo,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { checkBiometricSupport, maskPhone } from '../utils/security';
import { buildUpiUri, openWhatsAppChat } from '../utils/whatsapp';
import { QrCodeSvg } from '../components/QrCodeSvg';
import {
  HairlineCard,
  MinimalSwitch,
  PillChip,
  SheetModal,
} from '../components/MinimalPrimitives';

export const SubscriptionMandateModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { activeTenant, settings, billingState, platformBilling } = useCRM();
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(3);

  const tier = getPlatformPlanTier(months);
  const amount = platformBilling.planPrices?.[months] ?? tier.price;
  const savings = Math.max(0, tier.regularPrice - amount);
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

  const handlePayUpi = () => {
    if (upiUri) Linking.openURL(upiUri).catch(() => {});
  };

  const handleSendScreenshot = () => {
    const msg = `Hi! I have paid ${formatCurrency(amount, '₹')} for *${settings.businessName}* (${settings.ownerEmail || settings.ownerPhone}) — *${months} Month${months === 1 ? '' : 's'}* subscription${tier.discountPct > 0 ? ` (${tier.discountPct}% off)` : ''}. Sharing screenshot here.`;
    openWhatsAppChat(platformBilling.whatsapp, msg, '91');
  };

  const statusColor = isGrace ? colors.dueText : colors.paidText;
  const statusBg = isGrace ? colors.dueBg : colors.paidBg;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={isGrace ? 'Renew Subscription' : 'Plan & Access'}
      subtitle={`${PLATFORM_PRICING.planName} · ₹999/mo intro · up to 20% off`}
    >
      <HairlineCard>
        <View style={styles.topRow}>
          <View>
            <Text style={styles.microLabel}>
              {tier.badge ? `${tier.badge} · ` : ''}₹{tier.monthlyEquivalent}/mo effective
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text style={[styles.heroPrice, typography.tabular]}>
                {formatCurrency(amount, '₹')}
                <Text style={styles.heroUnit}> / {months}M</Text>
              </Text>
              {savings > 0 ? (
                <Text
                  style={[
                    typography.tabular,
                    {
                      fontSize: 13,
                      color: colors.textMuted,
                      textDecorationLine: 'line-through',
                    },
                  ]}
                >
                  {formatCurrency(tier.regularPrice, '₹')}
                </Text>
              ) : null}
            </View>
            {savings > 0 ? (
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: colors.paidText, marginTop: 2 }}>
                Save {formatCurrency(savings, '₹')} ({tier.discountPct}% off)
              </Text>
            ) : null}
          </View>
          <View style={[styles.badge, { backgroundColor: statusBg }]}>
            <Text style={[styles.badgeText, { color: statusColor }]}>
              {isGrace
                ? `READ-ONLY · ${billingState.graceDaysLeft}d LEFT`
                : 'ACTIVE'}
            </Text>
          </View>
        </View>

        <Text style={styles.descText}>
          {isGrace
            ? `Subscription expired. You have ${billingState.graceDaysLeft} day(s) of read-only access left to renew. Your data is safe and unlocks right after payment verification.`
            : `Active till ${formatFullDate(
                billingState.renewalDate || activeTenant.renewalDate
              )}. Renew early anytime — days are added on top of your current expiry.`}
        </Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 }}>
          {PLATFORM_PLAN_TIERS.map((t) => (
            <PillChip
              key={t.months}
              label={
                t.months === 3
                  ? '3M · Popular'
                  : t.discountPct > 0
                  ? `${t.months}M · -${t.discountPct}%`
                  : '1M'
              }
              compact
              active={months === t.months}
              onPress={() => setMonths(t.months)}
            />
          ))}
        </View>
      </HairlineCard>

      {hasUpi ? (
        <HairlineCard>
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <QrCodeSvg value={upiUri} size={172} />
            <Text style={[styles.rowTitle, typography.tabular]}>
              {formatCurrency(amount, '₹')} · {platformBilling.upiId}
            </Text>
            <Text style={styles.rowSub}>
              Scan with GPay, PhonePe, Paytm, or any UPI app
            </Text>
          </View>
          <TouchableOpacity
            onPress={handlePayUpi}
            activeOpacity={0.82}
            style={styles.upiPrimaryBtn}
          >
            <Feather name="smartphone" size={15} color={colors.textInverse} />
            <Text style={styles.upiPrimaryText}>
              Pay {formatCurrency(amount, '₹')} with UPI App
            </Text>
          </TouchableOpacity>
        </HairlineCard>
      ) : null}

      <TouchableOpacity
        onPress={handleSendScreenshot}
        activeOpacity={0.82}
        style={hasUpi ? styles.waOutlineBtn : styles.upiPrimaryBtn}
      >
        <Feather
          name="send"
          size={15}
          color={hasUpi ? colors.accent : colors.textInverse}
        />
        <Text
          style={hasUpi ? styles.waOutlineText : styles.upiPrimaryText}
        >
          Send Payment Screenshot on WhatsApp
        </Text>
      </TouchableOpacity>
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
    if (!visible) return;
    checkBiometricSupport().then((res) => {
      setBioAvailable(res.available);
      setBioLabel(res.label);
    });
    if (isSuperAdmin || isAdmin) {
      fetchActivityLogs().then((rows) => setLiveLogs(rows));
    }
  }, [visible, isSuperAdmin, isAdmin, fetchActivityLogs]);

  const scopedLogs = isSuperAdmin
    ? liveLogs.slice(0, 50)
    : isAdmin
    ? liveLogs.filter((l) => l.tenantId === activeTenant.id || !l.tenantId).slice(0, 50)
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  heroPrice: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    marginTop: 2,
  },
  heroUnit: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textMuted,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  descText: {
    fontSize: 12.5,
    color: colors.textSecondary,
    lineHeight: 18,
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
  upiPrimaryBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  upiPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textInverse,
  },
  waOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  waOutlineText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.accent,
  },
});
