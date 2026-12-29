import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { typography } from '../theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export type OtpVisualStatus = 'idle' | 'verifying' | 'success' | 'error';

interface OtpVerificationCardProps {
  value: string;
  onChange: (code: string) => void;
  onComplete: (code: string) => void;
  status: OtpVisualStatus;
  title?: string;
  subtitle?: string;
  error?: string;
  cooldown?: number;
  onResend?: () => void;
  sandboxOtp?: string | null;
  length?: number;
}

/** Extracts a clean 6-digit OTP even when pasting a full email sentence. */
export function extractOtpDigits(raw: string, length = 6): string {
  const regex = new RegExp(`\\b(\\d{${length}})\\b`);
  const match = raw.match(regex);
  if (match) return match[1];
  return raw.replace(/[^\d]/g, '').slice(0, length);
}

async function openMailApp() {
  const candidates =
    Platform.OS === 'ios'
      ? ['message://', 'googlegmail://', 'https://mail.google.com/mail/']
      : Platform.OS === 'android'
      ? ['googlegmail://', 'https://mail.google.com/mail/']
      : ['https://mail.google.com/mail/'];

  for (const url of candidates) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try next fallback
    }
  }
}

const DigitSlot: React.FC<{
  digit: string;
  active: boolean;
  filled: boolean;
  verifying: boolean;
  isError: boolean;
}> = ({ digit, active, filled, verifying, isError }) => {
  const popAnim = useRef(new Animated.Value(filled ? 1 : 0)).current;
  const focusAnim = useRef(new Animated.Value(active ? 1 : 0)).current;
  const caretAnim = useRef(new Animated.Value(1)).current;
  const prevDigit = useRef(digit);

  useEffect(() => {
    if (digit && digit !== prevDigit.current) {
      popAnim.setValue(0);
      Animated.spring(popAnim, {
        toValue: 1,
        stiffness: 420,
        damping: 22,
        mass: 0.7,
        useNativeDriver: true,
      }).start();
    } else if (!digit) {
      popAnim.setValue(0);
    }
    prevDigit.current = digit;
  }, [digit, popAnim]);

  useEffect(() => {
    Animated.spring(focusAnim, {
      toValue: active || verifying ? 1 : 0,
      stiffness: 320,
      damping: 24,
      useNativeDriver: true,
    }).start();
  }, [active, verifying, focusAnim]);

  useEffect(() => {
    if (!active || filled || verifying) {
      caretAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(caretAnim, {
          toValue: 1,
          duration: 460,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(caretAnim, {
          toValue: 0.12,
          duration: 460,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [active, filled, verifying, caretAnim]);

  const slotScale = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, verifying ? 1.035 : 1.025],
  });

  const digitScale = popAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.68, 1],
  });

  const borderColor = isError
    ? 'rgba(255, 69, 58, 0.85)'
    : verifying
    ? 'rgba(56, 189, 248, 0.92)'
    : active
    ? 'rgba(59, 130, 246, 0.90)'
    : filled
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(255, 255, 255, 0.10)';

  const bgColor = isError
    ? 'rgba(255, 69, 58, 0.08)'
    : verifying
    ? 'rgba(56, 189, 248, 0.11)'
    : active
    ? 'rgba(59, 130, 246, 0.09)'
    : filled
    ? 'rgba(255, 255, 255, 0.05)'
    : 'rgba(255, 255, 255, 0.025)';

  return (
    <Animated.View
      style={[
        styles.slotBox,
        {
          borderColor,
          backgroundColor: bgColor,
          transform: [{ scale: slotScale }],
        },
      ]}
    >
      {filled ? (
        <Animated.Text
          style={[
            styles.slotDigit,
            typography.tabular,
            {
              opacity: popAnim,
              transform: [{ scale: digitScale }],
            },
          ]}
        >
          {digit}
        </Animated.Text>
      ) : active && !verifying ? (
        <Animated.View style={[styles.caret, { opacity: caretAnim }]} />
      ) : null}
    </Animated.View>
  );
};

