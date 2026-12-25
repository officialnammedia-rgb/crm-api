import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

/**
 * Pure crisp SVG vector hero artwork for the Get Started onboarding screen:
 * - Tilted overlapping sapphire-blue / electric-cyan / indigo glass billing cards
 * - Fiber-optic network wave lines & minimal Apple-green paid tick badge
 * - Subtle concentric orbital arc & gentle floating motion (60fps native driver)
 * Zero raster artifacts, zero garbled text, zero external native deps!
 */
export const OnboardingHeroArt: React.FC = () => {
  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loopA = Animated.loop(
      Animated.sequence([
        Animated.timing(floatA, {
          toValue: -7,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatA, {
          toValue: 5,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const loopB = Animated.loop(
      Animated.sequence([
        Animated.timing(floatB, {
          toValue: 6,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatB, {
          toValue: -6,
          duration: 3200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loopA.start();
    loopB.start();
    return () => {
      loopA.stop();
      loopB.stop();
    };
  }, []);

  return (
    <View style={styles.container}>
      {/* Background orbital ring & subtle ambient glints */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 360 320"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <RadialGradient id="heroHalo" cx="50%" cy="50%" rx="48%" ry="46%">
            <Stop offset="0%" stopColor="#2563EB" stopOpacity="0.42" />
            <Stop offset="52%" stopColor="#0EA5E9" stopOpacity="0.14" />
            <Stop offset="100%" stopColor="#060811" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={360} height={320} fill="url(#heroHalo)" />
        {/* Thin orbital ellipse */}
        <Ellipse
          cx={180}
          cy={162}
          rx={144}
          ry={74}
          fill="none"
          stroke="rgba(147, 197, 253, 0.22)"
          strokeWidth={1}
          transform="rotate(-14 180 162)"
        />
        <Ellipse
          cx={180}
          cy={162}
          rx={118}
          ry={56}
          fill="none"
          stroke="rgba(224, 122, 178, 0.14)"
          strokeWidth={0.8}
          strokeDasharray="4 6"
          transform="rotate(12 180 162)"
        />

        {/* Restrained tiny 4-point diamond glints */}
        <Path
          d="M 52 84 L 54.2 90 L 60 92 L 54.2 94 L 52 100 L 49.8 94 L 44 92 L 49.8 90 Z"
          fill="#93C5FD"
          fillOpacity={0.75}
        />
        <Path
          d="M 308 72 L 311 80 L 319 83 L 311 86 L 308 94 L 305 86 L 297 83 L 305 80 Z"
          fill="#F4A2D0"
          fillOpacity={0.68}
        />
        <Path
          d="M 294 242 L 295.8 247 L 301 249 L 295.8 251 L 294 256 L 292.2 251 L 287 249 L 292.2 247 Z"
          fill="#38BDF8"
          fillOpacity={0.72}
        />
        <Circle cx={74} cy={236} r={2.5} fill="#38BDF8" fillOpacity={0.65} />
        <Circle cx={256} cy={46} r={2} fill="#FFFFFF" fillOpacity={0.55} />
      </Svg>

      {/* Back tilted glass card (Deep Cobalt / Indigo fiber collector card) */}
      <Animated.View
        style={[
          styles.cardBack,
          {
            transform: [
              { translateY: floatB },
              { rotate: '-13deg' },
            ],
          },
        ]}
      >
        <Svg width={206} height={134} viewBox="0 0 206 134">
          <Defs>
            <LinearGradient id="backCardGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#1D4ED8" />
              <Stop offset="55%" stopColor="#1E293B" />
              <Stop offset="100%" stopColor="#0F172A" />
            </LinearGradient>
            <LinearGradient id="backWave" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.15" />
              <Stop offset="100%" stopColor="#60A5FA" stopOpacity="0.65" />
            </LinearGradient>
          </Defs>
          <Rect
            x={1}
            y={1}
            width={204}
            height={132}
            rx={18}
            fill="url(#backCardGrad)"
            stroke="rgba(147, 197, 253, 0.34)"
            strokeWidth={1.2}
          />
          {/* Subtle fiber ribbon wave */}
          <Path
            d="M 10 92 C 58 64, 114 118, 196 58"
            fill="none"
            stroke="url(#backWave)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <Path
            d="M 10 108 C 68 82, 128 128, 196 78"
            fill="none"
            stroke="rgba(56, 189, 248, 0.22)"
            strokeWidth={1.4}
            strokeLinecap="round"
          />
          {/* Minimal sleek smart-node chip */}
          <Rect
            x={22}
            y={24}
            width={28}
            height={22}
            rx={5}
            fill="rgba(255,255,255,0.16)"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={0.9}
          />
          {/* Signal arcs */}
          <G stroke="rgba(255,255,255,0.62)" strokeWidth={1.6} fill="none" strokeLinecap="round">
            <Path d="M 164 38 A 9 9 0 0 1 176 38" />
            <Path d="M 160 32 A 15 15 0 0 1 180 32" />
            <Circle cx={170} cy={43} r={2} fill="#38BDF8" stroke="none" />
          </G>
          {/* Abstract minimalist bar lines (no garbled text!) */}
          <Rect x={22} y={76} width={76} height={6} rx={3} fill="rgba(255,255,255,0.34)" />
          <Rect x={22} y={90} width={48} height={5} rx={2.5} fill="rgba(147,197,253,0.28)" />
        </Svg>
      </Animated.View>

      {/* Front tilted luminous glass card (Sapphire -> Cyan -> Orchid signature card) */}
      <Animated.View
        style={[
          styles.cardFront,
          {
            transform: [
              { translateY: floatA },
              { rotate: '9deg' },
            ],
          },
        ]}
      >
        <Svg width={222} height={144} viewBox="0 0 222 144">
          <Defs>
            <LinearGradient id="frontCardGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor="#2563EB" />
              <Stop offset="48%" stopColor="#0EA5E9" />
              <Stop offset="100%" stopColor="#7C3AED" />
            </LinearGradient>
            <RadialGradient id="orchidCorner" cx="92%" cy="94%" rx="68%" ry="68%">
              <Stop offset="0%" stopColor="#E07AB2" stopOpacity="0.68" />
              <Stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
            </RadialGradient>
            <LinearGradient id="silkCurve" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
              <Stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.55" />
            </LinearGradient>
            <LinearGradient id="silkFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </LinearGradient>
          </Defs>

          {/* Outer luminous glass card */}
          <Rect
            x={1}
            y={1}
            width={220}
            height={142}
            rx={20}
            fill="url(#frontCardGrad)"
          />
          <Rect x={1} y={1} width={220} height={142} rx={20} fill="url(#orchidCorner)" />
          <Rect
            x={1}
            y={1}
            width={220}
            height={142}
            rx={20}
            fill="none"
            stroke="rgba(255, 255, 255, 0.42)"
            strokeWidth={1.2}
          />

          {/* Glass specular reflection ribbon */}
          <Path
            d="M 18 1 Q 108 58 221 26 L 221 1 Z"
            fill="rgba(255,255,255,0.12)"
          />

          {/* Stylized Next 19 fiber-route mini mark */}
          <Path
            d="M 24 44 L 35 23 C 38 18 45 18 48 23 L 58 40"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={4}
            strokeLinecap="round"
            opacity={0.95}
          />
          <Path
            d="M 42 30 L 52 47 C 55 52 62 52 65 47 L 75 26"
            fill="none"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth={4}
            strokeLinecap="round"
          />
          <Circle cx={24} cy={44} r={3.5} fill="#FFFFFF" />
          <Circle cx={75} cy={26} r={3.5} fill="#FDBA74" />

          {/* Crisp Apple-green circular Paid Checkmark badge */}
          <Circle cx={186} cy={34} r={14} fill="rgba(48, 209, 88, 0.24)" />
          <Circle cx={186} cy={34} r={10} fill="#30D158" />
          <Path
            d="M 181.5 34.2 L 184.7 37.4 L 190.8 31.0"
            fill="none"
            stroke="#06210D"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Flowing revenue spline graph inside card */}
          <Path
            d="M 18 118 C 56 112, 82 78, 118 86 C 150 92, 168 62, 204 58 L 204 128 L 18 128 Z"
            fill="url(#silkFill)"
          />
          <Path
            d="M 18 118 C 56 112, 82 78, 118 86 C 150 92, 168 62, 204 58"
            fill="none"
            stroke="url(#silkCurve)"
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <Circle cx={204} cy={58} r={6} fill="#FFFFFF" fillOpacity={0.28} />
          <Circle cx={204} cy={58} r={3} fill="#FFFFFF" />

          {/* Minimal sleek metric lines */}
          <Rect x={24} y={68} width={64} height={7} rx={3.5} fill="rgba(255,255,255,0.72)" />
          <Rect x={24} y={82} width={40} height={5} rx={2.5} fill="rgba(255,255,255,0.38)" />
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 310,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cardBack: {
    position: 'absolute',
    left: '10%',
    top: 46,
    shadowColor: '#1D4ED8',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 10,
  },
  cardFront: {
    position: 'absolute',
    right: '8%',
    top: 104,
    shadowColor: '#0EA5E9',
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.48,
    shadowRadius: 34,
    elevation: 14,
  },
});
