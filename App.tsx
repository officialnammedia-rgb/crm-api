import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CRMProvider, useCRM } from './src/store/CRMContext';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { colors, radius, shadow } from './src/theme/tokens';
import { CustomerFilter } from './src/types/crm';
import { LoginScreen } from './src/screens/LoginScreen';
import { SuperAdminScreen } from './src/screens/SuperAdminScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { CustomersScreen } from './src/screens/CustomersScreen';
import { CollectorsScreen } from './src/screens/CollectorsScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { AddCustomerModal } from './src/modals/AddCustomerModal';
import { CustomerDetailModal } from './src/modals/CustomerDetailModal';
import { CollectorDetailModal } from './src/modals/CollectorDetailModal';
import {
  BillReceiptModal,
  BillsListModal,
  PaymentQrModal,
  SettlementsListModal,
  UpiSettingsModal,
} from './src/modals/BillAndQrModals';
import {
  AddCollectorModal,
  ManageAreasModal,
  ManagePlansModal,
  RoleSwitcherModal,
} from './src/modals/ManagementModals';
import {
  SecurityCenterModal,
  SubscriptionMandateModal,
} from './src/modals/SecurityAndBillingModals';
import { ToastBar } from './src/components/MinimalPrimitives';

type TabKey = 'overview' | 'customers' | 'team' | 'more';

