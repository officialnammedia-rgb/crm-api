import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { BRAND_SWATCHES, PLATFORM_PRICING } from '../types/crm';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { BrandMark } from '../components/BrandMark';
import { MinimalSwitch, SegmentedTabs } from '../components/MinimalPrimitives';
import { pickBrandLogo } from '../utils/logoPicker';
import { addDaysISO, formatFullDate, getTodayISO } from '../utils/dates';
import { derivePrefix, formatCurrency } from '../utils/format';

type AuthMode = 'login' | 'register';
type RegStep = 1 | 2;

export const LoginScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const {
    superAdmin,
    tenants,
    requestLoginOtp,
    verifyLoginOtp,
    requestRegistrationOtp,
    completeRegistrationWithMandate,
  } = useCRM();

  const [mode, setMode] = useState<AuthMode>('login');

  // OTP Login state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginOtpSent, setLoginOtpSent] = useState(false);
  const [loginOtpCode, setLoginOtpCode] = useState('');
  const [loginSandboxOtp, setLoginSandboxOtp] = useState<string | null>(null);
  const [loginRolePreview, setLoginRolePreview] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [showSandboxList, setShowSandboxList] = useState(false);

  // Registration 2-step wizard state
  const [regStep, setRegStep] = useState<RegStep>(1);
  const [businessName, setBusinessName] = useState('');
  const [tagline, setTagline] = useState('');
  const [logoUri, setLogoUri] = useState<string | undefined>(undefined);
  const [brandColor, setBrandColor] = useState<string>(BRAND_SWATCHES[2].hex);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstin, setGstin] = useState('');
  const [regOtpCode, setRegOtpCode] = useState('');
  const [regSandboxOtp, setRegSandboxOtp] = useState<string | null>(null);
  const [mandateUpi, setMandateUpi] = useState('');
  const [mandateAccepted, setMandateAccepted] = useState(false);

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const firstDebitDate = formatFullDate(
    addDaysISO(PLATFORM_PRICING.trialDays, getTodayISO())
  );

  const handleSendLoginOtp = async (phoneOverride?: string) => {
    setError('');
    setBusy(true);
    const target = phoneOverride ?? loginPhone;
    const res = await requestLoginOtp(target);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not send OTP.');
      if (res.cooldownSeconds) setCooldown(res.cooldownSeconds);
      return;
    }
    setLoginPhone(target);
    setLoginOtpSent(true);
    setLoginOtpCode('');
    setLoginSandboxOtp(res.sandboxOtp ?? null);
    setLoginRolePreview(res.rolePreview ?? null);
    setCooldown(res.cooldownSeconds ?? 30);
  };

  const handleVerifyLoginOtp = async () => {
    setError('');
    setBusy(true);
    const res = await verifyLoginOtp(loginPhone, loginOtpCode);
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Verification failed.');
  };

  const handleRegStep1Next = async () => {
    setError('');
    if (!businessName.trim()) {
      setError('Enter your ISP / business name.');
      return;
    }
    if (!ownerName.trim()) {
      setError('Enter the owner name.');
      return;
    }
    if (!ownerEmail.trim() || !ownerEmail.includes('@')) {
      setError('Enter a valid owner email for OTP verification.');
      return;
    }
    if (ownerPhone.replace(/[^\d]/g, '').length < 10) {
      setError('Enter a valid 10-digit mobile number (for WhatsApp bills).');
      return;
    }
    setBusy(true);
    const res = await requestRegistrationOtp(ownerEmail.trim());
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not send OTP email.');
      return;
    }
    setRegSandboxOtp(res.sandboxOtp ?? null);
    setRegOtpCode('');
    setCooldown(res.cooldownSeconds ?? 30);
    setRegStep(2);
  };

  const handleCompleteRegistration = async () => {
    setError('');
    if (regOtpCode.trim().length !== 6) {
      setError('Enter the 6-digit OTP sent to your email.');
      return;
    }
    setBusy(true);
    const res = await completeRegistrationWithMandate(
      {
        businessName,
        tagline,
        logoUri,
        brandColor,
        ownerName,
        ownerEmail: ownerEmail.trim().toLowerCase(),
        ownerPhone,
        supportPhone: ownerPhone,
        city,
        address,
        gstEnabled,
        gstin: gstEnabled ? gstin : '',
      },
      regOtpCode.trim(),
      ''
    );
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Registration failed.');
  };

  const previewPrefix = derivePrefix(businessName || 'My ISP', 'ISP');

  return (
    <View style={styles.outer}>
      <KeyboardAvoidingView
        style={[
          styles.shell,
          {
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Auth Header */}
          <View style={styles.brandBlock}>
            <View style={styles.shieldPill}>
              <Feather name="shield" size={11} color={colors.accent} />
              <Text style={styles.shieldPillText}>OTP-Secured Workspace</Text>
            </View>
            <Text style={styles.brand}>
              {mode === 'register' && businessName.trim()
                ? businessName.trim()
                : superAdmin.platformName}
            </Text>
            <Text style={styles.tagline}>
              {mode === 'register'
                ? 'White-label ISP workspace · Full Standard Plan included'
                : 'Passwordless OTP login for owners, collectors & admin'}
            </Text>
          </View>

          <SegmentedTabs<AuthMode>
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError('');
              setRegStep(1);
            }}
            items={[
              { key: 'login', label: 'Sign in (OTP)' },
              { key: 'register', label: 'Register ISP' },
            ]}
          />

          {mode === 'login' ? (
            <>
              <View style={styles.card}>
                <View style={styles.field}>
                  <Text style={styles.label}>Registered email address</Text>
                  <View style={styles.inputWrap}>
                    <Feather name="mail" size={15} color={colors.textMuted} />
                    <TextInput
                      value={loginPhone}
                      onChangeText={(t) => {
                        setLoginPhone(t);
                        if (loginOtpSent) {
                          setLoginOtpSent(false);
                          setLoginOtpCode('');
                          setLoginSandboxOtp(null);
                        }
                        if (error) setError('');
                      }}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      placeholder="you@yourdomain.com"
                      placeholderTextColor={colors.textMuted}
                      style={styles.input}
                      editable={!busy}
                    />
                  </View>
                </View>

                {loginOtpSent ? (
                  <>
                    {loginRolePreview ? (
                      <Text style={styles.roleHint}>
                        Verification code sent to {loginRolePreview}
                      </Text>
                    ) : null}

                    {loginSandboxOtp ? (
                      <View style={styles.sandboxOtpBox}>
                        <Text style={styles.sandboxOtpLabel}>
                          Sandbox OTP (Resend email not active yet):
                        </Text>
                        <Text style={[styles.sandboxOtpCode, typography.tabular]}>
                          {loginSandboxOtp}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.field}>
                      <View style={styles.labelRow}>
                        <Text style={styles.label}>6-digit verification code</Text>
                        <TouchableOpacity
                          disabled={cooldown > 0}
                          onPress={() => handleSendLoginOtp()}
                        >
                          <Text
                            style={[
                              styles.resendText,
                              cooldown > 0 && { color: colors.textMuted },
                            ]}
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <TextInput
                        value={loginOtpCode}
                        onChangeText={(t) => {
                          setLoginOtpCode(t.replace(/[^\d]/g, '').slice(0, 6));
                          if (error) setError('');
                        }}
                        keyboardType="number-pad"
                        maxLength={6}
                        placeholder="• • • • • •"
                        placeholderTextColor={colors.textMuted}
                        style={[styles.otpInput, typography.tabular]}
                        onSubmitEditing={handleVerifyLoginOtp}
                      />
                    </View>
                  </>
                ) : null}

                {error ? (
                  <View style={styles.errorBox}>
                    <Feather name="alert-circle" size={13} color={colors.unpaidText} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}

                {!loginOtpSent ? (
                  <TouchableOpacity
                    onPress={() => handleSendLoginOtp()}
                    disabled={busy}
                    activeOpacity={0.82}
                    style={[styles.submitBtn, busy && { opacity: 0.7 }]}
                  >
                    <Text style={styles.submitText}>
                      {busy ? 'Generating OTP…' : 'Send OTP'}
                    </Text>
                    <Feather name="arrow-right" size={15} color={colors.textInverse} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={handleVerifyLoginOtp}
                    disabled={busy || loginOtpCode.length !== 6}
                    activeOpacity={0.82}
                    style={[
                      styles.submitBtn,
                      (busy || loginOtpCode.length !== 6) && { opacity: 0.5 },
                    ]}
                  >
                    <Feather name="lock" size={14} color={colors.textInverse} />
                    <Text style={styles.submitText}>Verify & Sign In</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Subtle Sandbox Test Numbers Drawer */}
              <View style={styles.demoWrap}>
                <TouchableOpacity
                  onPress={() => setShowSandboxList((v) => !v)}
                  style={styles.demoToggle}
                  activeOpacity={0.7}
                >
                  <Text style={styles.demoToggleText}>
                    Local sandbox registered numbers
                  </Text>
                  <Feather
                    name={showSandboxList ? 'chevron-up' : 'chevron-down'}
                    size={13}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>

                {showSandboxList ? (
                  <View style={styles.demoCard}>
                    <TouchableOpacity
                      onPress={() => handleSendLoginOtp(superAdmin.phone)}
                      style={[styles.demoRow, styles.demoDivider]}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.demoName}>Super Admin</Text>
                        <Text style={styles.demoRole}>Platform owner</Text>
                      </View>
                      <Text style={[styles.demoPhone, typography.tabular]}>
                        +91 {superAdmin.phone}
                      </Text>
                    </TouchableOpacity>

                    {tenants.map((t, idx) => (
                      <TouchableOpacity
                        key={t.id}
                        onPress={() => handleSendLoginOtp(t.settings.ownerPhone)}
                        style={[
                          styles.demoRow,
                          idx < tenants.length - 1 && styles.demoDivider,
                        ]}
                        activeOpacity={0.7}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.demoName} numberOfLines={1}>
                            {t.settings.businessName}
                          </Text>
                          <Text style={styles.demoRole}>
                            Owner · {t.status.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.demoPhone, typography.tabular]}>
                          {t.settings.ownerPhone}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>
            </>
          ) : (
            <View style={styles.card}>
              {/* 2-step Progress Indicator (No payment required right now) */}
              <View style={styles.stepsRow}>
                {[
                  { n: 1, label: 'Business' },
                  { n: 2, label: 'Verify OTP' },
                ].map((s) => (
                  <View key={s.n} style={styles.stepItem}>
                    <View
                      style={[
                        styles.stepDot,
                        regStep >= s.n && { backgroundColor: brandColor, borderColor: brandColor },
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepNum,
                          regStep >= s.n && { color: '#FFFFFF' },
                        ]}
                      >
                        {s.n}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.stepLbl,
                        regStep === s.n && { color: colors.text, fontWeight: '700' },
                      ]}
                    >
                      {s.label}
                    </Text>
                  </View>
                ))}
              </View>

              {regStep === 1 ? (
                <>
                  <View style={styles.brandPreviewRow}>
                    <BrandMark
                      businessName={businessName || 'My ISP'}
                      logoUri={logoUri}
                      brandColor={brandColor}
                      size={44}
                      rounded={7}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.previewName} numberOfLines={1}>
                        {businessName.trim() || 'Your ISP Brand'}
                      </Text>
                      <Text style={[styles.previewSub, typography.tabular]}>
                        Invoice prefix: {previewPrefix}-1001
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={async () => {
                        const uri = await pickBrandLogo();
                        if (uri) setLogoUri(uri);
                      }}
                      style={styles.logoBtn}
                    >
                      <Feather name="upload" size={12} color={colors.text} />
                      <Text style={styles.logoBtnText}>
                        {logoUri ? 'Change' : 'Logo'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.swatchRow}>
                    {BRAND_SWATCHES.map((sw) => (
                      <TouchableOpacity
                        key={sw.hex}
                        onPress={() => setBrandColor(sw.hex)}
                        style={[
                          styles.swatch,
                          { backgroundColor: sw.hex },
                        ]}
                      >
                        {brandColor === sw.hex ? (
                          <Feather name="check" size={12} color="#FFFFFF" />
                        ) : null}
                      </TouchableOpacity>
                    ))}
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>ISP / Business name *</Text>
                    <TextInput
                      value={businessName}
                      onChangeText={setBusinessName}
                      placeholder="e.g. MetroNet Broadband"
                      placeholderTextColor={colors.textMuted}
                      style={styles.plainInput}
                    />
                  </View>

                  <View style={styles.twoCol}>
                    <View style={[styles.field, { flex: 1.1 }]}>
                      <Text style={styles.label}>Owner name *</Text>
                      <TextInput
                        value={ownerName}
                        onChangeText={setOwnerName}
                        placeholder="Full name"
                        placeholderTextColor={colors.textMuted}
                        style={styles.plainInput}
                      />
                    </View>
                    <View style={[styles.field, { flex: 1 }]}>
                      <Text style={styles.label}>City</Text>
                      <TextInput
                        value={city}
                        onChangeText={setCity}
                        placeholder="City"
                        placeholderTextColor={colors.textMuted}
                        style={styles.plainInput}
                      />
                    </View>
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Owner email (for OTP login) *</Text>
                    <TextInput
                      value={ownerEmail}
                      onChangeText={setOwnerEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      placeholder="owner@yourisp.com"
                      placeholderTextColor={colors.textMuted}
                      style={styles.plainInput}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Owner mobile (WhatsApp & support) *</Text>
                    <TextInput
                      value={ownerPhone}
                      onChangeText={setOwnerPhone}
                      keyboardType="phone-pad"
                      placeholder="10-digit mobile number"
                      placeholderTextColor={colors.textMuted}
                      style={[styles.plainInput, typography.tabular]}
                    />
                  </View>

                  <View style={styles.field}>
                    <Text style={styles.label}>Address (shown on bills)</Text>
                    <TextInput
                      value={address}
                      onChangeText={setAddress}
                      placeholder="Office street address"
                      placeholderTextColor={colors.textMuted}
                      style={styles.plainInput}
                    />
                  </View>

                  <View style={styles.gstBox}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Include GST on bills</Text>
                      <Text style={styles.demoRole}>Optional — can change anytime</Text>
                    </View>
                    <MinimalSwitch value={gstEnabled} onValueChange={setGstEnabled} />
                  </View>

                  {gstEnabled ? (
                    <TextInput
                      value={gstin}
                      onChangeText={setGstin}
                      autoCapitalize="characters"
                      placeholder="GSTIN (e.g. 29AABCS1429B1Z5)"
                      placeholderTextColor={colors.textMuted}
                      style={[styles.plainInput, typography.tabular]}
                    />
                  ) : null}

                  <TextInput
                    value={tagline}
                    onChangeText={setTagline}
                    placeholder="Tagline (optional)"
                    placeholderTextColor={colors.textMuted}
                    style={styles.plainInput}
                  />

                  {error ? (
                    <View style={styles.errorBox}>
                      <Feather name="alert-circle" size={13} color={colors.unpaidText} />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  <TouchableOpacity
                    onPress={handleRegStep1Next}
                    style={[styles.submitBtn, { backgroundColor: brandColor }]}
                  >
                    <Text style={[styles.submitText, { color: '#FFFFFF' }]}>
                      Continue · Verify Email
                    </Text>
                    <Feather name="arrow-right" size={15} color="#FFFFFF" />
                  </TouchableOpacity>
                </>
              ) : null}

              {regStep === 2 ? (
                <>
                  <Text style={styles.stepTitle}>Check your email</Text>
                  <Text style={styles.stepDesc}>
                    Enter the 6-digit OTP sent to {ownerEmail}. Your full ISP
                    workspace activates immediately — no payment setup required right now.
                  </Text>

                  {regSandboxOtp ? (
                    <View style={styles.sandboxOtpBox}>
                      <Text style={styles.sandboxOtpLabel}>
                        Sandbox OTP (Resend email not active yet):
                      </Text>
                      <Text style={[styles.sandboxOtpCode, typography.tabular]}>
                        {regSandboxOtp}
                      </Text>
                    </View>
                  ) : null}

                  <TextInput
                    value={regOtpCode}
                    onChangeText={(t) => setRegOtpCode(t.replace(/[^\d]/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder="• • • • • •"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.otpInput, typography.tabular]}
                  />

                  {error ? (
                    <View style={styles.errorBox}>
                      <Feather name="alert-circle" size={13} color={colors.unpaidText} />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  <View style={styles.twoCol}>
                    <TouchableOpacity
                      onPress={() => setRegStep(1)}
                      style={[styles.backBtn, { flex: 0.7 }]}
                    >
                      <Text style={styles.backBtnText}>Back</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleCompleteRegistration}
                      disabled={busy || regOtpCode.length !== 6}
                      style={[
                        styles.submitBtn,
                        { flex: 1.7, marginTop: 0, backgroundColor: brandColor },
                        (busy || regOtpCode.length !== 6) && { opacity: 0.6 },
                      ]}
                    >
                      <Feather name="check-circle" size={14} color="#FFFFFF" />
                      <Text style={[styles.submitText, { color: '#FFFFFF' }]}>
                        {busy ? 'Creating…' : 'Verify & Launch Workspace'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : null}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const TimelineRow: React.FC<{
  label: string;
  value: string;
  highlight?: boolean;
}> = ({ label, value, highlight }) => (
  <View style={styles.tRow}>
    <Text style={styles.tKey}>{label}</Text>
    <Text
      style={[
        styles.tVal,
        typography.tabular,
        highlight && { color: colors.accent },
      ]}
    >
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
    maxWidth: 480,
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
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
    gap: spacing.lg,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 5,
  },
  shieldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    marginBottom: 4,
  },
  shieldPillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.accent,
    letterSpacing: 0.2,
  },
  brand: {
    fontSize: 25,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  tagline: {
    fontSize: 12.5,
    color: colors.textMuted,
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: 13,
  },
  field: {
    gap: 5,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  resendText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  ccPrefix: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  vDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.borderStrong,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
  },
  plainInput: {
    height: 40,
    paddingHorizontal: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    fontSize: 13.5,
    color: colors.text,
  },
  otpInput: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSubtle,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: 8,
    textAlign: 'center',
    color: colors.text,
  },
  roleHint: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  sandboxOtpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.dueBg,
    borderWidth: 1,
    borderColor: 'rgba(234, 106, 44, 0.34)',
  },
  sandboxOtpLabel: {
    fontSize: 11,
    color: colors.dueText,
    flex: 1,
  },
  sandboxOtpCode: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: 1.5,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.unpaidBg,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.unpaidText,
    flex: 1,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    marginTop: 2,
  },
  submitText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.textInverse,
  },
  backBtn: {
    height: 46,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  stepsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.textMuted,
  },
  stepLbl: {
    fontSize: 11.5,
    color: colors.textMuted,
  },
  stepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  stepDesc: {
    fontSize: 12.5,
    color: colors.textMuted,
    marginTop: -6,
  },
  brandPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.text,
  },
  previewSub: {
    fontSize: 11,
    color: colors.textMuted,
  },
  logoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceSubtle,
  },
  logoBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.text,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 9,
  },
  swatch: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 9,
  },
  gstBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  mandateSummary: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  mandateTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  mandatePlan: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  mandatePrice: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  mandateSub: {
    fontSize: 11.5,
    color: colors.textMuted,
  },
  mandateTimeline: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 6,
  },
  tRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tKey: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  tVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  checkBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  agreeText: {
    fontSize: 11.5,
    color: colors.textSecondary,
    lineHeight: 16,
    flex: 1,
  },
  demoWrap: {
    gap: 8,
  },
  demoToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  demoToggleText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  demoCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  demoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  demoDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  demoName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  demoRole: {
    fontSize: 11,
    color: colors.textMuted,
  },
  demoPhone: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
});
