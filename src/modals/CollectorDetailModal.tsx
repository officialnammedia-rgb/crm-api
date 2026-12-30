import React, { useEffect, useMemo, useState } from 'react';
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
import { AuditLogEntry, PERMISSION_DEFINITIONS } from '../types/crm';
import { formatExactDateTime, formatShortDate } from '../utils/dates';
import { formatCurrency, percent } from '../utils/format';
import {
  HairlineCard,
  MinimalSwitch,
  PillChip,
  SegmentedTabs,
  SheetModal,
  ThinBar,
} from '../components/MinimalPrimitives';

type ColTab = 'overview' | 'access' | 'users' | 'activity';

interface CollectorDetailModalProps {
  collectorId: string | null;
  onClose: () => void;
  onOpenCustomer: (customerId: string) => void;
}

export const CollectorDetailModal: React.FC<CollectorDetailModalProps> = ({
  collectorId,
  onClose,
  onOpenCustomer,
}) => {
  const {
    settings,
    areas,
    customers,
    isAdmin,
    getCollector,
    getArea,
    updateCollector,
    toggleCollectorPermission,
    settleCollectorCash,
    fetchActivityLogs,
  } = useCRM();

  const [tab, setTab] = useState<ColTab>('overview');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [activityRows, setActivityRows] = useState<AuditLogEntry[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const collector = collectorId ? getCollector(collectorId) : undefined;

  useEffect(() => {
    setTab('overview');
    setSettleAmount('');
    setSettleNote('');
  }, [collectorId]);

  useEffect(() => {
    if (!isAdmin && tab === 'activity') {
      setTab('overview');
    }
  }, [isAdmin, tab]);

  useEffect(() => {
    if (!collectorId || !isAdmin || !collector) {
      setActivityRows([]);
      return;
    }
    let active = true;
    setActivityLoading(true);
    fetchActivityLogs(collector.code)
      .then((rows) => {
        if (active) setActivityRows(rows);
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [collectorId, collector?.code, isAdmin, fetchActivityLogs]);

  const assigned = useMemo(
    () =>
      collector ? customers.filter((c) => c.collectorId === collector.id) : [],
    [collector, customers]
  );

  const metrics = useMemo(() => {
    let est = 0;
    let got = 0;
    let online = 0;
    let offline = 0;
    let paidCount = 0;
    for (const c of assigned) {
      est += c.monthlyAmount;
      if (c.status === 'paid') {
        got += c.monthlyAmount;
        paidCount += 1;
        if (c.paymentMode === 'online') online += c.monthlyAmount;
        else offline += c.monthlyAmount;
      }
    }
    return {
      est,
      got,
      rem: Math.max(0, est - got),
      online,
      offline,
      paidCount,
      rate: percent(got, est),
    };
  }, [assigned]);

  if (!collector) return null;

  const toggleArea = (areaId: string) => {
    const exists = collector.areaIds.includes(areaId);
    const next = exists
      ? collector.areaIds.filter((id) => id !== areaId)
      : [...collector.areaIds, areaId];
    updateCollector(collector.id, { areaIds: next });
  };

  const handleSettle = (amount: number) => {
    if (amount <= 0) return;
    settleCollectorCash(collector.id, amount, settleNote);
    setSettleAmount('');
    setSettleNote('');
  };

  return (
    <SheetModal
      visible={Boolean(collectorId)}
      onClose={onClose}
      title={collector.name}
      subtitle={`${collector.code} · ${collector.phone}`}
    >
      <SegmentedTabs<ColTab>
        value={tab}
        onChange={setTab}
        items={
          isAdmin
            ? [
                { key: 'overview', label: 'Stats' },
                { key: 'access', label: 'Access' },
                { key: 'users', label: `Users (${assigned.length})` },
                { key: 'activity', label: 'Activity' },
              ]
            : [
                { key: 'overview', label: 'Performance' },
                { key: 'access', label: 'Access' },
                { key: 'users', label: `Users (${assigned.length})` },
              ]
        }
      />

      {tab === 'overview' ? (
        <View style={styles.tabStack}>
          <HairlineCard>
            <View style={styles.perfTop}>
              <Text style={styles.sectionMini}>Collection Rate</Text>
              <Text style={[styles.rateBadge, typography.tabular]}>
                {metrics.rate}%
              </Text>
            </View>
            <Text style={[styles.heroAmount, typography.tabular]}>
              {formatCurrency(metrics.got, settings.currencySymbol)}
              <Text style={styles.heroTarget}>
                {' '}
                / {formatCurrency(metrics.est, settings.currencySymbol)}
              </Text>
            </Text>
            <View style={{ marginVertical: 12 }}>
              <ThinBar progress={metrics.rate} height={6} />
            </View>
            <View style={styles.grid4}>
              <Stat
                label="Remaining"
                value={formatCurrency(metrics.rem, settings.currencySymbol)}
                color={colors.unpaidText}
              />
              <Stat
                label="Offline"
                value={formatCurrency(metrics.offline, settings.currencySymbol)}
              />
              <Stat
                label="Online"
                value={formatCurrency(metrics.online, settings.currencySymbol)}
                color={colors.onlineText}
              />
              <Stat label="Paid" value={`${metrics.paidCount}/${assigned.length}`} />
            </View>
          </HairlineCard>

          <HairlineCard>
            <View style={styles.perfTop}>
              <Text style={styles.sectionMini}>Cash Handover</Text>
              {collector.lastSettledDate ? (
                <Text style={styles.metaSmall}>
                  Last {formatShortDate(collector.lastSettledDate)}
                </Text>
              ) : null}
            </View>
            <View style={styles.handoverRow}>
              <Text style={[styles.cashBig, typography.tabular]}>
                {formatCurrency(collector.unsettledCash, settings.currencySymbol)}
              </Text>
              <Text style={styles.cashCaption}>pending with collector</Text>
            </View>

            {isAdmin && collector.unsettledCash > 0 ? (
              <View style={styles.settleBox}>
                <TouchableOpacity
                  onPress={() => handleSettle(collector.unsettledCash)}
                  activeOpacity={0.8}
                  style={styles.settleFullBtn}
                >
                  <Feather name="check" size={14} color={colors.textInverse} />
                  <Text style={styles.settleFullText}>
                    Mark {formatCurrency(collector.unsettledCash, settings.currencySymbol)} received
                  </Text>
                </TouchableOpacity>
                <View style={styles.customSettleRow}>
                  <TextInput
                    value={settleAmount}
                    onChangeText={setSettleAmount}
                    keyboardType="numeric"
                    placeholder="Partial"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.inputSmall, typography.tabular]}
                  />
                  <TextInput
                    value={settleNote}
                    onChangeText={setSettleNote}
                    placeholder="Note"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.inputSmall, { flex: 1.4 }]}
                  />
                  <TouchableOpacity
                    onPress={() => handleSettle(Number(settleAmount))}
                    disabled={!Number(settleAmount)}
                    style={[
                      styles.partialBtn,
                      !Number(settleAmount) && { opacity: 0.45 },
                    ]}
                  >
                    <Text style={styles.partialBtnText}>Log</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : collector.unsettledCash === 0 ? (
              <Text style={styles.allSettledLine}>All cash collections settled.</Text>
            ) : null}
          </HairlineCard>
        </View>
      ) : null}

      {tab === 'access' ? (
        <View style={styles.tabStack}>
          {/* OTP Login Info */}
          <HairlineCard>
            <View style={styles.perfTop}>
              <Text style={styles.sectionMini}>OTP Authentication</Text>
              <Text style={[styles.metaSmall, typography.tabular]}>
                {collector.code}
              </Text>
            </View>
            <Text style={styles.allSettledLine}>
              Signs in passwordlessly via 6-digit Email OTP sent to{' '}
              {collector.email || collector.phone || 'registered email'}.
            </Text>
          </HairlineCard>

          {/* Allocated Areas */}
          <HairlineCard>
            <Text style={[styles.sectionMini, { marginBottom: 10 }]}>
              Allocated Areas
            </Text>
            <View style={styles.chipWrap}>
              {areas.map((a) => (
                <PillChip
                  key={a.id}
                  label={`${a.name} (${a.code})`}
                  active={collector.areaIds.includes(a.id)}
                  compact
                  onPress={() => {
                    if (isAdmin) toggleArea(a.id);
                  }}
                />
              ))}
            </View>
          </HairlineCard>

          {/* Granular Permissions */}
          <HairlineCard padded={false}>
            <View style={styles.permHeader}>
              <Text style={styles.sectionMini}>Permissions</Text>
              <Text style={styles.metaSmall}>
                {isAdmin ? 'Auto-saved' : 'Read only'}
              </Text>
            </View>
            {PERMISSION_DEFINITIONS.map((p, idx) => (
              <View
                key={p.key}
                style={[
                  styles.permRow,
                  idx < PERMISSION_DEFINITIONS.length - 1 && styles.rowBorder,
                ]}
              >
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.permTitle}>{p.label}</Text>
                  <Text style={styles.permDesc}>{p.description}</Text>
                </View>
                <MinimalSwitch
                  value={Boolean(collector.permissions[p.key])}
                  disabled={!isAdmin}
                  onValueChange={() => toggleCollectorPermission(collector.id, p.key)}
                />
              </View>
            ))}
          </HairlineCard>
        </View>
      ) : null}

      {tab === 'users' ? (
        <HairlineCard padded={false}>
          {assigned.length === 0 ? (
            <Text style={styles.emptyLine}>No users allocated yet.</Text>
          ) : (
            assigned.map((c, idx) => (
              <TouchableOpacity
                key={c.id}
                onPress={() => {
                  onClose();
                  onOpenCustomer(c.id);
                }}
                activeOpacity={0.7}
                style={[
                  styles.custRow,
                  idx < assigned.length - 1 && styles.rowBorder,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.custName} numberOfLines={1}>
                    {c.name}{' '}
                    <Text style={[styles.custId, typography.tabular]}>
                      {c.userId}
                    </Text>
                  </Text>
                  <Text style={styles.custSub}>
                    {getArea(c.areaId)?.name ?? 'Zone'} ·{' '}
                    {c.status === 'paid'
                      ? `Paid (${c.paymentMode === 'online' ? 'Online' : 'Offline'})`
                      : 'Unpaid'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.custAmt,
                    typography.tabular,
                    {
                      color:
                        c.status === 'paid' ? colors.paidText : colors.unpaidText,
                    },
                  ]}
                >
                  {formatCurrency(c.monthlyAmount, settings.currencySymbol)}
                </Text>
              </TouchableOpacity>
            ))
          )}
        </HairlineCard>
      ) : null}
      {tab === 'activity' && isAdmin ? (
        <HairlineCard padded={false}>
          {activityLoading && activityRows.length === 0 ? (
            <View style={{ padding: spacing.lg, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.textMuted} />
            </View>
          ) : activityRows.length === 0 ? (
            <Text style={styles.emptyLine}>
              No logged activity for {collector.name} yet.
            </Text>
          ) : (
            activityRows.map((log, idx) => (
              <View
                key={log.id}
                style={[
                  styles.custRow,
                  idx < activityRows.length - 1 && styles.rowBorder,
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.custName}>{log.event}</Text>
                  <Text style={styles.custSub}>
                    {log.actor} · {formatExactDateTime(log.timestamp)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </HairlineCard>
      ) : null}
    </SheetModal>
  );
};

const Stat: React.FC<{ label: string; value: string; color?: string }> = ({
  label,
  value,
  color,
}) => (
  <View style={{ flex: 1, minWidth: 64 }}>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={[styles.statVal, typography.tabular, color ? { color } : null]}>
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  tabStack: {
    gap: spacing.md,
  },
  perfTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionMini: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
  },
  rateBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.paidText,
    backgroundColor: colors.paidBg,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  heroAmount: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  heroTarget: {
    fontSize: 14,
    fontWeight: '400',
    color: colors.textMuted,
  },
  grid4: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  statVal: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
    marginTop: 2,
  },
  metaSmall: {
    fontSize: 11.5,
    color: colors.textMuted,
  },
  handoverRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  cashBig: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.offlineText,
  },
  cashCaption: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  settleBox: {
    marginTop: 12,
    gap: 8,
  },
  settleFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  settleFullText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.textInverse,
  },
  customSettleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  inputSmall: {
    flex: 1,
    height: 36,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    fontSize: 13,
    color: colors.text,
  },
  partialBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partialBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textInverse,
  },
  allSettledLine: {
    marginTop: 6,
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.paidText,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  permHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  permTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
  },
  permDesc: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 1,
  },
  custRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  custName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
  },
  custId: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  custSub: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 1,
  },
  custAmt: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  emptyLine: {
    padding: spacing.lg,
    textAlign: 'center',
    fontSize: 13,
    color: colors.textMuted,
  },
});
