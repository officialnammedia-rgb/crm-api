import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCRM } from '../store/CRMContext';
import { useTheme } from '../theme/ThemeContext';
import {
  getPlatformPlanTier,
  PLATFORM_PLAN_TIERS,
  PLATFORM_PRICING,
  TenantStatus,
  TenantWorkspace,
} from '../types/crm';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { buildUpiUri } from '../utils/whatsapp';
import { radius, spacing, typography } from '../theme/tokens';
import {
  addDaysISO,
  diffDaysFromToday,
  formatExactDateTime,
  formatFullDate,
  formatTimeAgo,
  getTodayISO,
} from '../utils/dates';
import { formatCurrency, percent } from '../utils/format';
import { hapticLight, hapticSelection } from '../utils/haptics';
import { BrandMark } from '../components/BrandMark';
import {
  EmptyState,
  HairlineCard,
  PillChip,
  SectionLabel,
  SheetModal,
} from '../components/MinimalPrimitives';
import {
  ArcGaugeTile,
  ChartRange,
  DailyBarPoint,
  GoalTrackCard,
  HeroSplineCard,
  RevenueChartSheet,
  WaveStatTile,
} from '../components/AnalyticsCharts';

type AdminFilter = 'all' | TenantStatus;

const LAUNCH_ISP_GOAL = 50;

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'GOOD MORNING';
  if (hour < 17) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
}

function getTenantDateISO(t: TenantWorkspace): string {
  const raw = t.mandate?.authPaidAt || t.createdAt || '';
  const match = raw.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : getTodayISO();
}

function buildTenantMrrPoint(
  tenants: TenantWorkspace[],
  endIso: string,
  fallbackFee: number
) {
  let activeCount = 0;
  let mrr = 0;
  for (const t of tenants) {
    if (t.status !== 'active') continue;
    const joined = getTenantDateISO(t);
    if (joined <= endIso) {
      activeCount += 1;
      mrr += t.saasMonthlyFee || fallbackFee;
    }
  }
  return {
    amount: mrr,
    paymentCount: activeCount,
    onlineAmount: mrr,
    offlineAmount: 0,
  };
}

