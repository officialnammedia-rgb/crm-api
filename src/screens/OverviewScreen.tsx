import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { useTheme } from '../theme/ThemeContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { CustomerFilter } from '../types/crm';
import {
  addDaysISO,
  diffDaysFromToday,
  formatTimeAgo,
  getTodayISO,
} from '../utils/dates';
import { formatCurrency, getInitials, percent } from '../utils/format';
import { HairlineCard, SectionLabel, ThinBar } from '../components/MinimalPrimitives';
import { BrandMark } from '../components/BrandMark';
import {
  ArcGaugeTile,
  ChartRange,
  DailyBarPoint,
  GoalTrackCard,
  HeroSplineCard,
  RevenueChartSheet,
  WaveStatTile,
} from '../components/AnalyticsCharts';

interface OverviewScreenProps {
  onJumpToCustomers: (filter: CustomerFilter) => void;
  onOpenAddCustomer: () => void;
  onOpenCollector: (collectorId: string) => void;
  onOpenRoleSwitcher: () => void;
  onJumpToCollectors: () => void;
  onOpenBill: (billId: string) => void;
  onOpenBillsList: () => void;
}

export const OverviewScreen: React.FC<OverviewScreenProps> = ({
  onJumpToCustomers,
  onOpenAddCustomer,
  onOpenCollector,
  onOpenRoleSwitcher,
  onJumpToCollectors,
  onOpenBill,
  onOpenBillsList,
}) => {
  const { isDark, palette } = useTheme();
  const {
    session,
    settings,
    customers,
    visibleCustomers,
    collectors,
    bills,
    payments,
    activeCollector,
    isAdmin,
    can,
  } = useCRM();

  const [chartSheetOpen, setChartSheetOpen] = useState(false);
  const [chartRange, setChartRange] = useState<ChartRange>('7d');

  const today = getTodayISO();
  const tomorrow = addDaysISO(1);

  const revenuePool = useMemo(() => {
    if (isAdmin || can('view_revenue')) return customers;
    return visibleCustomers;
  }, [isAdmin, can, customers, visibleCustomers]);

  const stats = useMemo(() => {
    let estimated = 0;
    let collected = 0;
    let online = 0;
    let offline = 0;
    let advanceTotal = 0;
    let paidCount = 0;
    let dueToday = 0;
    let dueTomorrow = 0;
    let unpaidCount = 0;
    let followupToday = 0;
    let advanceCount = 0;

    for (const c of revenuePool) {
      estimated += c.monthlyAmount;
      advanceTotal += c.advanceBalance;
      if (c.status === 'paid') {
        collected += c.monthlyAmount;
        paidCount += 1;
        if (c.paymentMode === 'online') online += c.monthlyAmount;
        else offline += c.monthlyAmount;
      }
    }

    for (const c of visibleCustomers) {
      if (c.status === 'unpaid') {
        unpaidCount += 1;
        if (c.dueDate === today) dueToday += 1;
        if (c.dueDate === tomorrow) dueTomorrow += 1;
      }
      if (c.followUpDate === today) followupToday += 1;
      if (c.advanceBalance > 0) advanceCount += 1;
    }

    const totalCashPending = collectors.reduce(
      (sum, col) => sum + col.unsettledCash,
      0
    );

    return {
      estimated,
      collected,
      remaining: Math.max(0, estimated - collected),
      online,
      offline,
      advanceTotal,
      paidCount,
      totalCount: revenuePool.length,
      dueToday,
      dueTomorrow,
      unpaidCount,
      followupToday,
      advanceCount,
      totalCashPending,
      rate: percent(collected, estimated),
    };
  }, [revenuePool, visibleCustomers, collectors, today, tomorrow]);

  const summarizePayments = (subset: typeof payments) => {
    let amount = 0;
    let onlineAmount = 0;
    let offlineAmount = 0;
    for (const p of subset) {
      amount += p.amount;
      if (p.mode === 'online') onlineAmount += p.amount;
      else offlineAmount += p.amount;
    }
    return {
      amount,
      paymentCount: subset.length,
      onlineAmount,
      offlineAmount,
    };
  };

  const weeklySeries = useMemo(() => {
    const source = isAdmin
      ? payments
      : payments.filter((p) => p.collectorId === activeCollector?.id);
    const out: DailyBarPoint[] = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const iso = addDaysISO(offset);
      const d = new Date(`${iso}T00:00:00`);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 3);
      const fullLabel = d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      const statsDay = summarizePayments(source.filter((p) => p.date === iso));
      out.push({ label, fullLabel, isToday: offset === 0, ...statsDay });
    }
    return out;
  }, [isAdmin, payments, activeCollector]);

  // Multi-range time series for the expandable chart sheet (7D / 30D / 3M / 12M)
  const rangedSeries = useMemo<DailyBarPoint[]>(() => {
    const source = isAdmin
      ? payments
      : payments.filter((p) => p.collectorId === activeCollector?.id);

    if (chartRange === '7d') return weeklySeries;

    if (chartRange === '30d') {
      const out: DailyBarPoint[] = [];
      for (let offset = -29; offset <= 0; offset += 1) {
        const iso = addDaysISO(offset);
        const d = new Date(`${iso}T00:00:00`);
        const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        const fullLabel = d.toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        });
        const statsDay = summarizePayments(source.filter((p) => p.date === iso));
        out.push({ label, fullLabel, isToday: offset === 0, ...statsDay });
      }
      return out;
    }

    if (chartRange === '3m') {
      // 12 weekly buckets (~90 days) with exact start–end range label
      const out: DailyBarPoint[] = [];
      for (let w = 11; w >= 0; w -= 1) {
        const startIso = addDaysISO(-(w * 7 + 6));
        const endIso = addDaysISO(-(w * 7));
        const startDate = new Date(`${startIso}T00:00:00`);
        const endDate = new Date(`${endIso}T00:00:00`);
        const startShort = startDate.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        });
        const endShort = endDate.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        });
        const statsWeek = summarizePayments(
          source.filter((p) => p.date >= startIso && p.date <= endIso)
        );
        out.push({
          label: endShort,
          fullLabel: `${startShort} – ${endShort}`,
          isToday: w === 0,
          ...statsWeek,
        });
      }
      return out;
    }

    // 12m: 12 monthly buckets
    const out: DailyBarPoint[] = [];
    const now = new Date();
    for (let m = 11; m >= 0; m -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-IN', { month: 'short' });
      const fullLabel = dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const statsMonth = summarizePayments(source.filter((p) => p.date.startsWith(ym)));
      out.push({ label, fullLabel, isToday: m === 0, ...statsMonth });
    }
    return out;
  }, [chartRange, isAdmin, payments, activeCollector, weeklySeries]);

  const collectorRows = useMemo(() => {
    const list = isAdmin
      ? collectors
      : activeCollector
      ? [activeCollector]
      : [];
    return list.map((col) => {
      const assigned = customers.filter((c) => c.collectorId === col.id);
      const est = assigned.reduce((s, c) => s + c.monthlyAmount, 0);
      const got = assigned
        .filter((c) => c.status === 'paid')
        .reduce((s, c) => s + c.monthlyAmount, 0);
      return { col, assignedCount: assigned.length, est, got, rate: percent(got, est) };
    });
  }, [isAdmin, collectors, activeCollector, customers]);

  const recentBills = useMemo(() => {
    const source = isAdmin
      ? bills
      : bills.filter((b) => b.collectorId === activeCollector?.id);
    return source.filter((b) => b.status === 'paid').slice(0, 4);
  }, [isAdmin, bills, activeCollector]);

  const queueItems: {
    key: CustomerFilter;
    label: string;
    count: number;
    dot: string;
  }[] = [
    { key: 'due_today', label: 'Due today', count: stats.dueToday, dot: colors.dueDot },
    { key: 'due_tomorrow', label: 'Tomorrow', count: stats.dueTomorrow, dot: '#FBBF24' },
    { key: 'unpaid', label: 'Unpaid', count: stats.unpaidCount, dot: colors.unpaidDot },
    { key: 'followup', label: 'Follow-ups', count: stats.followupToday, dot: '#E07AB2' },
    { key: 'advance', label: 'Advance', count: stats.advanceCount, dot: colors.advanceDot },
    { key: 'paid', label: 'Paid', count: stats.paidCount, dot: colors.paidDot },
  ];

  const todayLabel = new Date()
    .toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    .toUpperCase();

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Apple-style Minimal Top Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.dateKicker, { color: palette.textMuted }]}>
            {todayLabel}
            {!isAdmin && activeCollector ? `  ·  ${activeCollector.code}` : ''}
          </Text>
          <Text style={[styles.brandTitle, { color: palette.text }]} numberOfLines={1}>
            {settings.businessName}
          </Text>
        </View>
        <TouchableOpacity
          onPress={session?.role === 'admin' ? onOpenRoleSwitcher : onOpenBillsList}
          activeOpacity={0.78}
          style={[
            styles.avatarBtn,
            { borderColor: palette.borderStrong },
          ]}
        >
          <BrandMark
            businessName={settings.businessName}
            logoUri={settings.logoUri}
            brandColor={settings.brandColor}
            size={38}
            rounded={19}
          />
        </TouchableOpacity>
      </View>

      {/* 1. Signature Hero Spline Card (scrubbable + tap to expand 7D/30D/3M/12M sheet) */}
      <HeroSplineCard
        title={isAdmin || can('view_revenue') ? 'Monthly Collected' : 'My Collections'}
        amount={stats.collected}
        deltaLabel={`${stats.rate}% of target`}
        caption={`${stats.paidCount}/${stats.totalCount} paid`}
        currencySymbol={settings.currencySymbol}
        data={weeklySeries}
        isDark={isDark}
        onPress={() => setChartSheetOpen(true)}
      />

      {/* Expandable interactive Revenue Chart Sheet (80% -> Full Screen) */}
      <RevenueChartSheet
        visible={chartSheetOpen}
        onClose={() => setChartSheetOpen(false)}
        range={chartRange}
        onChangeRange={setChartRange}
        data={rangedSeries}
        currencySymbol={settings.currencySymbol}
        isDark={isDark}
      />

      {/* 2. Signature Dual Ambient-Glow Bento Tiles */}
      <View style={styles.bentoRow}>
        <WaveStatTile
          label="Online"
          amount={stats.online}
          currencySymbol={settings.currencySymbol}
          sublabel={`Cash ${formatCurrency(stats.offline, settings.currencySymbol)}`}
          data={weeklySeries}
          isDark={isDark}
          onPress={() => onJumpToCustomers('paid')}
        />
        <ArcGaugeTile
          label="Progress"
          percentage={stats.rate}
          sublabel={`${formatCurrency(stats.remaining, settings.currencySymbol)} left`}
          isDark={isDark}
          onPress={() => onJumpToCustomers('unpaid')}
        />
      </View>

      {/* 3. Sleek Monthly Goal Capsule Track */}
      <GoalTrackCard
        label="Monthly goal"
        current={stats.collected}
        target={stats.estimated}
        currencySymbol={settings.currencySymbol}
        isDark={isDark}
      />

      {/* 4. Signature Capsule Action Pill (mirrors reference "Start run" pill) */}
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={() =>
          stats.unpaidCount > 0
            ? onJumpToCustomers('unpaid')
            : can('add_customer')
            ? onOpenAddCustomer()
            : onJumpToCustomers('all')
        }
        style={[
          styles.primaryCapsule,
          {
            backgroundColor: isDark ? '#0E0F14' : '#FFFFFF',
            borderColor: palette.borderStrong,
          },
        ]}
      >
        <View
          style={[
            styles.capsuleOrb,
            { backgroundColor: isDark ? '#F5F5F7' : '#111315' },
          ]}
        >
          <View
            style={[
              styles.capsuleOrbInner,
              { backgroundColor: isDark ? '#0D0E12' : '#FFFFFF' },
            ]}
          />
        </View>
        <Text style={[styles.capsuleTitle, { color: palette.text }]}>
          {stats.unpaidCount > 0 ? 'Collect pending bills' : 'Add new customer'}
        </Text>
        <View style={styles.capsuleRight}>
          <View
            style={[
              styles.liveDot,
              {
                backgroundColor:
                  stats.unpaidCount > 0 ? colors.dueDot : colors.paidDot,
              },
            ]}
          />
          <Text
            style={[
              styles.capsuleMeta,
              typography.tabular,
              { color: palette.textMuted },
            ]}
          >
            {stats.unpaidCount > 0
              ? `${stats.unpaidCount} DUE`
              : `${stats.totalCount} USERS`}
          </Text>
        </View>
      </TouchableOpacity>

      {/* Compact Collection Queue */}
      <View>
        <SectionLabel
          title="Collection Queue"
          rightText="All users"
          onRightPress={() => onJumpToCustomers('all')}
        />
        <View style={styles.queueGrid}>
          {queueItems.map((item) => {
            const overdueAlert =
              item.key === 'unpaid' &&
              visibleCustomers.some(
                (c) => c.status === 'unpaid' && diffDaysFromToday(c.dueDate) < 0
              );
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => onJumpToCustomers(item.key)}
                activeOpacity={0.75}
                style={[
                  styles.queueTile,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={styles.queueTop}>
                  <View style={[styles.queueDot, { backgroundColor: item.dot }]} />
                  <Feather name="chevron-right" size={13} color={palette.textMuted} />
                </View>
                <Text
                  style={[
                    styles.queueCount,
                    typography.tabular,
                    { color: overdueAlert ? colors.unpaidText : palette.text },
                  ]}
                >
                  {item.count}
                </Text>
                <Text style={[styles.queueLabel, { color: palette.textSecondary }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Collectors Summary */}
      <View>
        <SectionLabel
          title={isAdmin ? 'Collectors' : 'My Performance'}
          rightText={isAdmin ? 'View team' : undefined}
          onRightPress={isAdmin ? onJumpToCollectors : undefined}
        />
        <HairlineCard padded={false}>
          {isAdmin && stats.totalCashPending > 0 ? (
            <View style={[styles.handoverBanner, { borderBottomColor: palette.border }]}>
              <Feather name="inbox" size={13} color={colors.dueText} />
              <Text style={[styles.handoverText, { color: palette.textSecondary }]}>
                Cash waiting for handover:{' '}
                <Text style={[styles.handoverBold, typography.tabular, { color: palette.text }]}>
                  {formatCurrency(stats.totalCashPending, settings.currencySymbol)}
                </Text>
              </Text>
            </View>
          ) : null}

          {collectorRows.length === 0 ? (
            <Text style={[styles.emptyLine, { color: palette.textMuted }]}>
              No collectors yet. Add field staff under Team to track collections.
            </Text>
          ) : (
            collectorRows.map((row, idx) => (
              <TouchableOpacity
                key={row.col.id}
                onPress={() => onOpenCollector(row.col.id)}
                activeOpacity={0.72}
                style={[
                  styles.collectorRow,
                  idx < collectorRows.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: palette.border,
                  },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: palette.surfaceMuted }]}>
                  <Text style={[styles.avatarText, { color: palette.textSecondary }]}>
                    {getInitials(row.col.name)}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.collectorTop}>
                    <Text style={[styles.collectorName, { color: palette.text }]} numberOfLines={1}>
                      {row.col.name}
                    </Text>
                    <Text style={[styles.collectorAmount, typography.tabular, { color: palette.text }]}>
                      {formatCurrency(row.got, settings.currencySymbol)}
                      <Text style={{ fontWeight: '400', color: palette.textMuted }}>
                        {' '}
                        / {formatCurrency(row.est, settings.currencySymbol)}
                      </Text>
                    </Text>
                  </View>
                  <ThinBar
                    progress={row.rate}
                    height={4}
                    color={row.rate >= 70 ? colors.paidDot : colors.dueDot}
                  />
                  <View style={styles.collectorMetaRow}>
                    <Text style={[styles.collectorMeta, { color: palette.textMuted }]}>
                      {row.rate}% · {row.assignedCount} users
                    </Text>
                    {row.col.unsettledCash > 0 ? (
                      <Text style={[styles.cashPill, typography.tabular]}>
                        {formatCurrency(row.col.unsettledCash, settings.currencySymbol)} cash
                      </Text>
                    ) : (
                      <Text style={styles.settledText}>Settled</Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </HairlineCard>
      </View>

      {/* Recent Bills */}
      <View>
        <SectionLabel
          title="Recent Bills"
          rightText="All bills"
          onRightPress={onOpenBillsList}
        />
        <HairlineCard padded={false}>
          {recentBills.length === 0 ? (
            <Text style={[styles.emptyLine, { color: palette.textMuted }]}>
              Bills appear automatically once customers are marked paid.
            </Text>
          ) : (
            recentBills.map((bill, idx) => (
              <View
                key={bill.id}
                style={[
                  styles.payRow,
                  idx < recentBills.length - 1 && {
                    borderBottomWidth: 1,
                    borderBottomColor: palette.border,
                  },
                ]}
              >
                <TouchableOpacity
                  onPress={() => onOpenBill(bill.id)}
                  style={{ flex: 1 }}
                  activeOpacity={0.72}
                >
                  <Text style={[styles.payName, { color: palette.text }]} numberOfLines={1}>
                    {bill.customerName}{' '}
                    <Text style={[styles.payId, typography.tabular]}>
                      {bill.billNumber}
                    </Text>
                  </Text>
                  <Text style={[styles.payMeta, { color: palette.textMuted }]} numberOfLines={1}>
                    {bill.mode === 'online' ? 'Online' : 'Cash'} ·{' '}
                    {formatCurrency(bill.amount, settings.currencySymbol)} ·{' '}
                    {formatTimeAgo(bill.issuedAt)}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onOpenBill(bill.id)}
                  style={styles.waMiniBtn}
                  activeOpacity={0.75}
                >
                  <Feather name="image" size={12} color={colors.accent} />
                  <Text style={styles.waMiniText}>Bill</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
        </HairlineCard>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 112,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 2,
  },
  dateKicker: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.9,
  },
  brandTitle: {
    fontSize: 27,
    fontWeight: '700',
    letterSpacing: -0.8,
    marginTop: 1,
  },
  avatarBtn: {
    padding: 2,
    borderRadius: 22,
    borderWidth: 1,
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  primaryCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 18,
    gap: 12,
  },
  capsuleOrb: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleOrbInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  capsuleTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  capsuleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  capsuleMeta: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  queueGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  queueTile: {
    flexBasis: '30%',
    flexGrow: 1,
    minWidth: 96,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: 13,
    gap: 4,
  },
  queueTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  queueDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  queueCount: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  queueLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  handoverBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    backgroundColor: 'rgba(234,106,44,0.08)',
    borderBottomWidth: 1,
  },
  handoverText: {
    fontSize: 12.5,
  },
  handoverBold: {
    fontWeight: '700',
  },
  collectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  collectorTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  collectorName: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  collectorAmount: {
    fontSize: 13,
    fontWeight: '600',
  },
  collectorMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  collectorMeta: {
    fontSize: 11.5,
  },
  cashPill: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.dueText,
  },
  settledText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.paidText,
  },
  payRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
  },
  payName: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  payId: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.accent,
  },
  payMeta: {
    fontSize: 11.5,
    marginTop: 1,
  },
  waMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  waMiniText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.accent,
  },
  emptyLine: {
    padding: spacing.lg,
    fontSize: 13,
    textAlign: 'center',
  },
});
