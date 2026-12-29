import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useCRM } from '../store/CRMContext';
import { colors, radius, spacing } from '../theme/tokens';
import { formatCurrency } from '../utils/format';
import { HairlineCard, SectionLabel } from '../components/MinimalPrimitives';
import { BrandMark } from '../components/BrandMark';

interface MoreScreenProps {
  onOpenBills: () => void;
  onOpenUpiSetup: () => void;
  onOpenSettlements: () => void;
  onOpenPlans: () => void;
  onOpenAreas: () => void;
  onOpenRoleSwitcher: () => void;
  onOpenSubscription: () => void;
  onOpenSecurity: () => void;
}

export const MoreScreen: React.FC<MoreScreenProps> = ({
  onOpenBills,
  onOpenUpiSetup,
  onOpenSettlements,
  onOpenPlans,
  onOpenAreas,
  onOpenRoleSwitcher,
  onOpenSubscription,
  onOpenSecurity,
}) => {
  const {
    session,
    settings,
    bills,
    plans,
    areas,
    collectors,
    settlements,
    activeCollector,
    isAdmin,
    logout,
  } = useCRM();

  const scopedBills = isAdmin
    ? bills
    : bills.filter((b) => activeCollector && b.collectorId === activeCollector.id);
  const paidBillCount = scopedBills.filter((b) => b.status === 'paid').length;
  const scopedSettlements = isAdmin
    ? settlements
    : settlements.filter(
        (s) => activeCollector && s.collectorId === activeCollector.id
      );
  const totalSettled = scopedSettlements.reduce((s, r) => s + r.amount, 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.title}>More</Text>
        <Text style={styles.subtitle}>
          Billing, catalog & account settings
        </Text>
      </View>

      {/* Brand Header */}
      <View style={styles.brandCard}>
        <BrandMark
          businessName={settings.businessName}
          logoUri={settings.logoUri}
          brandColor={settings.brandColor}
          size={42}
          rounded={7}
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.brandCardName} numberOfLines={1}>
            {settings.businessName}
          </Text>
          <Text style={styles.brandCardSub} numberOfLines={1}>
            {settings.tagline || 'Broadband & Internet Services'}
          </Text>
        </View>
      </View>

      {/* CATEGORY 1: Billing & Payments */}
      <View>
        <SectionLabel title="Billing & Payments" />
        <HairlineCard padded={false}>
          <MenuRow
            icon="file-text"
            title="Bills & Receipts"
            subtitle={`${paidBillCount} issued · Branded PNG invoices`}
            onPress={onOpenBills}
          />
          {isAdmin ? (
            <MenuRow
              icon="award"
              title="Brand, Logo & UPI"
              subtitle={
                settings.upiId
                  ? `${settings.billPrefix}-XXXX · ${settings.upiId}`
                  : 'Set logo, GSTIN, address & UPI QR'
              }
              onPress={onOpenUpiSetup}
            />
          ) : null}
          <MenuRow
            icon="inbox"
            title="Cash Handovers"
            subtitle={`${scopedSettlements.length} ${
              scopedSettlements.length === 1 ? 'settlement' : 'settlements'
            } · ${formatCurrency(totalSettled, settings.currencySymbol)} total`}
            onPress={onOpenSettlements}
            last
          />
        </HairlineCard>
      </View>

      {/* CATEGORY 2: Catalog & Zones */}
      <View>
        <SectionLabel title={isAdmin ? 'Catalog & Zones' : 'Plans'} />
        <HairlineCard padded={false}>
          <MenuRow
            icon="wifi"
            title="ISP Plans"
            subtitle={`${plans.length} broadband packages`}
            onPress={onOpenPlans}
            last={!isAdmin}
          />
          {isAdmin ? (
            <MenuRow
              icon="map-pin"
              title="Areas & Zones"
              subtitle={`${areas.length} zones · ${collectors.length} collectors`}
              onPress={onOpenAreas}
              last
            />
          ) : null}
        </HairlineCard>
      </View>

      {/* CATEGORY 3: Workspace & Security */}
      <View>
        <SectionLabel title="Workspace & Security" />
        <HairlineCard padded={false}>
          {isAdmin ? (
            <MenuRow
              icon="credit-card"
              title="Plan & Access"
              subtitle="Full Standard Plan unlocked · Billing paused"
              onPress={onOpenSubscription}
            />
          ) : null}

          <MenuRow
            icon="shield"
            title="Security & Audit Log"
            subtitle="OTP auth, Keychain storage & biometrics"
            onPress={onOpenSecurity}
          />

          {session?.role === 'admin' ? (
            <MenuRow
              icon={isAdmin ? 'award' : 'eye'}
              title={isAdmin ? 'Owner / Admin' : activeCollector?.name ?? 'Collector'}
              subtitle={
                isAdmin
                  ? 'Full access · Tap to preview collector view'
                  : `Previewing ${activeCollector?.code ?? ''} permissions`
              }
              onPress={onOpenRoleSwitcher}
              trailing={<Text style={styles.switchTxt}>Switch</Text>}
              hideChevron
            />
          ) : (
            <MenuRow
              icon="user"
              title={activeCollector?.name ?? 'Collector'}
              subtitle={`Signed in as ${activeCollector?.code ?? ''} · Restricted access`}
              hideChevron
            />
          )}

          <MenuRow
            icon="log-out"
            title="Sign out"
            subtitle="Signed in via OTP"
            onPress={logout}
            danger
            hideChevron
            last
          />
        </HairlineCard>
      </View>

      <Text style={styles.version}>{settings.businessName} · White-Label Billing</Text>
    </ScrollView>
  );
};

const MenuRow: React.FC<{
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  hideChevron?: boolean;
  danger?: boolean;
  last?: boolean;
}> = ({
  icon,
  title,
  subtitle,
  onPress,
  trailing,
  hideChevron,
  danger,
  last,
}) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={!onPress}
    activeOpacity={0.7}
    style={[styles.row, !last && styles.rowDivider]}
  >
    <View style={[styles.rowIcon, danger && { backgroundColor: colors.unpaidBg }]}>
      <Feather
        name={icon}
        size={15}
        color={danger ? colors.unpaidText : colors.textSecondary}
      />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={[styles.rowTitle, danger && { color: colors.unpaidText }]}>
        {title}
      </Text>
      {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
    </View>
    {trailing}
    {!hideChevron ? (
      <Feather name="chevron-right" size={16} color={colors.textMuted} />
    ) : null}
  </TouchableOpacity>
);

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
    gap: 2,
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
  },
  brandCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
  },
  brandCardName: {
    fontSize: 15.5,
    fontWeight: '700',
    color: colors.text,
  },
  brandCardSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: spacing.lg,
    paddingVertical: 15,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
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
  switchTxt: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.accent,
  },
  version: {
    textAlign: 'center',
    fontSize: 11.5,
    color: colors.textMuted,
    marginTop: 4,
  },
});
