import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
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

const DigitSlot: React.FC<{
  digit: string;
  active: boolean;
  filled: boolean;
  nearActive: boolean;
  verifying: boolean;
  isError: boolean;
  index: number;
}> = ({ digit, active, filled, nearActive, verifying, isError, index }) => {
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
      toValue: active || verifying ? 1 : nearActive ? 0.45 : 0,
      stiffness: 320,
      damping: 24,
      useNativeDriver: true,
    }).start();
  }, [active, nearActive, verifying, focusAnim]);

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
    outputRange: [1, verifying ? 1.04 : 1.03],
  });

  const digitScale = popAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.65, 1],
  });

  const glowColor = isError
    ? '#EF4444'
    : verifying
    ? '#F97316'
    : active
    ? '#FB923C'
    : '#EA580C';

  const borderColor = isError
    ? 'rgba(239, 68, 68, 0.85)'
    : verifying
    ? 'rgba(249, 115, 22, 0.90)'
    : active
    ? 'rgba(251, 146, 60, 0.88)'
    : nearActive
    ? 'rgba(234, 88, 12, 0.38)'
    : filled
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(255, 255, 255, 0.09)';

  return (
    <Animated.View
      style={[
        styles.slotWrap,
        {
          transform: [{ scale: slotScale }],
        },
      ]}
    >
      {/* Feathered warm ember glow halo behind active / verifying slot */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.slotGlowHalo,
          {
            opacity: focusAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, verifying ? 0.95 : 0.72],
            }),
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 80 96" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id={`slotGlow_${index}`} cx="50%" cy="68%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor={glowColor} stopOpacity="0.65" />
              <Stop offset="55%" stopColor={glowColor} stopOpacity="0.22" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={80} height={96} fill={`url(#slotGlow_${index})`} />
        </Svg>
      </Animated.View>

      {/* Rounded glass slot */}
      <View
        style={[
          styles.slotBox,
          {
            borderColor,
            backgroundColor: verifying
              ? 'rgba(249, 115, 22, 0.09)'
              : active
              ? 'rgba(249, 115, 22, 0.06)'
              : filled
              ? 'rgba(255, 255, 255, 0.045)'
              : 'rgba(255, 255, 255, 0.025)',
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
      </View>
    </Animated.View>
  );
};

export const OtpVerificationCard: React.FC<OtpVerificationCardProps> = ({
  value,
  onChange,
  onComplete,
  status,
  title = "Let's verify your email",
  subtitle,
  error,
  cooldown = 0,
  onResend,
  sandboxOtp,
  length = 6,
}) => {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const autoSubmittedRef = useRef<string | null>(null);

  // Presence & spring transitions between OTP card <-> Verified card
  const entryOpacity = useRef(new Animated.Value(1)).current;
  const entryScale = useRef(new Animated.Value(1)).current;
  const entryY = useRef(new Animated.Value(0)).current;

  const successOpacity = useRef(new Animated.Value(0)).current;
  const successScale = useRef(new Animated.Value(0.78)).current;
  const badgeScale = useRef(new Animated.Value(0.45)).current;
  const checkProgress = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.55)).current;
  const shakeX = useRef(new Animated.Value(0)).current;

  const isSuccess = status === 'success';
  const isVerifying = status === 'verifying';
  const isError = status === 'error' || Boolean(error);

  // Ambient warm glow breathing when verifying or idle
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: isSuccess ? 1 : isVerifying ? 0.96 : 0.7,
          duration: isVerifying ? 650 : 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(glowPulse, {
          toValue: isSuccess ? 0.8 : isVerifying ? 0.55 : 0.38,
          duration: isVerifying ? 650 : 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isSuccess, isVerifying, glowPulse]);

  // Error spring shake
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

  // Smooth spring morph into "Verified successfully" card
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
          toValue: 0.9,
          stiffness: 280,
          damping: 26,
          useNativeDriver: true,
        }),
        Animated.timing(entryY, {
          toValue: -12,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(successOpacity, {
          toValue: 1,
          duration: 280,
          delay: 110,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(successScale, {
          toValue: 1,
          stiffness: 250,
          damping: 20,
          delay: 100,
          useNativeDriver: true,
        }),
        Animated.spring(badgeScale, {
          toValue: 1,
          stiffness: 260,
          damping: 16,
          delay: 140,
          useNativeDriver: true,
        }),
        Animated.timing(checkProgress, {
          toValue: 1,
          duration: 420,
          delay: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false, // strokeDashoffset requires JS driver
        }),
      ]).start();
    } else {
      entryOpacity.setValue(1);
      entryScale.setValue(1);
      entryY.setValue(0);
      successOpacity.setValue(0);
      successScale.setValue(0.78);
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

  const ambientColor = isError && !isSuccess ? '#EF4444' : '#EA580C';

  return (
    <View
      style={[
        styles.card,
        Platform.OS === 'web'
          ? ({ backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as any)
          : null,
      ]}
    >
      {/* Warm ambient radial glow inside dark glass card */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ambientGlow,
          {
            opacity: isSuccess
              ? 1
              : isVerifying
              ? glowPulse
              : glowPulse.interpolate({
                  inputRange: [0.38, 0.7],
                  outputRange: [0.28, 0.52],
                }),
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 360 280" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="cardWarmGlow" cx="50%" cy="78%" rx="58%" ry="60%">
              <Stop offset="0%" stopColor={ambientColor} stopOpacity="0.46" />
              <Stop offset="48%" stopColor="#9A3412" stopOpacity="0.20" />
              <Stop offset="100%" stopColor="#0D0D11" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={360} height={280} fill="url(#cardWarmGlow)" />
        </Svg>
      </Animated.View>

      {/* Warm bottom highlight rim line */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.bottomGlowBar,
          {
            opacity: isSuccess ? 0.95 : isVerifying ? 0.85 : 0.4,
          },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 300 4" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="bottomBarGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={ambientColor} stopOpacity="0" />
              <Stop offset="50%" stopColor="#FB923C" stopOpacity="1" />
              <Stop offset="100%" stopColor={ambientColor} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={300} height={4} fill="url(#bottomBarGrad)" />
        </Svg>
      </Animated.View>

      {/* STATE 1: Active OTP Input Card */}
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

        {/* 6 Individual Glowing Digit Slots + Single Hidden Autofill Input */}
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
              const nearActive =
                !isSuccess &&
                !isVerifying &&
                idx === focusIndex + 1 &&
                value.length > 0;
              return (
                <DigitSlot
                  key={idx}
                  index={idx}
                  digit={digit}
                  filled={digit.length > 0}
                  active={active}
                  nearActive={nearActive}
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

        {error ? (
          <View style={styles.errorRow}>
            <Feather name="alert-circle" size={13} color="#FCA5A5" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : (
          <Text style={styles.helperText}>
            {isVerifying
              ? 'Verifying your code…'
              : 'Tap the keyboard suggestion or paste — verifies automatically'}
          </Text>
        )}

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

      {/* STATE 2: Smooth "Verified successfully" Morph Card */}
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
          {/* Layered warm ember halo behind the glowing rounded square */}
          <View style={styles.checkHalo} pointerEvents="none">
            <Svg width="100%" height="100%" viewBox="0 0 180 180">
              <Defs>
                <RadialGradient id="verifiedHalo" cx="50%" cy="50%" rx="50%" ry="50%">
                  <Stop offset="0%" stopColor="#FB923C" stopOpacity="0.65" />
                  <Stop offset="45%" stopColor="#EA580C" stopOpacity="0.32" />
                  <Stop offset="100%" stopColor="#0D0D11" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={180} height={180} fill="url(#verifiedHalo)" />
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

        <Text style={styles.successSub}>Opening your workspace…</Text>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderRadius: 24,
    backgroundColor: 'rgba(18, 17, 22, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 22,
    overflow: 'hidden',
    minHeight: 238,
    justifyContent: 'center',
  },
  ambientGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  bottomGlowBar: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 0,
    height: 3,
  },
  stateWrap: {
    gap: 14,
  },
  headerBlock: {
    alignItems: 'center',
    gap: 4,
  },
  heading: {
    fontSize: 19,
    fontWeight: '700',
    color: '#F8FAFC',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12.5,
    color: 'rgba(235, 235, 245, 0.60)',
    textAlign: 'center',
  },
  sandboxPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(249, 115, 22, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.35)',
  },
  sandboxLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FDBA74',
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
  },
  slotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 7,
  },
  slotWrap: {
    flex: 1,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotGlowHalo: {
    position: 'absolute',
    top: -10,
    bottom: -14,
    left: -8,
    right: -8,
  },
  slotBox: {
    width: '100%',
    height: 54,
    borderRadius: 14,
    borderWidth: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotDigit: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  caret: {
    width: 2,
    height: 22,
    borderRadius: 1,
    backgroundColor: '#FB923C',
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
  helperText: {
    fontSize: 11.5,
    color: 'rgba(235, 235, 245, 0.48)',
    textAlign: 'center',
    lineHeight: 16,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FCA5A5',
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  resendPrompt: {
    fontSize: 12,
    color: 'rgba(235, 235, 245, 0.46)',
  },
  resendBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FB923C',
  },
  resendBtnDisabled: {
    color: 'rgba(235, 235, 245, 0.36)',
  },
  successOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: 20,
  },
  successTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  checkBadgeWrap: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  checkHalo: {
    position: 'absolute',
    width: 170,
    height: 170,
  },
  checkSquare: {
    width: 74,
    height: 74,
    borderRadius: 22,
    backgroundColor: 'rgba(234, 88, 12, 0.24)',
    borderWidth: 2,
    borderColor: '#FB923C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successSub: {
    fontSize: 12.5,
    color: 'rgba(235, 235, 245, 0.56)',
    textAlign: 'center',
  },
});
