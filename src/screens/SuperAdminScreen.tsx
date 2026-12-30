import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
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
import { getPlatformPlanTier, PLATFORM_PLAN_TIERS, TenantStatus } from '../types/crm';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { buildUpiUri } from '../utils/whatsapp';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { addDaysISO, formatFullDate } from '../utils/dates';
import { formatCurrency } from '../utils/format';
import { BrandMark } from '../components/BrandMark';
import {
  EmptyState,
  HairlineCard,
  PillChip,
  SectionLabel,
  SheetModal,
} from '../components/MinimalPrimitives';

type AdminFilter = 'all' | TenantStatus;

export const SuperAdminScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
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
  } = useCRM();

  const [filter, setFilter] = useState<AdminFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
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

  const [notesDraft, setNotesDraft] = useState('');
  const [platformNameDraft, setPlatformNameDraft] = useState(superAdmin.platformName);
  const [adminPhoneDraft, setAdminPhoneDraft] = useState(superAdmin.phone);

  const selectedTenant = tenants.find((t) => t.id === selectedTenantId) ?? null;

  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let pastDue = 0;
    let suspended = 0;
    for (const t of tenants) {
      if (t.status === 'active') active += 1;
      else if (t.status === 'trial') trial += 1;
      else if (t.status === 'past_due') pastDue += 1;
      else suspended += 1;
    }
    return {
      total: tenants.length,
      active,
      trial,
      pastDue,
      suspended,
      mrr: active * 999,
    };
  }, [tenants]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tenants.filter((t) => {
      if (filter !== 'all' && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.settings.businessName.toLowerCase().includes(q) ||
        t.settings.ownerName.toLowerCase().includes(q) ||
        t.settings.ownerPhone.toLowerCase().includes(q) ||
        t.settings.city.toLowerCase().includes(q)
      );
    });
  }, [tenants, filter, query]);

  const openTenant = (id: string) => {
    const t = tenants.find((x) => x.id === id);
    if (!t) return;
    setSelectedTenantId(id);
    setNotesDraft(t.adminNotes ?? '');
  };

  const handleDeleteTenant = (id: string, name: string) => {
    if (Platform.OS === 'web') {
      deleteTenant(id);
      setSelectedTenantId(null);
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

  return (
    <View style={styles.outer}>
      <View
        style={[
          styles.shell,
          {
            paddingTop: Math.max(insets.top, Platform.OS === 'web' ? 12 : 0),
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>SUPER ADMIN</Text>
              <Text style={styles.title}>{superAdmin.platformName}</Text>
              <Text style={styles.subtitle}>
                ISP Owners · Full Standard Plan access
              </Text>
            </View>
            <View style={styles.headerBtns}>
              <TouchableOpacity
                onPress={() => {
                  setAddErr('');
                  setAddOpen(true);
                }}
                style={styles.addIspBtn}
                activeOpacity={0.8}
              >
                <Feather name="plus" size={14} color={colors.textInverse} />
                <Text style={styles.addIspTxt}>Add</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setPlatformNameDraft(superAdmin.platformName);
                  setAdminPhoneDraft(superAdmin.phone);
                  setUpiIdDraft(platformBilling.upiId);
                  setUpiPayeeDraft(platformBilling.payeeName || superAdmin.platformName);
                  setWaDraft(platformBilling.whatsapp || superAdmin.phone);
                  setSettingsOpen(true);
                }}
                style={styles.iconBtn}
                activeOpacity={0.75}
              >
                <Feather name="settings" size={16} color={colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={logout}
                style={styles.iconBtn}
                activeOpacity={0.75}
              >
                <Feather name="log-out" size={16} color={colors.unpaidText} />
              </TouchableOpacity>
            </View>
          </View>

          {/* SaaS KPI Card */}
          <HairlineCard>
            <View style={styles.kpiTop}>
              <View>
                <Text style={styles.kpiLabel}>Active Monthly Revenue</Text>
                <Text style={[styles.kpiHero, typography.tabular]}>
                  {formatCurrency(stats.mrr, '₹')}
                </Text>
              </View>
              <View style={styles.totalPill}>
                <Text style={[styles.totalPillText, typography.tabular]}>
                  {stats.total} ISP{stats.total === 1 ? '' : 's'}
                </Text>
              </View>
            </View>
            <View style={styles.kpiGrid}>
              <KpiStat label="Active" value={stats.active} color={colors.paidText} />
              <View style={styles.kpiDiv} />
              <KpiStat label="7d Trial" value={stats.trial} color={colors.dueText} />
              <View style={styles.kpiDiv} />
              <KpiStat
                label="Suspended"
                value={stats.suspended + stats.pastDue}
                color={
                  stats.suspended + stats.pastDue > 0
                    ? colors.unpaidText
                    : colors.textMuted
                }
              />
            </View>
          </HairlineCard>

          {/* Search & Filters */}
          <View style={styles.searchBox}>
            <Feather name="search" size={15} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search ISP name, owner, city or phone…"
              placeholderTextColor={colors.textMuted}
              style={styles.searchInput}
            />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <PillChip
              label="All"
              count={stats.total}
              active={filter === 'all'}
              onPress={() => setFilter('all')}
            />
            <PillChip
              label="Active"
              count={stats.active}
              dotColor={colors.paidDot}
              active={filter === 'active'}
              onPress={() => setFilter('active')}
            />
            <PillChip
              label="Trial"
              count={stats.trial}
              dotColor={colors.dueDot}
              active={filter === 'trial'}
              onPress={() => setFilter('trial')}
            />
            <PillChip
              label="Suspended"
              count={stats.suspended}
              dotColor={colors.unpaidDot}
              active={filter === 'suspended'}
              onPress={() => setFilter('suspended')}
            />
          </ScrollView>

          {/* Strictly ISP Owners Directory */}
          <View>
            <SectionLabel title={`ISP Owners (${filtered.length})`} />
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
                      ? colors.paidText
                      : t.status === 'trial'
                      ? colors.dueText
                      : colors.unpaidText;
                  const statusBg =
                    t.status === 'active'
                      ? colors.paidBg
                      : t.status === 'trial'
                      ? colors.dueBg
                      : colors.unpaidBg;

                  return (
                    <TouchableOpacity
                      key={t.id}
                      onPress={() => openTenant(t.id)}
                      activeOpacity={0.72}
                      style={[
                        styles.tenantRow,
                        idx < filtered.length - 1 && styles.divider,
                      ]}
                    >
                      <BrandMark
                        businessName={t.settings.businessName}
                        logoUri={t.settings.logoUri}
                        brandColor={t.settings.brandColor}
                        size={40}
                        rounded={7}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.tenantTop}>
                          <Text style={styles.tenantName} numberOfLines={1}>
                            {t.settings.businessName}
                          </Text>
                          <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
                            <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                              {t.status.replace('_', ' ').toUpperCase()}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.tenantOwner} numberOfLines={1}>
                          {t.settings.ownerName}
                          {t.settings.city ? ` · ${t.settings.city}` : ''}
                        </Text>
                        <Text style={[styles.tenantMeta, typography.tabular]}>
                          {t.mandate.authAmount === 0
                            ? `Full access · Renews ${formatFullDate(t.mandate.nextDebitDate)}`
                            : `₹999/mo · Mandate: ${t.mandate.status.replace('_', ' ')} · Next ${formatFullDate(t.mandate.nextDebitDate)}`}
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={16} color={colors.textMuted} />
                    </TouchableOpacity>
                  );
                })}
              </HairlineCard>
            )}
          </View>

          {/* Compact Platform Audit Feed */}
          <View>
            <SectionLabel title="Security & Billing Log" />
            <HairlineCard padded={false}>
              {auditLogs.slice(0, 5).map((log, idx) => (
                <View
                  key={log.id}
                  style={[styles.auditRow, idx < Math.min(5, auditLogs.length) - 1 && styles.divider]}
                >
                  <Text style={styles.auditText} numberOfLines={1}>
                    {log.event}
                  </Text>
                  <Text style={styles.auditSub}>
                    {log.actor} · {log.role}
                  </Text>
                </View>
              ))}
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
                style={styles.openWsBtn}
              >
                <Feather name="external-link" size={15} color={colors.textInverse} />
                <Text style={styles.openWsText}>Open ISP Workspace (Support)</Text>
              </TouchableOpacity>
            }
          >
            <HairlineCard>
              <Text style={styles.cardCap}>Account Status</Text>
              <View style={styles.chipsRow}>
                {(['active', 'trial', 'past_due', 'suspended'] as TenantStatus[]).map(
                  (st) => (
                    <PillChip
                      key={st}
                      label={st.replace('_', ' ')}
                      active={selectedTenant.status === st}
                      compact
                      onPress={() =>
                        updateTenantAdmin(selectedTenant.id, { status: st })
                      }
                    />
                  )
                )}
              </View>
              <Text style={styles.helperText}>
                Suspended ISPs cannot request OTP or sign in until reactivated.
              </Text>
            </HairlineCard>

            <HairlineCard padded={false}>
              <DetailRow label="Plan" value="Standard Intro (₹999 / mo flat)" />
              <DetailRow
                label="Billing"
                value={
                  selectedTenant.mandate.authAmount === 0
                    ? 'Paused · Complimentary full access'
                    : `${selectedTenant.mandate.status.replace('_', ' ').toUpperCase()} (${selectedTenant.mandate.mandateId})`
                }
              />
              {selectedTenant.mandate.authAmount > 0 ? (
                <>
                  <DetailRow label="₹1 Auth" value="Verified" />
                  <DetailRow
                    label="UPI Handle"
                    value={selectedTenant.mandate.upiHandle || '—'}
                  />
                  <DetailRow
                    label="Trial Ends"
                    value={formatFullDate(selectedTenant.mandate.trialEndsAt)}
                  />
                </>
              ) : null}
              <DetailRow
                label="Renewal Date"
                value={formatFullDate(selectedTenant.mandate.nextDebitDate)}
              />
              <DetailRow
                label="GST"
                value={
                  selectedTenant.settings.gstEnabled
                    ? `Enabled (${selectedTenant.settings.taxRate}%)`
                    : 'Off'
                }
              />
              <DetailRow
                label="Usage"
                value={`${selectedTenant.customers.length} subscribers · ${selectedTenant.bills.length} bills`}
                last
              />
            </HairlineCard>

            <HairlineCard>
              <Text style={styles.cardCap}>Mark Payment Received (UPI / QR)</Text>
              <View style={styles.chipsRow}>
                {PLATFORM_PLAN_TIERS.map((t) => (
                  <PillChip
                    key={t.months}
                    label={`${t.months}M · ${formatCurrency(t.price, '₹')}${
                      t.discountPct > 0 ? ` (-${t.discountPct}%)` : ''
                    }`}
                    compact
                    onPress={() =>
                      updateTenantAdmin(selectedTenant.id, { addMonths: t.months })
                    }
                  />
                ))}
              </View>
              <Text style={styles.helperText}>
                Extends renewal date automatically and unlocks full access immediately.
              </Text>
            </HairlineCard>

            <HairlineCard>
              <Text style={styles.cardCap}>Grace Period / Manual Adjust</Text>
              <View style={styles.chipsRow}>
                {[7, 14].map((days) => (
                  <PillChip
                    key={days}
                    label={`+${days} days`}
                    compact
                    onPress={() =>
                      updateTenantAdmin(selectedTenant.id, {
                        renewalDate: addDaysISO(days, selectedTenant.renewalDate),
                      })
                    }
                  />
                ))}
              </View>
            </HairlineCard>

            <HairlineCard>
              <Text style={styles.cardCap}>Admin Notes</Text>
              <View style={styles.inlineEdit}>
                <TextInput
                  value={notesDraft}
                  onChangeText={setNotesDraft}
                  placeholder="Internal note…"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { flex: 1 }]}
                />
                <TouchableOpacity
                  onPress={() =>
                    updateTenantAdmin(selectedTenant.id, {
                      adminNotes: notesDraft.trim(),
                    })
                  }
                  style={styles.smallSaveBtn}
                >
                  <Text style={styles.smallSaveTxt}>Save</Text>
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
              <Feather name="trash-2" size={14} color={colors.unpaidText} />
              <Text style={styles.deleteBtnText}>Delete ISP account</Text>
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
              style={[styles.openWsBtn, addBusy && { opacity: 0.6 }]}
              activeOpacity={0.82}
            >
              <Text style={styles.openWsText}>
                {addBusy
                  ? 'Creating…'
                  : `Activate ISP (${newDuration}M · ${formatCurrency(
                      getPlatformPlanTier(newDuration).price,
                      '₹'
                    )})`}
              </Text>
            </TouchableOpacity>
          }
        >
          {addErr ? (
            <View style={{ padding: 10, borderRadius: radius.sm, backgroundColor: colors.unpaidBg }}>
              <Text style={{ fontSize: 12.5, color: colors.unpaidText, fontWeight: '600' }}>
                {addErr}
              </Text>
            </View>
          ) : null}
          <View style={styles.field}>
            <Text style={styles.miniLbl}>ISP / Business Name *</Text>
            <TextInput
              value={newBizName}
              onChangeText={setNewBizName}
              placeholder="e.g. FastNet Broadband"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Owner Name *</Text>
            <TextInput
              value={newOwnerName}
              onChangeText={setNewOwnerName}
              placeholder="Owner full name"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Owner Email (OTP Login) *</Text>
            <TextInput
              value={newOwnerEmail}
              onChangeText={setNewOwnerEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="owner@isp.com"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Owner Mobile *</Text>
            <TextInput
              value={newOwnerPhone}
              onChangeText={setNewOwnerPhone}
              keyboardType="phone-pad"
              placeholder="10-digit mobile number"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, typography.tabular]}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>City (Optional)</Text>
            <TextInput
              value={newCity}
              onChangeText={setNewCity}
              placeholder="City"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Prepaid Plan Duration</Text>
            <View style={styles.chipsRow}>
              {PLATFORM_PLAN_TIERS.map((t) => (
                <PillChip
                  key={t.months}
                  label={`${t.months}M · ${formatCurrency(t.price, '₹')}${
                    t.discountPct > 0 ? ` (-${t.discountPct}%)` : ''
                  }`}
                  compact
                  active={newDuration === t.months}
                  onPress={() => setNewDuration(t.months)}
                />
              ))}
            </View>
          </View>
        </SheetModal>

        {/* Platform Settings (including YOUR live Renewal UPI QR ID!) */}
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
                updateSuperAdminConfig({
                  platformName: name,
                  phone: adminPhoneDraft.trim() || superAdmin.phone,
                });
                const res = await updatePlatformBilling({
                  platformName: name,
                  upiId: upiIdDraft.trim(),
                  upiPayeeName: upiPayeeDraft.trim() || name,
                  whatsapp: waDraft.trim(),
                });
                setSettingsBusy(false);
                if (res.ok) setSettingsOpen(false);
              }}
              style={[styles.openWsBtn, settingsBusy && { opacity: 0.6 }]}
              activeOpacity={0.82}
            >
              <Text style={styles.openWsText}>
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
                    payeeName: upiPayeeDraft.trim() || platformNameDraft.trim() || 'Next 19',
                    amount: 2699,
                    note: 'Next 19 3M Plan',
                  })}
                  size={132}
                  color={colors.text}
                />
                <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                  Live preview · 3M Popular (₹2,699)
                </Text>
              </View>
            </HairlineCard>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.miniLbl}>Your Renewal UPI ID (generates QR automatically)</Text>
            <TextInput
              value={upiIdDraft}
              onChangeText={setUpiIdDraft}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="e.g. yourname@okaxis"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>UPI Payee Display Name</Text>
            <TextInput
              value={upiPayeeDraft}
              onChangeText={setUpiPayeeDraft}
              placeholder="Next 19"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>WhatsApp Number (for payment screenshots)</Text>
            <TextInput
              value={waDraft}
              onChangeText={setWaDraft}
              keyboardType="phone-pad"
              placeholder="10-digit number"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, typography.tabular]}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Platform Name</Text>
            <TextInput
              value={platformNameDraft}
              onChangeText={setPlatformNameDraft}
              style={styles.input}
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.miniLbl}>Super Admin Phone (Fallback)</Text>
            <TextInput
              value={adminPhoneDraft}
              onChangeText={setAdminPhoneDraft}
              keyboardType="phone-pad"
              style={[styles.input, typography.tabular]}
            />
          </View>
        </SheetModal>
      </View>
    </View>
  );
};

