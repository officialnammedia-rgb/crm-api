import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Customer, CustomerFilter, PaymentModeFilter } from '../types/crm';
import { addDaysISO, diffDaysFromToday, getTodayISO } from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { CustomerRow } from '../components/CustomerRow';
import { EmptyState, PillChip } from '../components/MinimalPrimitives';

interface CustomersScreenProps {
  activeFilter: CustomerFilter;
  onChangeFilter: (filter: CustomerFilter) => void;
  onOpenCustomer: (customerId: string) => void;
  onOpenAddCustomer: () => void;
}

export const CustomersScreen: React.FC<CustomersScreenProps> = ({
  activeFilter,
  onChangeFilter,
  onOpenCustomer,
  onOpenAddCustomer,
}) => {
  const {
    settings,
    visibleCustomers,
    areas,
    collectors,
    isAdmin,
    can,
    getArea,
    getPlan,
    getCollector,
    toggleCustomerQuick,
    refreshWorkspace,
  } = useCRM();

  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspace();
    } finally {
      setRefreshing(false);
    }
  };
  const [modeFilter, setModeFilter] = useState<PaymentModeFilter>('all');
  const [areaFilter, setAreaFilter] = useState<string>('all');
  const [collectorFilter, setCollectorFilter] = useState<string>('all');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);

  const today = getTodayISO();
  const tomorrow = addDaysISO(1);

  const counts = useMemo(() => {
    const c = {
      all: visibleCustomers.length,
      paid: 0,
      due_today: 0,
      due_tomorrow: 0,
      unpaid: 0,
      followup: 0,
      advance: 0,
    };
    for (const item of visibleCustomers) {
      if (item.status === 'paid') c.paid += 1;
      else {
        c.unpaid += 1;
        if (item.dueDate === today) c.due_today += 1;
        if (item.dueDate === tomorrow) c.due_tomorrow += 1;
      }
      if (item.followUpDate === today) c.followup += 1;
      if (item.advanceBalance > 0) c.advance += 1;
    }
    return c;
  }, [visibleCustomers, today, tomorrow]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleCustomers
      .filter((c) => {
        if (activeFilter === 'paid' && c.status !== 'paid') return false;
        if (
          activeFilter === 'due_today' &&
          (c.status !== 'unpaid' || c.dueDate !== today)
        )
          return false;
        if (
          activeFilter === 'due_tomorrow' &&
          (c.status !== 'unpaid' || c.dueDate !== tomorrow)
        )
          return false;
        if (activeFilter === 'unpaid' && c.status !== 'unpaid') return false;
        if (activeFilter === 'followup' && c.followUpDate !== today) return false;
        if (activeFilter === 'advance' && c.advanceBalance <= 0) return false;

        if (modeFilter !== 'all') {
          if (c.status !== 'paid' || c.paymentMode !== modeFilter) return false;
        }
        if (areaFilter !== 'all' && c.areaId !== areaFilter) return false;
        if (collectorFilter !== 'all' && c.collectorId !== collectorFilter)
          return false;

        if (!q) return true;
        const areaName = getArea(c.areaId)?.name.toLowerCase() ?? '';
        const planName = getPlan(c.planId)?.name.toLowerCase() ?? '';
        const colName = getCollector(c.collectorId)?.name.toLowerCase() ?? '';
        return (
          c.name.toLowerCase().includes(q) ||
          c.userId.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q) ||
          areaName.includes(q) ||
          planName.includes(q) ||
          colName.includes(q)
        );
      })
      .sort((a, b) => {
        if (activeFilter === 'all' && a.status !== b.status) {
          return a.status === 'unpaid' ? -1 : 1;
        }
        return diffDaysFromToday(a.dueDate) - diffDaysFromToday(b.dueDate);
      });
  }, [
    visibleCustomers,
    activeFilter,
    modeFilter,
    areaFilter,
    collectorFilter,
    query,
    today,
    tomorrow,
    getArea,
    getPlan,
    getCollector,
  ]);

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, c) => sum + c.monthlyAmount, 0),
    [filtered]
  );

  const extraFilterCount =
    (modeFilter !== 'all' ? 1 : 0) +
    (areaFilter !== 'all' ? 1 : 0) +
    (collectorFilter !== 'all' ? 1 : 0);

  const filters: { key: CustomerFilter; label: string; dot?: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'unpaid', label: 'Unpaid', dot: colors.unpaidDot },
    { key: 'due_today', label: 'Due today', dot: colors.dueDot },
    { key: 'due_tomorrow', label: 'Tomorrow', dot: '#C4A05A' },
    { key: 'followup', label: 'Follow-up', dot: colors.dueText },
    { key: 'advance', label: 'Advance', dot: colors.advanceDot },
    { key: 'paid', label: 'Paid', dot: colors.paidDot },
  ];

  const renderItem = ({ item, index }: { item: Customer; index: number }) => (
    <CustomerRow
      customer={item}
      onOpenDetail={() => onOpenCustomer(item.id)}
      onQuickCheck={() => toggleCustomerQuick(item.id)}
      isLast={index === filtered.length - 1}
    />
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Customers</Text>
          <Text style={[styles.subtitle, typography.tabular]}>
            {filtered.length} users ·{' '}
            {formatCurrency(filteredTotal, settings.currencySymbol)}
          </Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            onPress={() => setShowFiltersPanel((v) => !v)}
            style={[
              styles.iconBtn,
              (showFiltersPanel || extraFilterCount > 0) && styles.iconBtnActive,
            ]}
            activeOpacity={0.75}
            accessibilityLabel="More filters"
          >
            <Feather
              name="sliders"
              size={15}
              color={
                showFiltersPanel || extraFilterCount > 0
                  ? colors.textInverse
                  : colors.textSecondary
              }
            />
            {extraFilterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{extraFilterCount}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
          {can('add_customer') ? (
            <TouchableOpacity
              onPress={onOpenAddCustomer}
              style={styles.addBtn}
              activeOpacity={0.8}
              accessibilityLabel="Add customer"
            >
              <Feather name="plus" size={16} color={colors.textInverse} />
              <Text style={styles.addBtnText}>Add</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Feather name="search" size={15} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, User ID, phone or area…"
            placeholderTextColor={colors.textMuted}
            style={styles.searchInput}
            clearButtonMode="while-editing"
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
              <Feather name="x-circle" size={15} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Status filter pills */}
      <View style={styles.chipsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {filters.map((f) => (
            <PillChip
              key={f.key}
              label={f.label}
              count={counts[f.key]}
              dotColor={f.dot}
              active={activeFilter === f.key}
              onPress={() => onChangeFilter(f.key)}
            />
          ))}
        </ScrollView>
      </View>

      {/* Optional extra filters tray */}
      {showFiltersPanel ? (
        <View style={styles.filterTray}>
          <View style={styles.trayGroup}>
            <Text style={styles.trayLabel}>Payment mode</Text>
            <View style={styles.trayRow}>
              {(['all', 'offline', 'online'] as PaymentModeFilter[]).map((m) => (
                <PillChip
                  key={m}
                  label={
                    m === 'all' ? 'All' : m === 'offline' ? 'Offline' : 'Online'
                  }
                  active={modeFilter === m}
                  compact
                  onPress={() => setModeFilter(m)}
                />
              ))}
            </View>
          </View>

          <View style={styles.trayGroup}>
            <Text style={styles.trayLabel}>Area</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.trayRow}
            >
              <PillChip
                label="All"
                active={areaFilter === 'all'}
                compact
                onPress={() => setAreaFilter('all')}
              />
              {areas.map((a) => (
                <PillChip
                  key={a.id}
                  label={a.name}
                  active={areaFilter === a.id}
                  compact
                  onPress={() => setAreaFilter(a.id)}
                />
              ))}
            </ScrollView>
          </View>

          {isAdmin ? (
            <View style={styles.trayGroup}>
              <Text style={styles.trayLabel}>Collector</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.trayRow}
              >
                <PillChip
                  label="All"
                  active={collectorFilter === 'all'}
                  compact
                  onPress={() => setCollectorFilter('all')}
                />
                {collectors.map((col) => (
                  <PillChip
                    key={col.id}
                    label={col.name.split(' ')[0]}
                    active={collectorFilter === col.id}
                    compact
                    onPress={() => setCollectorFilter(col.id)}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {extraFilterCount > 0 ? (
            <TouchableOpacity
              onPress={() => {
                setModeFilter('all');
                setAreaFilter('all');
                setCollectorFilter('all');
              }}
              style={styles.resetFiltersBtn}
            >
              <Text style={styles.resetFiltersText}>Reset filters</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* Calm, breathable customer list (names + green tick only) */}
      <View style={styles.listCardWrap}>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          style={styles.listScroll}
          contentContainerStyle={[
            styles.listContent,
            filtered.length === 0 && { flexGrow: 1 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.textSecondary}
              colors={[colors.accent]}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="users"
              title="No matching customers"
              subtitle="Adjust your search or clear active filters."
              actionLabel={
                activeFilter !== 'all' || query || extraFilterCount > 0
                  ? 'Clear filters'
                  : can('add_customer')
                  ? 'Add customer'
                  : undefined
              }
              onAction={() => {
                if (activeFilter !== 'all' || query || extraFilterCount > 0) {
                  onChangeFilter('all');
                  setQuery('');
                  setModeFilter('all');
                  setAreaFilter('all');
                  setCollectorFilter('all');
                } else if (can('add_customer')) {
                  onOpenAddCustomer();
                }
              }}
            />
          }
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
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
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  filterBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#000000',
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
    fontSize: 14,
    fontWeight: '600',
    color: colors.textInverse,
  },
  searchWrap: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
  },
  chipsWrap: {
    paddingBottom: spacing.lg,
  },
  chipsRow: {
    paddingHorizontal: spacing.xl,
    gap: 8,
  },
  filterTray: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    gap: 12,
  },
  trayGroup: {
    gap: 5,
  },
  trayLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  trayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resetFiltersBtn: {
    alignSelf: 'flex-start',
    paddingTop: 2,
  },
  resetFiltersText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.unpaidText,
  },
  listCardWrap: {
    flex: 1,
  },
  listScroll: {
    flex: 1,
  },
  listContent: {
    marginHorizontal: spacing.xl,
    marginTop: 2,
    marginBottom: 112,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
});
