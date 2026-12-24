import React, { useMemo } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { PERMISSION_DEFINITIONS } from '../types/crm';
import { formatCurrency, getInitials, percent } from '../utils/format';
import { EmptyState, HairlineCard, SectionLabel, ThinBar } from '../components/MinimalPrimitives';

interface CollectorsScreenProps {
  onOpenCollector: (collectorId: string) => void;
  onOpenAddCollector: () => void;
}

export const CollectorsScreen: React.FC<CollectorsScreenProps> = ({
  onOpenCollector,
  onOpenAddCollector,
}) => {
  const {
    settings,
    collectors,
    customers,
    activeCollector,
    isAdmin,
    getArea,
  } = useCRM();

  const list = useMemo(
    () => (isAdmin ? collectors : activeCollector ? [activeCollector] : []),
    [isAdmin, collectors, activeCollector]
  );

  const summary = useMemo(() => {
    let totalCash = 0;
    let totalCollected = 0;
    let totalEstimated = 0;
    for (const col of list) {
      totalCash += col.unsettledCash;
      const assigned = customers.filter((c) => c.collectorId === col.id);
      for (const c of assigned) {
        totalEstimated += c.monthlyAmount;
        if (c.status === 'paid') totalCollected += c.monthlyAmount;
      }
    }
    return {
      totalCash,
      totalCollected,
      totalEstimated,
      remaining: Math.max(0, totalEstimated - totalCollected),
      rate: percent(totalCollected, totalEstimated),
    };
  }, [list, customers]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{isAdmin ? 'Collectors' : 'My Profile'}</Text>
          <Text style={styles.subtitle}>
            {isAdmin
              ? `${collectors.length} field agents · Zones & permissions`
              : `${activeCollector?.code ?? ''} · Assigned zones & handover`}
          </Text>
        </View>
        {isAdmin ? (
          <TouchableOpacity
            onPress={onOpenAddCollector}
            style={styles.addBtn}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={16} color={colors.textInverse} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Summary strip */}
      <HairlineCard>
        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Collected</Text>
            <Text style={[styles.summaryVal, typography.tabular, { color: colors.paidText }]}>
              {formatCurrency(summary.totalCollected, settings.currencySymbol)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Remaining</Text>
            <Text style={[styles.summaryVal, typography.tabular, { color: colors.unpaidText }]}>
              {formatCurrency(summary.remaining, settings.currencySymbol)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Cash in hand</Text>
            <Text style={[styles.summaryVal, typography.tabular, { color: colors.offlineText }]}>
              {formatCurrency(summary.totalCash, settings.currencySymbol)}
            </Text>
          </View>
        </View>
        <View style={{ marginTop: 12 }}>
          <ThinBar progress={summary.rate} height={5} />
          <Text style={[styles.rateCaption, typography.tabular]}>
            {summary.rate}% of {formatCurrency(summary.totalEstimated, settings.currencySymbol)} allocated revenue
          </Text>
        </View>
      </HairlineCard>

      {/* Collector list */}
      <View>
        <SectionLabel title={isAdmin ? 'Field Team' : 'Assigned Summary'} />
        {list.length === 0 ? (
          <HairlineCard>
            <EmptyState
              icon="user-plus"
              title="No collectors added yet"
              subtitle="Add field collectors, allocate zones, and set their login PIN and permissions."
              actionLabel={isAdmin ? 'Add first collector' : undefined}
              onAction={isAdmin ? onOpenAddCollector : undefined}
            />
          </HairlineCard>
        ) : (
        <View style={styles.stack}>
          {list.map((col) => {
            const assigned = customers.filter((c) => c.collectorId === col.id);
            const paid = assigned.filter((c) => c.status === 'paid');
            const est = assigned.reduce((s, c) => s + c.monthlyAmount, 0);
            const got = paid.reduce((s, c) => s + c.monthlyAmount, 0);
            const rem = Math.max(0, est - got);
            const offlineAmt = paid
              .filter((c) => c.paymentMode === 'offline')
              .reduce((s, c) => s + c.monthlyAmount, 0);
            const onlineAmt = paid
              .filter((c) => c.paymentMode === 'online')
              .reduce((s, c) => s + c.monthlyAmount, 0);
            const rate = percent(got, est);
            const permCount = PERMISSION_DEFINITIONS.filter(
              (p) => col.permissions[p.key]
            ).length;
            const zoneNames = col.areaIds
              .map((id) => getArea(id)?.name)
              .filter(Boolean)
              .join(', ');

            return (
              <TouchableOpacity
                key={col.id}
                onPress={() => onOpenCollector(col.id)}
                activeOpacity={0.74}
                style={styles.card}
              >
                <View style={styles.cardTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitials(col.name)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name} numberOfLines={1}>
                        {col.name}
                      </Text>
                      <Text style={[styles.codeTag, typography.tabular]}>
                        {col.code}
                      </Text>
                    </View>
                    <Text style={styles.zones} numberOfLines={1}>
                      {zoneNames || 'No zones assigned'}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={16} color={colors.textMuted} />
                </View>

                <View style={styles.progressBlock}>
                  <View style={styles.progressLabelRow}>
                    <Text style={[styles.progressPrimary, typography.tabular]}>
                      {formatCurrency(got, settings.currencySymbol)}{' '}
                      <Text style={styles.progressMuted}>
                        / {formatCurrency(est, settings.currencySymbol)}
                      </Text>
                    </Text>
                    <Text style={[styles.progressPct, typography.tabular]}>
                      {rate}%
                    </Text>
                  </View>
                  <ThinBar
                    progress={rate}
                    height={5}
                    color={rate >= 70 ? colors.accent : colors.dueDot}
                  />
                </View>

                <View style={styles.statsRow}>
                  <Text style={[styles.statText, typography.tabular]}>
                    {paid.length}/{assigned.length} paid
                  </Text>
                  <Text style={styles.dot}>·</Text>
                  <Text style={[styles.statText, typography.tabular]}>
                    Rem {formatCurrency(rem, settings.currencySymbol)}
                  </Text>
                  <Text style={styles.dot}>·</Text>
                  <Text style={[styles.statText, typography.tabular]}>
                    Off {formatCurrency(offlineAmt, settings.currencySymbol)}
                  </Text>
                  <Text style={styles.dot}>·</Text>
                  <Text style={[styles.statText, typography.tabular]}>
                    On {formatCurrency(onlineAmt, settings.currencySymbol)}
                  </Text>
                </View>

                <View style={styles.footerRow}>
                  <View style={styles.permPill}>
                    <Feather name="shield" size={11} color={colors.textSecondary} />
                    <Text style={[styles.permText, typography.tabular]}>
                      {permCount}/{PERMISSION_DEFINITIONS.length} permissions
                    </Text>
                  </View>
                  {col.unsettledCash > 0 ? (
                    <View style={styles.cashBadge}>
                      <Text style={[styles.cashBadgeText, typography.tabular]}>
                        Handover {formatCurrency(col.unsettledCash, settings.currencySymbol)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.settledBadge}>All settled</Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: 120,
    gap: spacing.xxl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13.5,
    color: colors.textMuted,
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textInverse,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryItem: {
    flex: 1,
    gap: 2,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.border,
    marginHorizontal: 10,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  summaryVal: {
    fontSize: 15,
    fontWeight: '700',
  },
  rateCaption: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 6,
  },
  stack: {
    gap: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: 14,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  codeTag: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.textSecondary,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radius.xs,
  },
  zones: {
    fontSize: 12.5,
    color: colors.textMuted,
    marginTop: 1,
  },
  progressBlock: {
    gap: 6,
  },
  progressLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressPrimary: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text,
  },
  progressMuted: {
    fontWeight: '400',
    color: colors.textMuted,
  },
  progressPct: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  statText: {
    fontSize: 11.5,
    color: colors.textSecondary,
  },
  dot: {
    color: colors.borderStrong,
    fontSize: 11,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  permPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  permText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  cashBadge: {
    backgroundColor: colors.offlineBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  cashBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.offlineText,
  },
  settledBadge: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.paidText,
  },
});