const KpiStat: React.FC<{ label: string; value: number; color: string }> = ({
  label,
  value,
  color,
}) => (
  <View style={{ flex: 1, gap: 2 }}>
    <Text style={styles.kpiStatLabel}>{label}</Text>
    <Text style={[styles.kpiStatVal, typography.tabular, { color }]}>
      {value}
    </Text>
  </View>
);

const DetailRow: React.FC<{ label: string; value: string; last?: boolean }> = ({
  label,
  value,
  last,
}) => (
  <View style={[styles.dRow, !last && styles.divider]}>
    <Text style={styles.dKey}>{label}</Text>
    <Text style={styles.dVal} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? '#000000' : colors.bg,
    alignItems: 'center',
  },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    backgroundColor: colors.bg,
    ...(Platform.OS === 'web'
      ? {
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: colors.border,
        }
      : {}),
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 40,
    gap: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  kicker: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: colors.accent,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    marginTop: 1,
  },
  subtitle: {
    fontSize: 12.5,
    color: colors.textMuted,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  addIspBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  addIspTxt: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textInverse,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  kpiHero: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.7,
    marginTop: 2,
  },
  totalPill: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  totalPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
  },
  kpiGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  kpiDiv: {
    width: 1,
    height: 26,
    backgroundColor: colors.border,
    marginHorizontal: 12,
  },
  kpiStatLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  kpiStatVal: {
    fontSize: 17,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.text,
  },
  filterRow: {
    gap: 7,
  },
  tenantRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tenantTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  tenantName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.text,
    flexShrink: 1,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: radius.xs,
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  tenantOwner: {
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  tenantMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  auditRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    gap: 1,
  },
  auditText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.text,
  },
  auditSub: {
    fontSize: 11,
    color: colors.textMuted,
  },
  cardCap: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.textMuted,
    marginBottom: 9,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  helperText: {
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 8,
  },
  inlineEdit: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  field: {
    gap: 5,
  },
  miniLbl: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  input: {
    height: 40,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    fontSize: 13.5,
    color: colors.text,
  },
  smallSaveBtn: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallSaveTxt: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '600',
  },
  dRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  dKey: {
    fontSize: 12.5,
    color: colors.textMuted,
    minWidth: 94,
  },
  dVal: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
    textAlign: 'right',
  },
  openWsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  openWsText: {
    color: colors.textInverse,
    fontSize: 14.5,
    fontWeight: '600',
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