export const SuperAdminScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { isDark, palette } = useTheme();
  const {
    superAdmin,
    platformBilling,
    tenants,
    auditLogs,
    logout,
    impersonateTenant,
    createTenantAdmin,
    updateTenantAdmin,
    deleteTenant,
    updateSuperAdminConfig,
    updatePlatformBilling,
    refreshWorkspace,
  } = useCRM();

  const [filter, setFilter] = useState<AdminFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [chartSheetOpen, setChartSheetOpen] = useState(false);
  const [chartRange, setChartRange] = useState<ChartRange>('7d');
  const [refreshing, setRefreshing] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [upiIdDraft, setUpiIdDraft] = useState(platformBilling.upiId);
  const [upiPayeeDraft, setUpiPayeeDraft] = useState(platformBilling.payeeName);
  const [waDraft, setWaDraft] = useState(platformBilling.whatsapp);
  const [settingsBusy, setSettingsBusy] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newBizName, setNewBizName] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerEmail, setNewOwnerEmail] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newDuration, setNewDuration] = useState<1 | 3 | 6 | 12>(3);
  const [addErr, setAddErr] = useState('');
  const [addBusy, setAddBusy] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [platformNameDraft, setPlatformNameDraft] = useState(
    superAdmin.platformName
  );
  const [adminPhoneDraft, setAdminPhoneDraft] = useState(superAdmin.phone);

  const monthlyFee = platformBilling.monthlyPrice || PLATFORM_PRICING.monthlyPrice;
  const selectedTenant = tenants.find((t) => t.id === selectedTenantId) ?? null;

  const ctaBg = isDark ? '#F5F5F7' : '#111315';
  const ctaText = isDark ? '#08080A' : '#FFFFFF';
  const subtleText = isDark
    ? 'rgba(235, 235, 245, 0.56)'
    : 'rgba(17, 19, 21, 0.56)';
  const softFill = isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(17, 19, 21, 0.05)';
  const activeGreen = isDark ? '#30D158' : '#1B7A34';
  const amberColor = isDark ? '#FFB340' : '#A14200';
  const dangerColor = isDark ? '#FF453A' : '#D70015';

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspace();
    } finally {
      setRefreshing(false);
    }
  };

  const openSettingsSheet = () => {
    hapticSelection();
    setPlatformNameDraft(superAdmin.platformName);
    setAdminPhoneDraft(superAdmin.phone);
    setUpiIdDraft(platformBilling.upiId);
    setUpiPayeeDraft(platformBilling.payeeName || superAdmin.platformName);
    setWaDraft(platformBilling.whatsapp || superAdmin.phone);
    setSettingsOpen(true);
  };

  const handleAddIsp = async () => {
    setAddErr('');
    if (!newBizName.trim() || !newOwnerName.trim() || !newOwnerEmail.includes('@')) {
      setAddErr('Enter business name, owner name, and valid email.');
      return;
    }
    if (newOwnerPhone.replace(/[^\d]/g, '').length < 10) {
      setAddErr('Enter a valid 10-digit mobile number.');
      return;
    }
    setAddBusy(true);
    const res = await createTenantAdmin({
      businessName: newBizName.trim(),
      ownerName: newOwnerName.trim(),
      ownerEmail: newOwnerEmail.trim().toLowerCase(),
      ownerPhone: newOwnerPhone.trim(),
      city: newCity.trim() || undefined,
      durationMonths: newDuration,
    });
    setAddBusy(false);
    if (!res.ok) {
      setAddErr(res.error || 'Could not create ISP.');
      return;
    }
    setNewBizName('');
    setNewOwnerName('');
    setNewOwnerEmail('');
    setNewOwnerPhone('');
    setNewCity('');
    setNewDuration(3);
    setAddOpen(false);
  };

  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let pastDue = 0;
    let suspended = 0;
    let totalSubscribers = 0;
    let totalBills = 0;
    let renewingSoon = 0;
    let mrr = 0;
    let potentialMrr = 0;

    for (const t of tenants) {
      const fee = t.saasMonthlyFee || monthlyFee;
      totalSubscribers += t.customers.length;
      totalBills += t.bills.length;
      if (t.status !== 'suspended') {
        potentialMrr += fee;
      }
      if (t.status === 'active') {
        active += 1;
        mrr += fee;
        if (t.renewalDate) {
          const daysLeft = diffDaysFromToday(t.renewalDate);
          if (daysLeft >= 0 && daysLeft <= 7) renewingSoon += 1;
        }
      } else if (t.status === 'trial') {
        trial += 1;
      } else if (t.status === 'past_due') {
        pastDue += 1;
      } else {
        suspended += 1;
      }
    }

    const goalMrr = LAUNCH_ISP_GOAL * monthlyFee;
    return {
      total: tenants.length,
      active,
      trial,
      pastDue,
      suspended,
      renewingSoon,
      totalSubscribers,
      totalBills,
      mrr,
      potentialMrr,
      goalMrr,
      activeRate: percent(active, Math.max(1, tenants.length)),
      goalPct: percent(active, LAUNCH_ISP_GOAL),
    };
  }, [tenants, monthlyFee]);

  const weeklySeries = useMemo<DailyBarPoint[]>(() => {
    const out: DailyBarPoint[] = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const iso = addDaysISO(offset);
      const d = new Date(`${iso}T00:00:00`);
      const label = d
        .toLocaleDateString('en-IN', { weekday: 'short' })
        .slice(0, 3);
      const fullLabel = d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      out.push({
        label,
        fullLabel,
        isToday: offset === 0,
        ...buildTenantMrrPoint(tenants, iso, monthlyFee),
      });
    }
    return out;
  }, [tenants, monthlyFee]);

  const rangedSeries = useMemo<DailyBarPoint[]>(() => {
    if (chartRange === '7d') return weeklySeries;

    if (chartRange === '30d') {
      const out: DailyBarPoint[] = [];
      for (let offset = -29; offset <= 0; offset += 1) {
        const iso = addDaysISO(offset);
        const d = new Date(`${iso}T00:00:00`);
        const label = d.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
        });
        const fullLabel = d.toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        });
        out.push({
          label,
          fullLabel,
          isToday: offset === 0,
          ...buildTenantMrrPoint(tenants, iso, monthlyFee),
        });
      }
      return out;
    }

    if (chartRange === '3m') {
      const out: DailyBarPoint[] = [];
      for (let w = 11; w >= 0; w -= 1) {
        const startIso = addDaysISO(-(w * 7 + 6));
        const endIso = addDaysISO(-(w * 7));
        const startShort = new Date(`${startIso}T00:00:00`).toLocaleDateString(
          'en-IN',
          { day: 'numeric', month: 'short' }
        );
        const endShort = new Date(`${endIso}T00:00:00`).toLocaleDateString(
          'en-IN',
          { day: 'numeric', month: 'short' }
        );
        out.push({
          label: endShort,
          fullLabel: `${startShort} – ${endShort}`,
          isToday: w === 0,
          ...buildTenantMrrPoint(tenants, endIso, monthlyFee),
        });
      }
      return out;
    }

    const out: DailyBarPoint[] = [];
    const now = new Date();
    for (let m = 11; m >= 0; m -= 1) {
      const dt = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const endOfMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
      const endIso = `${endOfMonth.getFullYear()}-${String(
        endOfMonth.getMonth() + 1
      ).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-IN', { month: 'short' });
      const fullLabel = dt.toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      });
      out.push({
        label,
        fullLabel,
        isToday: m === 0,
        ...buildTenantMrrPoint(tenants, endIso, monthlyFee),
      });
    }
    return out;
  }, [chartRange, tenants, monthlyFee, weeklySeries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tenants.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        (t.settings?.businessName || '').toLowerCase().includes(q) ||
        (t.settings?.ownerName || '').toLowerCase().includes(q) ||
        (t.settings?.ownerPhone || '').toLowerCase().includes(q) ||
        (t.settings?.ownerEmail || '').toLowerCase().includes(q) ||
        (t.settings?.city || '').toLowerCase().includes(q)
      );
    });
  }, [tenants, filter, query]);

  const openTenant = (id: string) => {
    const t = tenants.find((x) => x.id === id);
    if (!t) return;
    hapticSelection();
    setSelectedTenantId(id);
    setNotesDraft(t.adminNotes ?? '');
  };

  const handleDeleteTenant = (id: string, name: string) => {
    if (Platform.OS === 'web') {
      const ok =
        typeof window !== 'undefined' &&
        window.confirm(`Remove ${name} and all its workspace data permanently?`);
      if (ok) {
        deleteTenant(id);
        setSelectedTenantId(null);
      }
      return;
    }
    Alert.alert(
      'Delete ISP account?',
      `Remove ${name} and all its workspace data permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteTenant(id);
            setSelectedTenantId(null);
          },
        },
      ]
    );
  };

  const todayLabel = new Date()
    .toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    .toUpperCase();

  const statusQueue: {
    key: AdminFilter;
    label: string;
    count: number;
    dot: string;
    tintColor?: string;
  }[] = [
    { key: 'active', label: 'Active', count: stats.active, dot: palette.paidDot },
    { key: 'trial', label: 'Trial', count: stats.trial, dot: palette.dueDot },
    {
      key: 'past_due',
      label: 'Overdue',
      count: stats.pastDue,
      dot: palette.ember,
      tintColor: stats.pastDue > 0 ? amberColor : undefined,
    },
    {
      key: 'suspended',
      label: 'Suspended',
      count: stats.suspended,
      dot: palette.unpaidDot,
      tintColor: stats.suspended > 0 ? dangerColor : undefined,
    },
  ];

  const getRenewalHint = (t: TenantWorkspace) => {
    if (t.status === 'suspended') return 'Access paused';
    const d = t.renewalDate || t.mandate?.nextDebitDate;
    if (!d) return 'Full access';
    const days = diffDaysFromToday(d);
    if (days < 0) return `Overdue ${Math.abs(days)}d`;
    if (days === 0) return 'Renews today';
    if (days <= 7) return `Due in ${days}d`;
    return `Till ${formatFullDate(d)}`;
  };

  return (
    <View style={[styles.outer, { backgroundColor: Platform.OS === 'web' ? '#000000' : palette.bg }]}>
      <View
        style={[
          styles.shell,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            paddingTop: Math.max(insets.top, Platform.OS === 'web' ? 12 : 0),
          },
        ]}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 24) + 28 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={palette.textSecondary}
              colors={[palette.emerald]}
            />
          }
        >
          {/* Apple-style Personalized Founder Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.dateKicker, { color: subtleText }]}>
                {getGreetingPrefix()}  ·  {todayLabel}
              </Text>
              <Text
                style={[styles.brandTitle, { color: palette.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                Naman
              </Text>
            </View>

            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => {
                  hapticLight();
                  setAddErr('');
                  setAddOpen(true);
                }}
                style={[styles.addPillBtn, { backgroundColor: ctaBg }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Add ISP owner"
              >
                <Feather name="plus" size={14} color={ctaText} />
                <Text style={[styles.addPillTxt, { color: ctaText }]}>Add</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={openSettingsSheet}
                style={[
                  styles.avatarBtn,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.borderStrong,
                  },
                ]}
                activeOpacity={0.75}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel="Platform and Renewal UPI Settings"
              >
                <Text style={[styles.avatarInitials, { color: palette.text }]}>
                  NK
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  hapticSelection();
                  logout();
                }}
                style={[
                  styles.iconCircle,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
                activeOpacity={0.75}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel="Sign out"
              >
                <Feather name="log-out" size={15} color={dangerColor} />
              </TouchableOpacity>
            </View>
          </View>

          {/* 1. Signature Hero Spline Card — Live MRR + Scrubbable + Expandable */}
          <HeroSplineCard
            title={`${superAdmin.platformName} MRR`}
            amount={stats.mrr}
            deltaLabel={`${stats.active}/${stats.total} active`}
            caption={`${stats.totalSubscribers} end users`}
            currencySymbol="₹"
            data={weeklySeries}
            isDark={isDark}
            unitSingular="active ISP"
            unitPlural="active ISPs"
            emptyScrubLabel="No active ISPs on this day"
            onPress={() => setChartSheetOpen(true)}
          />

          <RevenueChartSheet
            visible={chartSheetOpen}
            onClose={() => setChartSheetOpen(false)}
            range={chartRange}
            onChangeRange={setChartRange}
            data={rangedSeries}
            currencySymbol="₹"
            isDark={isDark}
            mode="snapshot"
            sheetTitle="Platform MRR"
            unitSingular="active ISP"
            unitPlural="active ISPs"
            emptyScrubLabel="No active ISPs in this period"
          />

          {/* 2. Signature Dual Ambient-Glow Bento Tiles */}
          <View style={styles.bentoRow}>
            <WaveStatTile
              label="Potential MRR"
              amount={stats.potentialMrr}
              currencySymbol="₹"
              sublabel={`${stats.totalBills} bills powered`}
              data={weeklySeries}
              isDark={isDark}
              onPress={() => setFilter('all')}
            />
            <ArcGaugeTile
              label="Launch Goal"
              percentage={stats.goalPct}
              sublabel={`${stats.active} / ${LAUNCH_ISP_GOAL} ISPs`}
              isDark={isDark}
              onPress={() => setFilter('active')}
            />
          </View>

          {/* 3. Signature Capsule Goal Track */}
          <GoalTrackCard
            label={`${LAUNCH_ISP_GOAL}-ISP target`}
            current={stats.mrr}
            target={stats.goalMrr}
            currencySymbol="₹"
            isDark={isDark}
          />

          {/* 4. Compact Interactive Status Queue (tap any tile to filter list) */}
          <View>
            <SectionLabel
              title="Portfolio Health"
              rightText={filter === 'all' ? `${stats.total} total` : 'Show all'}
              onRightPress={() => {
                hapticSelection();
                setFilter('all');
              }}
            />
            <View style={styles.queueGrid}>
              {statusQueue.map((item) => {
                const isSelected = filter === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    onPress={() => {
                      hapticSelection();
                      setFilter((prev) => (prev === item.key ? 'all' : item.key));
                    }}
                    activeOpacity={0.75}
                    style={[
                      styles.queueTile,
                      {
                        backgroundColor: isSelected
                          ? isDark
                            ? 'rgba(255,255,255,0.09)'
                            : 'rgba(17,19,21,0.07)'
                          : palette.surface,
                        borderColor: isSelected
                          ? palette.borderStrong
                          : palette.border,
                      },
                    ]}
                  >
                    <View style={styles.queueTop}>
                      <View
                        style={[styles.queueDot, { backgroundColor: item.dot }]}
                      />
                      <Feather
                        name={isSelected ? 'check' : 'chevron-right'}
                        size={12}
                        color={isSelected ? palette.text : subtleText}
                      />
                    </View>
                    <Text
                      style={[
                        styles.queueCount,
                        typography.tabular,
                        { color: item.tintColor || palette.text },
                      ]}
                    >
                      {item.count}
                    </Text>
                    <Text
                      style={[styles.queueLabel, { color: palette.textSecondary }]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Subtle Renewal Alert (only when overdue or due in <= 7 days) */}
          {stats.pastDue > 0 || stats.renewingSoon > 0 ? (
            <TouchableOpacity
              onPress={() => {
                hapticSelection();
                setFilter(stats.pastDue > 0 ? 'past_due' : 'active');
              }}
              activeOpacity={0.78}
              style={[
                styles.attentionStrip,
                {
                  backgroundColor: isDark
                    ? 'rgba(255, 159, 10, 0.11)'
                    : 'rgba(255, 149, 0, 0.10)',
                  borderColor: isDark
                    ? 'rgba(255, 159, 10, 0.28)'
                    : 'rgba(181, 71, 8, 0.22)',
                },
              ]}
            >
              <Feather name="clock" size={14} color={amberColor} />
              <Text
                style={[styles.attentionText, { color: palette.text }]}
                numberOfLines={1}
              >
                {stats.pastDue > 0
                  ? `${stats.pastDue} overdue ISP${stats.pastDue === 1 ? '' : 's'}`
                  : ''}
                {stats.pastDue > 0 && stats.renewingSoon > 0 ? ' · ' : ''}
                {stats.renewingSoon > 0
                  ? `${stats.renewingSoon} renewing within 7 days`
                  : ''}
              </Text>
              <Feather name="chevron-right" size={14} color={amberColor} />
            </TouchableOpacity>
          ) : null}

          {/* Quick Platform Setup Link */}
          <TouchableOpacity
            onPress={openSettingsSheet}
            activeOpacity={0.76}
            style={[
              styles.upiQuickCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
              },
            ]}
          >
            <View
              style={[
                styles.upiQuickIcon,
                { backgroundColor: softFill },
              ]}
            >
              <Feather
                name="maximize"
                size={15}
                color={platformBilling.upiId ? activeGreen : amberColor}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.upiQuickTitle, { color: palette.text }]}>
                Renewal UPI & QR
              </Text>
              <Text
                style={[styles.upiQuickSub, { color: subtleText }]}
                numberOfLines={1}
              >
                {platformBilling.upiId
                  ? `${platformBilling.upiId} · ₹${monthlyFee}/mo intro`
                  : 'Tap to add your UPI ID for renewals'}
              </Text>
            </View>
            <Feather name="chevron-right" size={15} color={subtleText} />
          </TouchableOpacity>

          {/* Search & ISP Owners Directory */}
          <View style={{ gap: 10 }}>
            <SectionLabel
              title={`ISP Owners (${filtered.length})`}
              rightText="+ Add ISP"
              onRightPress={() => {
                hapticLight();
                setAddErr('');
                setAddOpen(true);
              }}
            />

            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <Feather name="search" size={15} color={subtleText} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search ISP, owner, email or city…"
                placeholderTextColor={subtleText}
                style={[styles.searchInput, { color: palette.text }]}
              />
              {query ? (
                <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                  <Feather name="x-circle" size={15} color={subtleText} />
                </TouchableOpacity>
              ) : null}
            </View>

            {filtered.length === 0 ? (
              <HairlineCard>
                <EmptyState
                  icon="layers"
                  title="No matching ISP owners"
                  subtitle="Registered ISP providers appear here."
                />
              </HairlineCard>
            ) : (
              <HairlineCard padded={false}>
                {filtered.map((t, idx) => {
                  const statusColor =
                    t.status === 'active'
                      ? activeGreen
                      : t.status === 'trial' || t.status === 'past_due'
                      ? amberColor
                      : dangerColor;
                  const statusBg =
                    t.status === 'active'
                      ? palette.paidBg
                      : t.status === 'trial' || t.status === 'past_due'
                      ? palette.dueBg
                      : palette.unpaidBg;

                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => openTenant(t.id)}
                      activeOpacity={0.72}
                      style={[
                        styles.tenantRow,
                        idx < filtered.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: palette.border,
                        },
                      ]}
                    >
                      <BrandMark
                        businessName={t.settings.businessName}
                        logoUri={t.settings.logoUri}
                        brandColor={t.settings.brandColor}
                        size={40}
                        rounded={12}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.tenantTop}>
                          <Text
                            style={[styles.tenantName, { color: palette.text }]}
                            numberOfLines={1}
                          >
                            {t.settings.businessName}
                          </Text>
                          <View
                            style={[
                              styles.statusBadge,
                              { backgroundColor: statusBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusBadgeText,
                                { color: statusColor },
                              ]}
                            >
                              {t.status.replace('_', ' ').toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={[
                            styles.tenantOwner,
                            { color: palette.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {t.settings.ownerName}
                          {t.settings.city ? ` · ${t.settings.city}` : ''}
                        </Text>
                        <Text
                          style={[
                            styles.tenantMeta,
                            typography.tabular,
                            { color: subtleText },
                          ]}
                          numberOfLines={1}
                        >
                          {getRenewalHint(t)} · {t.customers.length} users
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={16} color={subtleText} />
                    </TouchableOpacity>
                  );
                })}
              </HairlineCard>
            )}
          </View>

          {/* Compact Platform Audit Feed */}
          <View>
            <SectionLabel title="Recent Activity" />
            <HairlineCard padded={false}>
              {auditLogs.length === 0 ? (
                <Text style={[styles.emptyLine, { color: subtleText }]}>
                  No platform events recorded yet.
                </Text>
              ) : (
                auditLogs.slice(0, 6).map((log, idx) => (
                  <View
                    key={log.id}
                    style={[
                      styles.auditRow,
                      idx < Math.min(6, auditLogs.length) - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.auditText, { color: palette.text }]}
                      numberOfLines={1}
                    >
                      {log.event}
                    </Text>
                    <Text style={[styles.auditSub, { color: subtleText }]}>
                      {log.actor} · {formatTimeAgo(log.timestamp)} ·{' '}
                      {formatExactDateTime(log.timestamp)}
                    </Text>
                  </View>
                ))
              )}
            </HairlineCard>
          </View>
        </ScrollView>

        {/* ISP Owner Manager Sheet */}
        {selectedTenant ? (
          <SheetModal
            visible={Boolean(selectedTenant)}
            onClose={() => setSelectedTenantId(null)}
            title={selectedTenant.settings.businessName}
            subtitle={`Owner: ${selectedTenant.settings.ownerName} · ${selectedTenant.settings.ownerPhone}`}
            footer={
              <TouchableOpacity
                onPress={() => {
                  const id = selectedTenant.id;
                  setSelectedTenantId(null);
                  impersonateTenant(id);
                }}
                activeOpacity={0.82}
                style={[styles.primarySheetBtn, { backgroundColor: ctaBg }]}
              >
                <Feather name="external-link" size={15} color={ctaText} />
                <Text style={[styles.primarySheetText, { color: ctaText }]}>
                  Open ISP Workspace
                </Text>
              </TouchableOpacity>
            }
          >
            <HairlineCard>
              <Text style={[styles.cardCap, { color: subtleText }]}>
                Account Status
              </Text>
              <View style={styles.chipsRow}>
                {(
                  ['active', 'trial', 'past_due', 'suspended'] as TenantStatus[]
                ).map((st) => (
                  <PillChip
                    key={st}
                    label={st.replace('_', ' ')}
                    active={selectedTenant.status === st}
                    compact
                    onPress={() =>
                      updateTenantAdmin(selectedTenant.id, { status: st })
                    }
                  />
                ))}
              </View>
              <Text style={[styles.helperText, { color: subtleText }]}>
                Suspended ISPs cannot request OTP or sign in until reactivated.
              </Text>
            </HairlineCard>

            <HairlineCard padded={false}>
              <DetailRow
                label="Plan"
                value={`Standard Intro (₹${monthlyFee} / mo flat)`}
                textColor={palette.text}
                mutedColor={subtleText}
                borderColor={palette.border}
              />
              <DetailRow
                label="Billing"
                value={
                  (selectedTenant.mandate?.authAmount ?? 0) === 0
                    ? 'Manual UPI · Full access'
                    : `${(selectedTenant.mandate?.status || 'active').replace('_', ' ').toUpperCase()} (${selectedTenant.mandate?.mandateId || '—'})`
                }
                textColor={palette.text}
                mutedColor={subtleText}
                borderColor={palette.border}
              />
              <DetailRow
                label="Renewal Date"
                value={formatFullDate(
                  selectedTenant.renewalDate ||
                    selectedTenant.mandate?.nextDebitDate
                )}
                textColor={palette.text}
                mutedColor={subtleText}
                borderColor={palette.border}
              />
              <DetailRow
                label="GST"
                value={
                  selectedTenant.settings.gstEnabled
                    ? `Enabled (${selectedTenant.settings.taxRate}%)`
                    : 'Off'
                }
                textColor={palette.text}
                mutedColor={subtleText}
                borderColor={palette.border}
              />
              <DetailRow
                label="Usage"
                value={`${selectedTenant.customers.length} subscribers · ${selectedTenant.bills.length} bills`}
                textColor={palette.text}
                mutedColor={subtleText}
                borderColor={palette.border}
                last
              />
            </HairlineCard>

            <HairlineCard>
              <Text style={[styles.cardCap, { color: subtleText }]}>
                Mark Payment Received (UPI / QR)
              </Text>
              <View style={styles.chipsRow}>
                {PLATFORM_PLAN_TIERS.map((t) => (
                  <PillChip
                    key={t.months}
                    label={`${t.months}M · ${formatCurrency(
                      platformBilling.planPrices?.[t.months] ?? t.price,
                      '₹'
                    )}${t.discountPct > 0 ? ` (-${t.discountPct}%)` : ''}`}
                    compact
                    onPress={() =>
                      updateTenantAdmin(selectedTenant.id, {
                        addMonths: t.months,
                      })
                    }
                  />
                ))}
              </View>
              <Text style={[styles.helperText, { color: subtleText }]}>
                Extends renewal date automatically and unlocks full access.
              </Text>
            </HairlineCard>

            <HairlineCard>
              <Text style={[styles.cardCap, { color: subtleText }]}>
                Grace Period / Manual Adjust
              </Text>
              <View style={styles.chipsRow}>
                {[7, 14].map((days) => (
                  <PillChip
                    key={days}
                    label={`+${days} days`}
                    compact
                    onPress={() =>
                      updateTenantAdmin(selectedTenant.id, {
                        renewalDate: addDaysISO(
                          days,
                          selectedTenant.renewalDate
                        ),
                      })
                    }
                  />
                ))}
              </View>
            </HairlineCard>

            <HairlineCard>
              <Text style={[styles.cardCap, { color: subtleText }]}>
                Admin Notes
              </Text>
              <View style={styles.inlineEdit}>
                <TextInput
                  value={notesDraft}
                  onChangeText={setNotesDraft}
                  placeholder="Internal note…"
                  placeholderTextColor={subtleText}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: palette.surfaceSubtle,
                      borderColor: palette.border,
                      color: palette.text,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={() =>
                    updateTenantAdmin(selectedTenant.id, {
                      adminNotes: notesDraft.trim(),
                    })
                  }
                  style={[styles.smallSaveBtn, { backgroundColor: ctaBg }]}
                >
                  <Text style={[styles.smallSaveTxt, { color: ctaText }]}>
                    Save
                  </Text>
                </TouchableOpacity>
              </View>
            </HairlineCard>

            <TouchableOpacity
              onPress={() =>
                handleDeleteTenant(
                  selectedTenant.id,
                  selectedTenant.settings.businessName
                )
              }
              style={styles.deleteBtn}
            >
              <Feather name="trash-2" size={14} color={dangerColor} />
              <Text style={[styles.deleteBtnText, { color: dangerColor }]}>
                Delete ISP account
              </Text>
            </TouchableOpacity>
          </SheetModal>
        ) : null}

        {/* Add ISP Owner Sheet */}
        <SheetModal
          visible={addOpen}
          onClose={() => setAddOpen(false)}
          title="Add ISP Owner"
          subtitle="Activates immediately — owner signs in with Email OTP"
          footer={
            <TouchableOpacity
              onPress={handleAddIsp}
              disabled={addBusy}
              style={[
                styles.primarySheetBtn,
                { backgroundColor: ctaBg },
                addBusy && { opacity: 0.6 },
              ]}
              activeOpacity={0.82}
            >
              <Text style={[styles.primarySheetText, { color: ctaText }]}>
                {addBusy
                  ? 'Creating…'
                  : `Activate ISP (${newDuration}M · ${formatCurrency(
                      platformBilling.planPrices?.[newDuration] ??
                        getPlatformPlanTier(newDuration).price,
                      '₹'
                    )})`}
              </Text>
            </TouchableOpacity>
          }
        >
          {addErr ? (
            <View
              style={{
                padding: 10,
                borderRadius: radius.sm,
                backgroundColor: palette.unpaidBg,
              }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  color: dangerColor,
                  fontWeight: '600',
                }}
              >
                {addErr}
              </Text>
            </View>
          ) : null}
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              ISP / Business Name *
            </Text>
            <TextInput
              value={newBizName}
              onChangeText={setNewBizName}
              placeholder="e.g. FastNet Broadband"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Owner Name *
            </Text>
            <TextInput
              value={newOwnerName}
              onChangeText={setNewOwnerName}
              placeholder="Owner full name"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Owner Email (OTP Login) *
            </Text>
            <TextInput
              value={newOwnerEmail}
              onChangeText={setNewOwnerEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="owner@isp.com"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Owner Mobile *
            </Text>
            <TextInput
              value={newOwnerPhone}
              onChangeText={setNewOwnerPhone}
              keyboardType="phone-pad"
              placeholder="10-digit mobile number"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                typography.tabular,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              City (Optional)
            </Text>
            <TextInput
              value={newCity}
              onChangeText={setNewCity}
              placeholder="City"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Prepaid Plan Duration
            </Text>
            <View style={styles.chipsRow}>
              {PLATFORM_PLAN_TIERS.map((t) => (
                <PillChip
                  key={t.months}
                  label={`${t.months}M · ${formatCurrency(
                    platformBilling.planPrices?.[t.months] ?? t.price,
                    '₹'
                  )}${t.discountPct > 0 ? ` (-${t.discountPct}%)` : ''}`}
                  compact
                  active={newDuration === t.months}
                  onPress={() => setNewDuration(t.months)}
                />
              ))}
            </View>
          </View>
        </SheetModal>

        {/* Platform & Renewal UPI Settings Sheet */}
        <SheetModal
          visible={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          title="Platform & Renewal UPI"
          subtitle="Shown to ISP owners when renewing their subscription"
          maxHeightPct="85%"
          footer={
            <TouchableOpacity
              disabled={settingsBusy}
              onPress={async () => {
                setSettingsBusy(true);
                const name = platformNameDraft.trim() || 'Next 19';
                const res = await updatePlatformBilling({
                  platformName: name,
                  upiId: upiIdDraft.trim(),
                  upiPayeeName: upiPayeeDraft.trim() || name,
                  whatsapp: waDraft.trim(),
                });
                setSettingsBusy(false);
                if (res.ok) {
                  updateSuperAdminConfig({
                    platformName: name,
                    phone: adminPhoneDraft.trim() || superAdmin.phone,
                  });
                  setSettingsOpen(false);
                }
              }}
              style={[
                styles.primarySheetBtn,
                { backgroundColor: ctaBg },
                settingsBusy && { opacity: 0.6 },
              ]}
              activeOpacity={0.82}
            >
              <Text style={[styles.primarySheetText, { color: ctaText }]}>
                {settingsBusy ? 'Saving…' : 'Save Settings'}
              </Text>
            </TouchableOpacity>
          }
        >
          {upiIdDraft.trim() ? (
            <HairlineCard>
              <View style={{ alignItems: 'center', gap: 6, paddingVertical: 4 }}>
                <QrCodeSvg
                  value={buildUpiUri({
                    upiId: upiIdDraft.trim(),
                    payeeName:
                      upiPayeeDraft.trim() ||
                      platformNameDraft.trim() ||
                      'Next 19',
                    amount: platformBilling.planPrices?.[3] ?? 2699,
                    note: platformNameDraft.trim() || 'Next 19',
                  })}
                  size={132}
                  bgColor={isDark ? '#F7F7F9' : '#FFFFFF'}
                />
                <Text style={{ fontSize: 12, color: subtleText }}>
                  Live preview · 3M Popular ({formatCurrency(platformBilling.planPrices?.[3] ?? 2699, '₹')})
                </Text>
              </View>
            </HairlineCard>
          ) : null}

          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Renewal UPI ID (generates QR automatically)
            </Text>
            <TextInput
              value={upiIdDraft}
              onChangeText={setUpiIdDraft}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="e.g. yourname@okaxis"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              UPI Payee Display Name
            </Text>
            <TextInput
              value={upiPayeeDraft}
              onChangeText={setUpiPayeeDraft}
              placeholder="Next 19"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              WhatsApp Number (for payment screenshots)
            </Text>
            <TextInput
              value={waDraft}
              onChangeText={setWaDraft}
              keyboardType="phone-pad"
              placeholder="10-digit number"
              placeholderTextColor={subtleText}
              style={[
                styles.input,
                typography.tabular,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Platform Name
            </Text>
            <TextInput
              value={platformNameDraft}
              onChangeText={setPlatformNameDraft}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
              Super Admin Phone (Fallback)
            </Text>
            <TextInput
              value={adminPhoneDraft}
              onChangeText={setAdminPhoneDraft}
              keyboardType="phone-pad"
              style={[
                styles.input,
                typography.tabular,
                {
                  backgroundColor: palette.surfaceSubtle,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </View>
        </SheetModal>
      </View>
    </View>
  );
};

const DetailRow: React.FC<{
  label: string;
  value: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  last?: boolean;
}> = ({ label, value, textColor, mutedColor, borderColor, last }) => (
  <View
    style={[
      styles.dRow,
      !last && {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: borderColor,
      },
    ]}
  >
    <Text style={[styles.dKey, { color: mutedColor }]}>{label}</Text>
    <Text style={[styles.dVal, { color: textColor }]} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
  },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    ...(Platform.OS === 'web'
      ? {
          borderLeftWidth: 1,
          borderRightWidth: 1,
        }
      : {}),
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 2,
  },
  dateKicker: {
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.9,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.8,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
  },
  addPillTxt: {
    fontSize: 13,
    fontWeight: '600',
  },
  avatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  queueGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  queueTile: {
    flexBasis: '22%',
    flexGrow: 1,
    minWidth: 74,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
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
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  queueLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  attentionStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attentionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  upiQuickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  upiQuickIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upiQuickTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  upiQuickSub: {
    fontSize: 12,
    marginTop: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 13,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  tenantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  tenantTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  tenantName: {
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.35,
  },
  tenantOwner: {
    fontSize: 12.5,
  },
  tenantMeta: {
    fontSize: 11.5,
  },
  auditRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    gap: 2,
  },
  auditText: {
    fontSize: 13,
    fontWeight: '600',
  },
  auditSub: {
    fontSize: 11.5,
  },
  emptyLine: {
    padding: spacing.lg,
    fontSize: 13,
    textAlign: 'center',
  },
  cardCap: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 9,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  helperText: {
    fontSize: 12,
    marginTop: 8,
  },
  inlineEdit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  field: {
    gap: 6,
  },
  miniLbl: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  input: {
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  smallSaveBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallSaveTxt: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  dRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
  },
  dKey: {
    fontSize: 13,
    minWidth: 96,
  },
  dVal: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  primarySheetBtn: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  primarySheetText: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 10,
  },
  deleteBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