export const OtpVerificationCard: React.FC<OtpVerificationCardProps> = ({
  value,
  onChange,
  onComplete,
  status,
  title = 'Verify your email',
  subtitle,
  error,
  cooldown = 0,
  onResend,
  sandboxOtp,
  length = 6,
}) => {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const autoSubmittedRef = useRef<string | null>(null);

  // Seamless presence & spring transitions: active slots <-> Verified green check
  const entryOpacity = useRef(new Animated.Value(1)).current;
  const entryScale = useRef(new Animated.Value(1)).current;
  const entryY = useRef(new Animated.Value(0)).current;

  const successOpacity = useRef(new Animated.Value(0)).current;
  const successScale = useRef(new Animated.Value(0.8)).current;
  const badgeScale = useRef(new Animated.Value(0.45)).current;
  const checkProgress = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.55)).current;
  const shakeX = useRef(new Animated.Value(0)).current;

  const isSuccess = status === 'success';
  const isVerifying = status === 'verifying';
  const isError = status === 'error' || Boolean(error);

  // Smooth breathing ambient bloom (never clipped to a box)
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: isSuccess ? 0.95 : isVerifying ? 0.92 : 0.62,
          duration: isVerifying ? 680 : 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(glowPulse, {
          toValue: isSuccess ? 0.68 : isVerifying ? 0.48 : 0.34,
          duration: isVerifying ? 680 : 2100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isSuccess, isVerifying, glowPulse]);

  // Crisp spring shake on invalid OTP
  useEffect(() => {
    if (status !== 'error') return;
    autoSubmittedRef.current = null;
    shakeX.setValue(0);
    Animated.sequence([
      Animated.timing(shakeX, { toValue: -10, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -7, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: 7, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeX, { toValue: -3, duration: 45, useNativeDriver: true }),
      Animated.spring(shakeX, {
        toValue: 0,
        stiffness: 420,
        damping: 18,
        useNativeDriver: true,
      }),
    ]).start();
  }, [status, error, shakeX]);

  // Spring morph into Apple-green "Verified successfully" state
  useEffect(() => {
    if (isSuccess) {
      checkProgress.setValue(0);
      badgeScale.setValue(0.45);
      Animated.parallel([
        Animated.timing(entryOpacity, {
          toValue: 0,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(entryScale, {
          toValue: 0.92,
          stiffness: 280,
          damping: 26,
          useNativeDriver: true,
        }),
        Animated.timing(entryY, {
          toValue: -10,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(successOpacity, {
          toValue: 1,
          duration: 260,
          delay: 100,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(successScale, {
          toValue: 1,
          stiffness: 250,
          damping: 20,
          delay: 90,
          useNativeDriver: true,
        }),
        Animated.spring(badgeScale, {
          toValue: 1,
          stiffness: 260,
          damping: 16,
          delay: 130,
          useNativeDriver: true,
        }),
        Animated.timing(checkProgress, {
          toValue: 1,
          duration: 420,
          delay: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start();
    } else {
      entryOpacity.setValue(1);
      entryScale.setValue(1);
      entryY.setValue(0);
      successOpacity.setValue(0);
      successScale.setValue(0.8);
      badgeScale.setValue(0.45);
      checkProgress.setValue(0);
    }
  }, [
    isSuccess,
    entryOpacity,
    entryScale,
    entryY,
    successOpacity,
    successScale,
    badgeScale,
    checkProgress,
  ]);

  const handleChangeText = (raw: string) => {
    if (isVerifying || isSuccess) return;
    const clean = extractOtpDigits(raw, length);
    onChange(clean);
    if (clean.length < length) {
      autoSubmittedRef.current = null;
    } else if (autoSubmittedRef.current !== clean) {
      autoSubmittedRef.current = clean;
      onComplete(clean);
    }
  };

  const focusIndex = Math.min(value.length, length - 1);
  const checkStrokeDashoffset = checkProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [44, 0],
  });

  // Color progression: Blue (entry/verifying) -> Green (verified), Red on error
  const ambientCore = isSuccess
    ? '#30D158'
    : isError
    ? '#FF453A'
    : '#3B82F6';
  const ambientOuter = isSuccess
    ? '#166534'
    : isError
    ? '#7F1D1D'
    : '#1D4ED8';
  const highlightBar = isSuccess
    ? '#4ADE80'
    : isError
    ? '#F87171'
    : '#38BDF8';

  return (
    <View style={styles.root}>
      {/* Wide, completely feathered radial bloom (zero boxy clipping!) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ambientBloom,
          { opacity: glowPulse },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid meet">
          <Defs>
            <RadialGradient id="otpAmbientBloom" cx="50%" cy="54%" rx="44%" ry="42%">
              <Stop offset="0%" stopColor={ambientCore} stopOpacity="0.30" />
              <Stop offset="48%" stopColor={ambientOuter} stopOpacity="0.12" />
              <Stop offset="82%" stopColor="#000000" stopOpacity="0" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={400} height={280} fill="url(#otpAmbientBloom)" />
        </Svg>
      </Animated.View>

      {/* STATE 1: Borderless minimalist 6-slot OTP entry (sits natively in the screen UI) */}
      <Animated.View
        pointerEvents={isSuccess ? 'none' : 'auto'}
        style={[
          styles.stateWrap,
          {
            opacity: entryOpacity,
            transform: [{ scale: entryScale }, { translateY: entryY }],
          },
        ]}
      >
        <View style={styles.headerBlock}>
          <Text style={styles.heading}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>

        {sandboxOtp ? (
          <View style={styles.sandboxPill}>
            <Text style={styles.sandboxLbl}>Sandbox OTP</Text>
            <Text style={[styles.sandboxCode, typography.tabular]}>
              {sandboxOtp}
            </Text>
          </View>
        ) : null}

        {/* Spacious 6 individual rounded digit slots + single hidden autofill input */}
        <Animated.View
          style={[
            styles.slotsOuter,
            { transform: [{ translateX: shakeX }] },
          ]}
        >
          <Pressable
            onPress={() => inputRef.current?.focus()}
            style={styles.slotsRow}
            accessibilityLabel="Enter 6-digit verification code"
          >
            {Array.from({ length }).map((_, idx) => {
              const digit = value[idx] || '';
              const active = !isSuccess && idx === focusIndex && !isVerifying;
              return (
                <DigitSlot
                  key={idx}
                  digit={digit}
                  filled={digit.length > 0}
                  active={active}
                  verifying={isVerifying}
                  isError={isError}
                />
              );
            })}
          </Pressable>

          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={handleChangeText}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            importantForAutofill="yes"
            autoFocus={!isSuccess}
            maxLength={32}
            editable={!isVerifying && !isSuccess}
            caretHidden
            style={styles.hiddenInput}
          />
        </Animated.View>

        {/* Subtle glowing accent hairline beneath slots */}
        <View pointerEvents="none" style={styles.underlineWrap}>
          <Svg width="100%" height="100%" viewBox="0 0 280 2" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="otpUnderlineGrad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={highlightBar} stopOpacity="0" />
                <Stop offset="50%" stopColor={highlightBar} stopOpacity={isVerifying ? '0.85' : '0.42'} />
                <Stop offset="100%" stopColor={highlightBar} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={280} height={2} fill="url(#otpUnderlineGrad)" />
          </Svg>
        </View>

        {error ? (
          <View style={styles.errorRow}>
            <Feather name="alert-circle" size={13} color="#FCA5A5" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : isVerifying ? (
          <Text style={styles.verifyingText}>Verifying…</Text>
        ) : null}

        {!isVerifying && !isSuccess ? (
          <TouchableOpacity
            onPress={openMailApp}
            activeOpacity={0.76}
            style={styles.openMailBtn}
            accessibilityLabel="Open email app"
          >
            <Feather name="mail" size={14} color="#7DD3FC" />
            <Text style={styles.openMailText}>Open Mail</Text>
            <Feather
              name="arrow-up-right"
              size={13}
              color="rgba(235, 235, 245, 0.45)"
            />
          </TouchableOpacity>
        ) : null}

        {onResend ? (
          <View style={styles.resendRow}>
            <Text style={styles.resendPrompt}>Didn’t receive it?</Text>
            <TouchableOpacity
              disabled={cooldown > 0 || isVerifying}
              onPress={onResend}
              hitSlop={8}
            >
              <Text
                style={[
                  styles.resendBtnText,
                  (cooldown > 0 || isVerifying) && styles.resendBtnDisabled,
                ]}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </Animated.View>

      {/* STATE 2: Smooth Apple-Green "Verified successfully" Morph */}
      <Animated.View
        pointerEvents={isSuccess ? 'auto' : 'none'}
        style={[
          styles.successOverlay,
          {
            opacity: successOpacity,
            transform: [{ scale: successScale }],
          },
        ]}
      >
        <Text style={styles.successTitle}>Verified successfully</Text>

        <Animated.View
          style={[
            styles.checkBadgeWrap,
            { transform: [{ scale: badgeScale }] },
          ]}
        >
          {/* Wide feathered green circular glow (never clipped!) */}
          <View style={styles.checkHalo} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 220 220">
              <Defs>
                <RadialGradient id="verifiedGreenHalo" cx="50%" cy="50%" rx="46%" ry="46%">
                  <Stop offset="0%" stopColor="#4ADE80" stopOpacity="0.58" />
                  <Stop offset="42%" stopColor="#30D158" stopOpacity="0.24" />
                  <Stop offset="78%" stopColor="#000000" stopOpacity="0" />
                  <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={220} height={220} fill="url(#verifiedGreenHalo)" />
            </Svg>
          </View>

          <View style={styles.checkSquare}>
            <Svg width={36} height={36} viewBox="0 0 36 36" fill="none">
              <AnimatedPath
                d="M9 18.8L15.2 25L27 12"
                stroke="#FFFFFF"
                strokeWidth={3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="44"
                strokeDashoffset={checkStrokeDashoffset}
              />
            </Svg>
          </View>
        </Animated.View>

        <View pointerEvents="none" style={styles.successBottomBar}>
          <Svg width="100%" height="100%" viewBox="0 0 220 2" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="verifiedBottomGrad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor="#30D158" stopOpacity="0" />
                <Stop offset="50%" stopColor="#4ADE80" stopOpacity="0.95" />
                <Stop offset="100%" stopColor="#30D158" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={220} height={2} fill="url(#verifiedBottomGrad)" />
          </Svg>
        </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    position: 'relative',
    paddingVertical: 14,
    minHeight: 224,
    justifyContent: 'center',
    overflow: 'visible',
  },
  ambientBloom: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    left: -32,
    right: -32,
  },
  stateWrap: {
    gap: 20,
  },
  headerBlock: {
    alignItems: 'center',
    gap: 6,
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: '#F8FAFC',
    letterSpacing: -0.7,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    color: 'rgba(235, 235, 245, 0.56)',
    textAlign: 'center',
    lineHeight: 19,
  },
  sandboxPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  sandboxLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: '#93C5FD',
  },
  sandboxCode: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  slotsOuter: {
    position: 'relative',
    justifyContent: 'center',
    paddingTop: 4,
  },
  slotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  slotBox: {
    flex: 1,
    height: 58,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotDigit: {
    fontSize: 23,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  caret: {
    width: 2,
    height: 22,
    borderRadius: 1,
    backgroundColor: '#38BDF8',
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.01,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 18,
  },
  underlineWrap: {
    height: 2,
    marginHorizontal: 12,
    marginTop: -6,
  },
  verifyingText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#7DD3FC',
    textAlign: 'center',
    marginTop: -6,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: -6,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#FCA5A5',
  },
  openMailBtn: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 42,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(56, 189, 248, 0.34)',
  },
  openMailText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#E0F2FE',
    letterSpacing: -0.1,
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  resendPrompt: {
    fontSize: 13,
    color: 'rgba(235, 235, 245, 0.44)',
  },
  resendBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#38BDF8',
  },
  resendBtnDisabled: {
    color: 'rgba(235, 235, 245, 0.34)',
  },
  successOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  successTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  checkBadgeWrap: {
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  checkHalo: {
    position: 'absolute',
    width: 220,
    height: 220,
  },
  checkSquare: {
    width: 74,
    height: 74,
    borderRadius: 22,
    backgroundColor: 'rgba(48, 209, 88, 0.22)',
    borderWidth: 2,
    borderColor: '#4ADE80',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successBottomBar: {
    width: 180,
    height: 2,
    marginTop: 4,
  },
});
