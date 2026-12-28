import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCRM } from '../store/CRMContext';
import { API_CONFIG } from '../config/api';
import { BRAND_SWATCHES } from '../types/crm';
import { radius, spacing, typography } from '../theme/tokens';
import { BrandMark } from '../components/BrandMark';
import { MinimalSwitch } from '../components/MinimalPrimitives';
import { pickBrandLogo } from '../utils/logoPicker';
import { derivePrefix } from '../utils/format';

type ScreenStage = 'welcome' | 'auth';
type AuthMode = 'login' | 'register';
type RegStep = 1 | 2;

/** Luminous sapphire-blue -> electric-cyan pill button with soft feathered ambient shadow blur. */
const GradientPillButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: keyof typeof Feather.glyphMap;
  colorsHex?: [string, string, string];
  idPrefix?: string;
  glow?: boolean;
}> = ({
  label,
  onPress,
  disabled,
  icon,
  colorsHex = ['#2563EB', '#0EA5E9', '#38BDF8'],
  idPrefix = 'btnGrad',
  glow = true,
}) => (
  <View style={[styles.gradBtnOuter, disabled && { opacity: 0.45 }]}>
    {/* Soft feathered shadow blur halo behind the button (works identically on Android & iOS!) */}
    {glow && !disabled ? (
      <View style={styles.gradGlowHalo} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 360 100" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id={`${idPrefix}_halo`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.58" />
              <Stop offset="48%" stopColor="#2563EB" stopOpacity="0.34" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={360} height={100} fill={`url(#${idPrefix}_halo)`} />
        </Svg>
      </View>
    ) : null}

    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={styles.gradBtnWrap}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 320 56" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={idPrefix} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={colorsHex[0]} />
              <Stop offset="52%" stopColor={colorsHex[1]} />
              <Stop offset="100%" stopColor={colorsHex[2]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={320} height={56} rx={28} fill={`url(#${idPrefix})`} />
        </Svg>
      </View>
      <View style={styles.gradBtnContent}>
        <Text style={styles.gradBtnText}>{label}</Text>
        {icon ? <Feather name={icon} size={16} color="#FFFFFF" /> : null}
      </View>
    </TouchableOpacity>
  </View>
);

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

  const [stage, setStage] = useState<ScreenStage>('welcome');
  const [mode, setMode] = useState<AuthMode>('login');

  // Doherty-threshold cross-fade + subtle lift transition (240ms)
  const viewOpacity = useRef(new Animated.Value(1)).current;
  const viewLift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    viewOpacity.setValue(0);
    viewLift.setValue(10);
    Animated.parallel([
      Animated.timing(viewOpacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(viewLift, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [stage, mode]);

  // OTP Login state
  const [loginEmail, setLoginEmail] = useState('');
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

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const autoVerifiedCodeRef = useRef<string | null>(null);

  /** Extracts a clean 6-digit OTP even when pasting a full email sentence. */
  const extractOtp6 = (raw: string): string => {
    const match = raw.match(/\b(\d{6})\b/);
    if (match) return match[1];
    return raw.replace(/[^\d]/g, '').slice(0, 6);
  };

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSendLoginOtp = async (override?: string) => {
    setError('');
    setBusy(true);
    autoVerifiedCodeRef.current = null;
    const target = (override ?? loginEmail).trim();
    const res = await requestLoginOtp(target);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not send verification code.');
      if (res.cooldownSeconds) setCooldown(res.cooldownSeconds);
      return;
    }
    setLoginEmail(target);
    setLoginOtpSent(true);
    setLoginOtpCode('');
    setLoginSandboxOtp(res.sandboxOtp ?? null);
    setLoginRolePreview(res.rolePreview ?? null);
    setCooldown(res.cooldownSeconds ?? 30);
  };

  const handleVerifyLoginOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? loginOtpCode).trim();
    if (code.length !== 6) return;
    setError('');
    setBusy(true);
    const res = await verifyLoginOtp(loginEmail, code);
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

  const handleCompleteRegistration = async (codeOverride?: string) => {
    const finalCode = (codeOverride ?? regOtpCode).trim();
    setError('');
    if (finalCode.length !== 6) {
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
      finalCode,
      ''
    );
    setBusy(false);
    if (!res.ok) setError(res.error ?? 'Registration failed.');
  };

  const previewPrefix = derivePrefix(businessName || 'My ISP', 'ISP');

  return (
    <View style={styles.outer}>
      {/* Pure OLED black base + subtle blue top ambient glow on auth screens */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {stage === 'auth' ? (
          <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="authTopBlue" cx="50%" cy="6%" rx="82%" ry="38%">
                <Stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.52" />
                <Stop offset="50%" stopColor="#0C1E4A" stopOpacity="0.24" />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="authBotCyan" cx="18%" cy="92%" rx="58%" ry="28%">
                <Stop offset="0%" stopColor="#0284C7" stopOpacity="0.20" />
                <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={390} height={844} fill="#000000" />
            <Rect x={0} y={0} width={390} height={844} fill="url(#authTopBlue)" />
            <Rect x={0} y={0} width={390} height={844} fill="url(#authBotCyan)" />
          </Svg>
        ) : (
          /* Full-bleed frosted-glass fiber-optic server hero fading seamlessly to #000000 */
          <View style={styles.heroFullBg}>
            <Image
              source={require('../../assets/welcome-hero.jpg')}
              style={styles.heroFullImg}
              resizeMode="cover"
            />
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 390 560"
              preserveAspectRatio="none"
              style={StyleSheet.absoluteFill}
            >
              <Defs>
                <LinearGradient id="heroBottomFade" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#000000" stopOpacity="0.06" />
                  <Stop offset="58%" stopColor="#000000" stopOpacity="0.08" />
                  <Stop offset="84%" stopColor="#000000" stopOpacity="0.82" />
                  <Stop offset="100%" stopColor="#000000" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={390} height={560} fill="url(#heroBottomFade)" />
            </Svg>
          </View>
        )}
      </View>

      <KeyboardAvoidingView
        style={[
          styles.shell,
          {
            paddingTop: stage === 'auth' ? Math.max(insets.top, 20) : 0,
            paddingBottom: Math.max(insets.bottom + 14, 24),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View
          style={{
            flex: 1,
            opacity: viewOpacity,
            transform: [{ translateY: viewLift }],
          }}
        >
          {stage === 'welcome' ? (
            /* ==== SCREEN 1: EDITORIAL APPLE GLASS WELCOME (pure OLED black bottom) ==== */
            <View style={styles.welcomeContainer}>
              <View style={{ flex: 1 }} />

              <View style={styles.welcomeEditorial}>
                <Image
                  source={require('../../assets/android-icon-monochrome.png')}
                  style={styles.welcomeMarkImg}
                  resizeMode="contain"
                />

                <Text style={styles.welcomeHeadline}>
                  <Text style={styles.welcomeHeadlineMuted}>
                    {superAdmin.platformName}
                  </Text>
                  {' – Billing & CRM\nBuilt for Modern ISPs'}
                </Text>

                <View style={styles.welcomeBtnStack}>
                  <GradientPillButton
                    label="Sign up"
                    idPrefix="getStartedGrad"
                    onPress={() => {
                      setMode('register');
                      setRegStep(1);
                      setError('');
                      setStage('auth');
                    }}
                  />

                  <TouchableOpacity
                    onPress={() => {
                      setMode('login');
                      setError('');
                      setStage('auth');
                    }}
                    activeOpacity={0.76}
                    style={styles.ghostPillBtn}
                  >
                    <Text style={styles.ghostPillText}>I have an account</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : (
            /* ============ SCREEN 2: GLASS LOGIN / REGISTER ============ */
            <ScrollView
              contentContainerStyle={styles.authContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Top navigation row */}
              <View style={styles.authTopRow}>
                <TouchableOpacity
                  onPress={() => {
                    if (mode === 'register' && regStep === 2) {
                      setRegStep(1);
                      setError('');
                    } else {
                      setError('');
                      setStage('welcome');
                    }
                  }}
                  style={styles.backCircle}
                  activeOpacity={0.75}
                  accessibilityLabel="Back"
                >
                  <Feather name="chevron-left" size={20} color="#F5F5F7" />
                </TouchableOpacity>
                <View style={styles.otpBadge}>
                  <Feather name="shield" size={11} color="#93C5FD" />
                  <Text style={styles.otpBadgeText}>Email OTP</Text>
                </View>
              </View>

              {/* Centered Apple-scale auth title */}
              <View style={styles.authHeader}>
                <Text style={styles.authTitle}>
                  {mode === 'login' ? 'Sign In' : regStep === 1 ? 'Register ISP' : 'Check Email'}
                </Text>
                <Text style={styles.authSub}>
                  {mode === 'login'
                    ? 'Enter your registered email to receive a 6-digit code'
                    : regStep === 1
                    ? 'Create your white-label billing workspace'
                    : `Enter the 6-digit code sent to ${ownerEmail}`}
                </Text>
              </View>

              {mode === 'login' ? (
                <View style={styles.formStack}>
                  {/* Floating glass input */}
                  <View style={styles.glassInput}>
                    <Feather name="mail" size={17} color="rgba(235,235,245,0.56)" />
                    <TextInput
                      value={loginEmail}
                      onChangeText={(t) => {
                        setLoginEmail(t);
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
                      placeholder="Enter your email"
                      placeholderTextColor="rgba(235,235,245,0.42)"
                      style={styles.glassTextInput}
                      editable={!busy}
                    />
                  </View>

                  {loginOtpSent ? (
                    <>
                      {loginRolePreview ? (
                        <Text style={styles.roleHint}>
                          Code sent to {loginRolePreview}
                        </Text>
                      ) : null}

                      {loginSandboxOtp ? (
                        <View style={styles.sandboxOtpBox}>
                          <Text style={styles.sandboxOtpLabel}>Sandbox OTP:</Text>
                          <Text style={[styles.sandboxOtpCode, typography.tabular]}>
                            {loginSandboxOtp}
                          </Text>
                        </View>
                      ) : null}

                      <View style={styles.otpHeaderRow}>
                        <Text style={styles.smallLabel}>6-digit code</Text>
                        <TouchableOpacity
                          disabled={cooldown > 0}
                          onPress={() => handleSendLoginOtp()}
                        >
                          <Text
                            style={[
                              styles.resendText,
                              cooldown > 0 && { color: 'rgba(235,235,245,0.38)' },
                            ]}
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <TextInput
                        value={loginOtpCode}
                        onChangeText={(t) => {
                          const code = extractOtp6(t);
                          setLoginOtpCode(code);
                          if (error) setError('');
                          if (code.length < 6) {
                            autoVerifiedCodeRef.current = null;
                          } else if (
                            !busy &&
                            autoVerifiedCodeRef.current !== code
                          ) {
                            autoVerifiedCodeRef.current = code;
                            handleVerifyLoginOtp(code);
                          }
                        }}
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                        importantForAutofill="yes"
                        autoFocus
                        maxLength={32}
                        placeholder="• • • • • •"
                        placeholderTextColor="rgba(235,235,245,0.32)"
                        style={[styles.glassOtpInput, typography.tabular]}
                        onSubmitEditing={() => handleVerifyLoginOtp()}
                      />
                      <Text style={styles.otpHint}>
                        Tap the code suggestion above your keyboard or paste it — verifies automatically.
                      </Text>
                    </>
                  ) : null}

                  {error ? (
                    <View style={styles.errorBox}>
                      <Feather name="alert-circle" size={14} color="#FCA5A5" />
                      <Text style={styles.errorText}>{error}</Text>
                    </View>
                  ) : null}

                  <View style={{ marginTop: 6 }}>
                    {!loginOtpSent ? (
                      <GradientPillButton
                        label={busy ? 'Sending Code…' : 'Send Code'}
                        icon="arrow-right"
                        disabled={busy || !loginEmail.trim()}
                        idPrefix="loginSendGrad"
                        onPress={() => handleSendLoginOtp()}
                      />
                    ) : (
                      <GradientPillButton
                        label={busy ? 'Verifying…' : 'Verify & Sign In'}
                        icon="lock"
                        disabled={busy || loginOtpCode.length !== 6}
                        idPrefix="loginVerifyGrad"
                        onPress={() => handleVerifyLoginOtp()}
                      />
                    )}
                  </View>

                  <View style={styles.switchFooter}>
                    <TouchableOpacity
                      onPress={() => {
                        setMode('register');
                        setRegStep(1);
                        setError('');
                      }}
                      activeOpacity={0.72}
                      style={{ paddingVertical: 8 }}
                    >
                      <Text style={styles.switchPrompt}>
                        Don’t have an account?{' '}
                        <Text style={styles.welcomeLinkAccent}>Register ISP</Text>
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Local sandbox helper shown ONLY when not connected to live prod API */}
                  {!API_CONFIG.isConfigured ? (
                    <View style={styles.demoWrap}>
                      <TouchableOpacity
                        onPress={() => setShowSandboxList((v) => !v)}
                        style={styles.demoToggle}
                      >
                        <Text style={styles.demoToggleText}>Local demo accounts</Text>
                        <Feather
                          name={showSandboxList ? 'chevron-up' : 'chevron-down'}
                          size={13}
                          color="rgba(235,235,245,0.45)"
                        />
                      </TouchableOpacity>
                      {showSandboxList ? (
                        <View style={styles.demoCard}>
                          {tenants.map((t, idx) => (
                            <TouchableOpacity
                              key={t.id}
                              onPress={() => handleSendLoginOtp(t.settings.ownerPhone)}
                              style={[
                                styles.demoRow,
                                idx < tenants.length - 1 && styles.demoDivider,
                              ]}
                            >
                              <Text style={styles.demoName}>{t.settings.businessName}</Text>
                              <Text style={styles.demoPhone}>{t.settings.ownerPhone}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={styles.formStack}>
                  {/* Subtle 2-step indicator */}
                  <View style={styles.stepsRow}>
                    {[1, 2].map((n) => (
                      <View
                        key={n}
                        style={[
                          styles.stepBar,
                          {
                            backgroundColor:
                              regStep >= n ? '#38BDF8' : 'rgba(255,255,255,0.14)',
                          },
                        ]}
                      />
                    ))}
                  </View>

                  {regStep === 1 ? (
                    <>
                      <View style={styles.brandPreviewGlass}>
                        <BrandMark
                          businessName={businessName || 'My ISP'}
                          logoUri={logoUri}
                          brandColor={brandColor}
                          size={42}
                          rounded={10}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.previewName} numberOfLines={1}>
                            {businessName.trim() || 'Your ISP Brand'}
                          </Text>
                          <Text style={[styles.previewSub, typography.tabular]}>
                            Invoice prefix · {previewPrefix}-1001
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={async () => {
                            const uri = await pickBrandLogo();
                            if (uri) setLogoUri(uri);
                          }}
                          style={styles.logoBtn}
                        >
                          <Feather name="upload" size={12} color="#F5F5F7" />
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
                            style={[styles.swatch, { backgroundColor: sw.hex }]}
                          >
                            {brandColor === sw.hex ? (
                              <Feather name="check" size={12} color="#FFFFFF" />
                            ) : null}
                          </TouchableOpacity>
                        ))}
                      </View>

                      <View style={styles.glassInput}>
                        <Feather name="globe" size={16} color="rgba(235,235,245,0.52)" />
                        <TextInput
                          value={businessName}
                          onChangeText={setBusinessName}
                          placeholder="ISP / Business name *"
                          placeholderTextColor="rgba(235,235,245,0.42)"
                          style={styles.glassTextInput}
                        />
                      </View>

                      <View style={styles.twoCol}>
                        <View style={[styles.glassInput, { flex: 1.15 }]}>
                          <TextInput
                            value={ownerName}
                            onChangeText={setOwnerName}
                            placeholder="Owner name *"
                            placeholderTextColor="rgba(235,235,245,0.42)"
                            style={styles.glassTextInput}
                          />
                        </View>
                        <View style={[styles.glassInput, { flex: 0.9 }]}>
                          <TextInput
                            value={city}
                            onChangeText={setCity}
                            placeholder="City"
                            placeholderTextColor="rgba(235,235,245,0.42)"
                            style={styles.glassTextInput}
                          />
                        </View>
                      </View>

                      <View style={styles.glassInput}>
                        <Feather name="mail" size={16} color="rgba(235,235,245,0.52)" />
                        <TextInput
                          value={ownerEmail}
                          onChangeText={setOwnerEmail}
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="email-address"
                          placeholder="Owner email (for OTP login) *"
                          placeholderTextColor="rgba(235,235,245,0.42)"
                          style={styles.glassTextInput}
                        />
                      </View>

                      <View style={styles.glassInput}>
                        <Feather name="phone" size={16} color="rgba(235,235,245,0.52)" />
                        <TextInput
                          value={ownerPhone}
                          onChangeText={setOwnerPhone}
                          keyboardType="phone-pad"
                          placeholder="WhatsApp / support mobile *"
                          placeholderTextColor="rgba(235,235,245,0.42)"
                          style={[styles.glassTextInput, typography.tabular]}
                        />
                      </View>

                      <View style={styles.glassInput}>
                        <Feather name="map-pin" size={16} color="rgba(235,235,245,0.52)" />
                        <TextInput
                          value={address}
                          onChangeText={setAddress}
                          placeholder="Office address (optional)"
                          placeholderTextColor="rgba(235,235,245,0.42)"
                          style={styles.glassTextInput}
                        />
                      </View>

                      <View style={styles.gstBox}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.gstTitle}>Include GST on bills</Text>
                          <Text style={styles.gstSub}>Optional — change anytime</Text>
                        </View>
                        <MinimalSwitch value={gstEnabled} onValueChange={setGstEnabled} />
                      </View>

                      {gstEnabled ? (
                        <View style={styles.glassInput}>
                          <TextInput
                            value={gstin}
                            onChangeText={setGstin}
                            autoCapitalize="characters"
                            placeholder="GSTIN (e.g. 29AABCS1429B1Z5)"
                            placeholderTextColor="rgba(235,235,245,0.42)"
                            style={[styles.glassTextInput, typography.tabular]}
                          />
                        </View>
                      ) : null}

                      <View style={styles.glassInput}>
                        <TextInput
                          value={tagline}
                          onChangeText={setTagline}
                          placeholder="Tagline (optional)"
                          placeholderTextColor="rgba(235,235,245,0.42)"
                          style={styles.glassTextInput}
                        />
                      </View>

                      {error ? (
                        <View style={styles.errorBox}>
                          <Feather name="alert-circle" size={14} color="#FCA5A5" />
                          <Text style={styles.errorText}>{error}</Text>
                        </View>
                      ) : null}

                      <View style={{ marginTop: 4 }}>
                        <GradientPillButton
                          label={busy ? 'Sending Code…' : 'Continue'}
                          icon="arrow-right"
                          disabled={busy}
                          idPrefix="regNextGrad"
                          onPress={handleRegStep1Next}
                        />
                      </View>
                    </>
                  ) : (
                    <>
                      {regSandboxOtp ? (
                        <View style={styles.sandboxOtpBox}>
                          <Text style={styles.sandboxOtpLabel}>Sandbox OTP:</Text>
                          <Text style={[styles.sandboxOtpCode, typography.tabular]}>
                            {regSandboxOtp}
                          </Text>
                        </View>
                      ) : null}

                      <TextInput
                        value={regOtpCode}
                        onChangeText={(t) => {
                          const code = extractOtp6(t);
                          setRegOtpCode(code);
                          if (error) setError('');
                          if (code.length < 6) {
                            autoVerifiedCodeRef.current = null;
                          } else if (
                            !busy &&
                            autoVerifiedCodeRef.current !== code
                          ) {
                            autoVerifiedCodeRef.current = code;
                            handleCompleteRegistration(code);
                          }
                        }}
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                        importantForAutofill="yes"
                        autoFocus
                        maxLength={32}
                        placeholder="• • • • • •"
                        placeholderTextColor="rgba(235,235,245,0.32)"
                        style={[styles.glassOtpInput, typography.tabular]}
                      />
                      <Text style={styles.otpHint}>
                        Tap the code suggestion above your keyboard or paste it — verifies automatically.
                      </Text>

                      {error ? (
                        <View style={styles.errorBox}>
                          <Feather name="alert-circle" size={14} color="#FCA5A5" />
                          <Text style={styles.errorText}>{error}</Text>
                        </View>
                      ) : null}

                      <GradientPillButton
                        label={busy ? 'Launching…' : 'Verify & Launch Workspace'}
                        icon="check-circle"
                        disabled={busy || regOtpCode.length !== 6}
                        idPrefix="regFinishGrad"
                        onPress={() => handleCompleteRegistration()}
                      />
                    </>
                  )}

                  <View style={styles.switchFooter}>
                    <TouchableOpacity
                      onPress={() => {
                        setMode('login');
                        setError('');
                      }}
                      activeOpacity={0.72}
                      style={{ paddingVertical: 8 }}
                    >
                      <Text style={styles.switchPrompt}>
                        Already have an account?{' '}
                        <Text style={styles.welcomeLinkAccent}>Sign in</Text>
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <Text style={styles.legalFooter}>
                Encrypted with OTP-only auth · Strict tenant isolation
              </Text>
            </ScrollView>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
  },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
  },
  heroFullBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '62%',
    overflow: 'hidden',
  },
  heroFullImg: {
    width: '100%',
    height: '100%',
  },
  /* --- EDITORIAL WELCOME SCREEN --- */
  welcomeContainer: {
    flex: 1,
    paddingHorizontal: spacing.xl + 4,
    justifyContent: 'flex-end',
  },
  welcomeEditorial: {
    alignItems: 'flex-start',
    gap: 18,
  },
  welcomeMarkImg: {
    width: 48,
    height: 48,
    marginBottom: -4,
  },
  welcomeHeadline: {
    fontSize: 32,
    lineHeight: 39,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.9,
  },
  welcomeHeadlineMuted: {
    color: 'rgba(255, 255, 255, 0.44)',
  },
  welcomeBtnStack: {
    width: '100%',
    gap: 12,
    marginTop: 8,
  },
  ghostPillBtn: {
    width: '100%',
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostPillText: {
    fontSize: 15.5,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.80)',
    letterSpacing: -0.1,
  },
  welcomeLinkAccent: {
    color: '#60A5FA',
    fontWeight: '600',
  },
  /* --- GLOWING GRADIENT PILL BUTTON --- */
  gradBtnOuter: {
    width: '100%',
    position: 'relative',
  },
  gradGlowHalo: {
    position: 'absolute',
    top: -18,
    left: -18,
    right: -18,
    bottom: -18,
  },
  gradBtnWrap: {
    width: '100%',
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gradBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  gradBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  /* --- AUTH SCREEN --- */
  authContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.xl + 4,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    gap: 20,
  },
  authTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(37, 99, 235, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(96, 165, 250, 0.34)',
  },
  otpBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#93C5FD',
  },
  authHeader: {
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginBottom: 4,
  },
  authTitle: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.8,
  },
  authSub: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(235, 235, 245, 0.60)',
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  formStack: {
    gap: 13,
  },
  glassInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    height: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  glassTextInput: {
    flex: 1,
    fontSize: 15.5,
    color: '#FFFFFF',
    paddingVertical: 0,
  },
  glassOtpInput: {
    height: 56,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(96, 165, 250, 0.42)',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 10,
    textAlign: 'center',
    color: '#FFFFFF',
  },
  otpHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    paddingHorizontal: 4,
  },
  smallLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: 'rgba(235,235,245,0.68)',
  },
  resendText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#60A5FA',
  },
  roleHint: {
    fontSize: 12.5,
    color: 'rgba(147, 197, 253, 0.90)',
    paddingHorizontal: 4,
  },
  stepsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  stepBar: {
    flex: 1,
    height: 3.5,
    borderRadius: 2,
  },
  brandPreviewGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  previewName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  previewSub: {
    fontSize: 11.5,
    color: 'rgba(235,235,245,0.52)',
  },
  logoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  logoBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
    justifyContent: 'center',
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  gstBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  gstTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#F5F5F7',
  },
  gstSub: {
    fontSize: 11.5,
    color: 'rgba(235,235,245,0.50)',
  },
  sandboxOtpBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 159, 10, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 159, 10, 0.35)',
  },
  sandboxOtpLabel: {
    fontSize: 12,
    color: '#FDBA74',
  },
  sandboxOtpCode: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  otpHint: {
    fontSize: 11.5,
    color: 'rgba(235,235,245,0.48)',
    textAlign: 'center',
    lineHeight: 16,
    marginTop: -2,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 69, 58, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 69, 58, 0.32)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#FCA5A5',
    flex: 1,
  },
  switchFooter: {
    alignItems: 'center',
    marginTop: 6,
  },
  switchPrompt: {
    fontSize: 13.5,
    color: 'rgba(235, 235, 245, 0.62)',
  },
  legalFooter: {
    marginTop: 'auto',
    paddingTop: 18,
    textAlign: 'center',
    fontSize: 11.5,
    color: 'rgba(235, 235, 245, 0.38)',
  },
  demoWrap: {
    gap: 8,
    marginTop: 8,
  },
  demoToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  demoToggleText: {
    fontSize: 12,
    color: 'rgba(235,235,245,0.46)',
  },
  demoCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  demoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  demoDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  demoName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#F5F5F7',
  },
  demoPhone: {
    fontSize: 12,
    color: '#60A5FA',
  },
});