function AppShell() {
  const insets = useSafeAreaInsets();
  const { isDark, palette } = useTheme();
  const {
    hydrated,
    session,
    lockedByBiometrics,
    unlockWithBiometrics,
    logout,
    isSuperAdmin,
    impersonatingTenantId,
    exitImpersonation,
    settings,
    isAdmin,
    activeCollector,
    setActiveRole,
    getCustomer,
    toast,
  } = useCRM();

  const [tab, setTab] = useState<TabKey>('overview');
  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all');

  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCollectorId, setSelectedCollectorId] = useState<string | null>(null);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [qrCustomerId, setQrCustomerId] = useState<string | null>(null);
  const [billsListOpen, setBillsListOpen] = useState(false);
  const [settlementsOpen, setSettlementsOpen] = useState(false);
  const [upiSetupOpen, setUpiSetupOpen] = useState(false);
  const [addCollectorOpen, setAddCollectorOpen] = useState(false);
  const [roleSwitcherOpen, setRoleSwitcherOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [areasOpen, setAreasOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);

  const editingCustomer = editingCustomerId
    ? getCustomer(editingCustomerId) ?? null
    : null;

  if (!hydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.bg }]}>
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }

  if (!session?.authenticated) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <LoginScreen />
      </>
    );
  }

  if (lockedByBiometrics) {
    return (
      <View style={[styles.lockScreen, { backgroundColor: palette.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View
          style={[
            styles.lockCard,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
          ]}
        >
          <View style={styles.lockIcon}>
            <Feather name="shield" size={22} color={colors.accent} />
          </View>
          <Text style={[styles.lockTitle, { color: palette.text }]}>
            Workspace Locked
          </Text>
          <Text style={[styles.lockSub, { color: palette.textMuted }]}>
            Verify your identity to access {settings.businessName}
          </Text>
          <TouchableOpacity
            onPress={unlockWithBiometrics}
            style={styles.unlockBtn}
            activeOpacity={0.82}
          >
            <Text style={styles.unlockText}>Unlock with Biometrics</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={logout} style={{ paddingVertical: 8 }}>
            <Text style={[styles.lockSignOut, { color: palette.textSecondary }]}>
              Sign in with OTP instead
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (isSuperAdmin && !impersonatingTenantId) {
    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <SuperAdminScreen />
      </>
    );
  }

  const jumpToCustomers = (filter: CustomerFilter) => {
    setCustomerFilter(filter);
    setTab('customers');
  };

  const tabs: { key: TabKey; label: string; icon: keyof typeof Feather.glyphMap }[] = [
    { key: 'overview', label: 'Home', icon: 'home' },
    { key: 'customers', label: 'Users', icon: 'users' },
    { key: 'team', label: isAdmin ? 'Team' : 'Profile', icon: 'briefcase' },
    { key: 'more', label: 'More', icon: 'grid' },
  ];

  const dockBottom = Math.max(insets.bottom, 12);

  return (
    <View
      style={[
        styles.rootOuter,
        { backgroundColor: Platform.OS === 'web' ? (isDark ? '#000000' : '#E5E5EA') : palette.bg },
      ]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View
        style={[
          styles.shell,
          {
            backgroundColor: palette.bg,
            borderColor: palette.border,
            paddingTop: Math.max(insets.top, Platform.OS === 'web' ? 10 : 0),
          },
        ]}
      >
        {/* Super Admin support impersonation banner */}
        {isSuperAdmin && impersonatingTenantId ? (
          <View style={styles.supportBanner}>
            <View style={styles.previewLeft}>
              <Feather name="shield" size={12} color="#F5F5F7" />
              <Text style={styles.supportText} numberOfLines={1}>
                Support · {settings.businessName}
              </Text>
            </View>
            <TouchableOpacity onPress={exitImpersonation} hitSlop={8}>
              <Text style={styles.supportExit}>Back to Admin</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Role preview banner */}
        {!isSuperAdmin && session.role === 'admin' && !isAdmin && activeCollector ? (
          <View style={styles.previewBanner}>
            <View style={styles.previewLeft}>
              <Feather name="eye" size={12} color={colors.advanceText} />
              <Text style={styles.previewText} numberOfLines={1}>
                Previewing · {activeCollector.name} ({activeCollector.code})
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setActiveRole({ type: 'admin' })}
              hitSlop={8}
            >
              <Text style={styles.previewExit}>Exit</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Active Screen */}
        <View style={styles.screenArea}>
          {tab === 'overview' ? (
            <OverviewScreen
              onJumpToCustomers={jumpToCustomers}
              onOpenAddCustomer={() => {
                setEditingCustomerId(null);
                setAddCustomerOpen(true);
              }}
              onOpenCollector={(id) => setSelectedCollectorId(id)}
              onOpenRoleSwitcher={() => setRoleSwitcherOpen(true)}
              onJumpToCollectors={() => setTab('team')}
              onOpenBill={(id) => setSelectedBillId(id)}
              onOpenBillsList={() => setBillsListOpen(true)}
            />
          ) : null}

          {tab === 'customers' ? (
            <CustomersScreen
              activeFilter={customerFilter}
              onChangeFilter={setCustomerFilter}
              onOpenCustomer={(id) => setSelectedCustomerId(id)}
              onOpenAddCustomer={() => {
                setEditingCustomerId(null);
                setAddCustomerOpen(true);
              }}
              onOpenBill={(id) => setSelectedBillId(id)}
              onOpenQr={(id) => setQrCustomerId(id)}
            />
          ) : null}

          {tab === 'team' ? (
            <CollectorsScreen
              onOpenCollector={(id) => setSelectedCollectorId(id)}
              onOpenAddCollector={() => setAddCollectorOpen(true)}
            />
          ) : null}

          {tab === 'more' ? (
            <MoreScreen
              onOpenBills={() => setBillsListOpen(true)}
              onOpenUpiSetup={() => setUpiSetupOpen(true)}
              onOpenSettlements={() => setSettlementsOpen(true)}
              onOpenPlans={() => setPlansOpen(true)}
              onOpenAreas={() => setAreasOpen(true)}
              onOpenRoleSwitcher={() => setRoleSwitcherOpen(true)}
              onOpenSubscription={() => setSubscriptionOpen(true)}
              onOpenSecurity={() => setSecurityOpen(true)}
            />
          ) : null}
        </View>

        {/* Signature Floating Glassmorphic Pill Bottom Dock */}
        <View pointerEvents="box-none" style={[styles.dockAnchor, { bottom: dockBottom }]}>
          <View
            style={[
              styles.floatingDock,
              {
                backgroundColor: isDark
                  ? 'rgba(20, 20, 25, 0.92)'
                  : 'rgba(255, 255, 255, 0.92)',
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.14)'
                  : 'rgba(17, 19, 21, 0.10)',
              },
            ]}
          >
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setTab(t.key)}
                  style={[
                    styles.dockItem,
                    active && {
                      backgroundColor: isDark
                        ? 'rgba(255, 255, 255, 0.12)'
                        : 'rgba(17, 19, 21, 0.08)',
                    },
                  ]}
                  activeOpacity={0.76}
                  accessibilityLabel={t.label}
                >
                  <Feather
                    name={t.icon}
                    size={19}
                    color={
                      active
                        ? isDark
                          ? '#FFFFFF'
                          : '#111315'
                        : isDark
                        ? 'rgba(245,245,247,0.46)'
                        : 'rgba(17,19,21,0.42)'
                    }
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <ToastBar toast={toast} bottomOffset={dockBottom + 74} />
      </View>

      {/* Modals */}
      <AddCustomerModal
        visible={addCustomerOpen}
        editingCustomer={editingCustomer}
        onClose={() => {
          setAddCustomerOpen(false);
          setEditingCustomerId(null);
        }}
      />

      <CustomerDetailModal
        customerId={selectedCustomerId}
        onClose={() => setSelectedCustomerId(null)}
        onEdit={(id) => {
          setEditingCustomerId(id);
          setAddCustomerOpen(true);
        }}
        onOpenBill={(id) => setSelectedBillId(id)}
        onOpenQr={(id) => setQrCustomerId(id)}
      />

      <CollectorDetailModal
        collectorId={selectedCollectorId}
        onClose={() => setSelectedCollectorId(null)}
        onOpenCustomer={(id) => setSelectedCustomerId(id)}
      />

      <BillReceiptModal
        billId={selectedBillId}
        onClose={() => setSelectedBillId(null)}
      />

      <PaymentQrModal
        customerId={qrCustomerId}
        onClose={() => setQrCustomerId(null)}
        onPaidOpenBill={(id) => setSelectedBillId(id)}
      />

      <BillsListModal
        visible={billsListOpen}
        onClose={() => setBillsListOpen(false)}
        onOpenBill={(id) => {
          setBillsListOpen(false);
          setSelectedBillId(id);
        }}
      />

      <UpiSettingsModal
        visible={upiSetupOpen}
        onClose={() => setUpiSetupOpen(false)}
      />

      <SettlementsListModal
        visible={settlementsOpen}
        onClose={() => setSettlementsOpen(false)}
      />

      <AddCollectorModal
        visible={addCollectorOpen}
        onClose={() => setAddCollectorOpen(false)}
      />

      <RoleSwitcherModal
        visible={roleSwitcherOpen}
        onClose={() => setRoleSwitcherOpen(false)}
      />

      <ManagePlansModal
        visible={plansOpen}
        onClose={() => setPlansOpen(false)}
      />

      <ManageAreasModal
        visible={areasOpen}
        onClose={() => setAreasOpen(false)}
      />

      <SubscriptionMandateModal
        visible={subscriptionOpen}
        onClose={() => setSubscriptionOpen(false)}
      />

      <SecurityCenterModal
        visible={securityOpen}
        onClose={() => setSecurityOpen(false)}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <CRMProvider>
          <AppShell />
        </CRMProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootOuter: {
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
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  lockCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  lockIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  lockTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  lockSub: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 6,
  },
  unlockBtn: {
    width: '100%',
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockText: {
    color: '#08080A',
    fontSize: 14.5,
    fontWeight: '700',
  },
  lockSignOut: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  supportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#191B22',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  supportText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F5F5F7',
  },
  supportExit: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    marginLeft: 10,
  },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: colors.advanceBg,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(77,124,254,0.28)',
  },
  previewLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  previewText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.advanceText,
  },
  previewExit: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.advanceText,
    textDecorationLine: 'underline',
    marginLeft: 10,
  },
  screenArea: {
    flex: 1,
  },
  dockAnchor: {
    position: 'absolute',
    left: 22,
    right: 22,
    alignItems: 'center',
  },
  floatingDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 340,
    height: 60,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    ...shadow.floating,
  },
  dockItem: {
    flex: 1,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
