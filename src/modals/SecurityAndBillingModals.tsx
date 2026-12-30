import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { PLATFORM_PRICING } from '../types/crm';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  diffDaysFromToday,
  formatExactDateTime,
  formatFullDate,
  formatTimeAgo,
} from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { checkBiometricSupport, maskPhone } from '../utils/security';
import {
  HairlineCard,
  MinimalSwitch,
  SheetModal,
} from '../components/MinimalPrimitives';

export const SubscriptionMandateModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const { activeTenant, toggleMandateAutoDebit, cancelOwnMandate } = useCRM();
  const mandate = activeTenant.mandate;
  const trialDaysLeft = Math.max(0, diffDaysFromToday(mandate.trialEndsAt));
  const isTrial = mandate.status === 'trial_active';
  const paymentsActive = mandate.authAmount > 0;

  const statusColor =
    mandate.status === 'active'
      ? colors.paidText
      : mandate.status === 'trial_active'
      ? colors.dueText
      : colors.unpaidText;
  const statusBg =
    mandate.status === 'active'
      ? colors.paidBg
      : mandate.status === 'trial_active'
      ? colors.dueBg
      : colors.unpaidBg;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Plan & Access"
      subtitle={`${PLATFORM_PRICING.planName} · ₹2,500 / month`}
    >
      <HairlineCard>
        <View style={styles.topRow}>
          <View>
            <Text style={styles.microLabel}>Single Standard Plan</Text>
            <Text style={[styles.heroPrice, typography.tabular]}>
              {formatCurrency(PLATFORM_PRICING.monthlyPrice)}
              <Text style={styles.heroUnit}> / mo</Text>
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: statusBg }]}>
            <Text style={[styles.badgeText, { color: statusColor }]}>
              {!paymentsActive
                ? 'FULL ACCESS'
                : isTrial
                ? `TRIAL · ${trialDaysLeft}d LEFT`
                : mandate.status.replace('_', ' ').toUpperCase()}
            </Text>
          </View>
        </View>

        <Text style={styles.descText}>
          {!paymentsActive
            ? 'All Standard Plan features are currently unlocked with billing paused. No payment or autopay mandate is active.'
            : isTrial
            ? `Your ₹1 mandate is verified. First automated ₹2,500 debit is scheduled on ${formatFullDate(
                mandate.nextDebitDate
              )}.`
            : mandate.status === 'active'
            ? `Autopay active. Next automated debit of ₹2,500 is scheduled on ${formatFullDate(
                mandate.nextDebitDate
              )}.`
            : 'Autopay mandate is inactive. Contact support to reactivate.'}
        </Text>
      </HairlineCard>

      <HairlineCard padded={false}>
        <InfoRow label="Access ID" value={mandate.mandateId} mono />
        <InfoRow
          label="Billing Status"
          value={!paymentsActive ? 'Paused (Complimentary access)' : '₹1 e-Mandate paid'}
        />
        {paymentsActive && mandate.upiHandle ? (
          <InfoRow label="UPI Handle" value={mandate.upiHandle} />
        ) : null}
        <InfoRow
          label="Renewal Date"
          value={formatFullDate(mandate.nextDebitDate)}
          last={!mandate.lastDebitAt}
        />
        {mandate.lastDebitAt ? (
          <InfoRow
            label="Last Debit"
            value={`${formatCurrency(mandate.lastDebitAmount ?? 2500)} · ${formatTimeAgo(
              mandate.lastDebitAt
            )}`}
            last
          />
        ) : null}
      </HairlineCard>

      {paymentsActive && mandate.status !== 'cancelled' ? (
        <HairlineCard>
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.rowTitle}>Automated monthly debit</Text>
              <Text style={styles.rowSub}>
                Razorpay UPI Autopay · ₹2,500 / month
              </Text>
            </View>
            <MinimalSwitch
              value={mandate.autoDebitEnabled}
              onValueChange={toggleMandateAutoDebit}
            />
          </View>
        </HairlineCard>
      ) : null}

      {paymentsActive && mandate.status !== 'cancelled' ? (
        <TouchableOpacity
          onPress={cancelOwnMandate}
          style={styles.cancelBtn}
          activeOpacity={0.75}
        >
          <Feather name="x-circle" size={14} color={colors.unpaidText} />
          <Text style={styles.cancelBtnText}>Cancel autopay mandate</Text>
        </TouchableOpacity>
      ) : null}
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
});
