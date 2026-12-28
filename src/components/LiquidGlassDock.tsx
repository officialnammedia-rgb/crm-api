import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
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
import { hapticLight } from '../utils/haptics';

export interface GlassDockTab<T extends string = string> {
  key: T;
  label: string;
  icon: keyof typeof Feather.glyphMap;
}

interface LiquidGlassDockProps<T extends string> {
  tabs: GlassDockTab<T>[];
  activeKey: T;
  isDark: boolean;
  bottomInset: number;
  onSelect: (key: T) => void;
}

const DOCK_HEIGHT = 64;
const RAIL_PAD_X = 6;
const LENS_HEIGHT = 52;
const LENS_TOP = (DOCK_HEIGHT - LENS_HEIGHT) / 2;

/**
 * Ambient scroll-edge fade band placed beneath the floating Liquid Glass dock
 * so scrolling rows dissolve smoothly under the capsule (Apple Layout HIG).
 */
export const ScrollEdgeGlassFade: React.FC<{
  isDark: boolean;
  height: number;
}> = ({ isDark, height }) => (
  <View
    pointerEvents="none"
    style={[styles.scrollFade, { height }]}
  >
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="scrollEdgeFade" x1="0" y1="0" x2="0" y2="1">
          <Stop
            offset="0%"
            stopColor={isDark ? '#000000' : '#F2F2F7'}
            stopOpacity="0"
          />
          <Stop
            offset="48%"
            stopColor={isDark ? '#000000' : '#F2F2F7'}
            stopOpacity={isDark ? '0.45' : '0.42'}
          />
          <Stop
            offset="100%"
            stopColor={isDark ? '#000000' : '#F2F2F7'}
            stopOpacity={isDark ? '0.88' : '0.84'}
          />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={100} height={100} fill="url(#scrollEdgeFade)" />
    </Svg>
  </View>
);

/**
 * Apple iOS 26 / macOS 26 inspired Liquid Glass Floating Capsule Dock.
 *
 * - Curved optical refraction & 1px inner specular rim highlights (SVG)
 * - Subtle chromatic edge dispersion (cool cyan-sapphire / soft opal edges)
 * - High-clarity CSS backdrop-filter on web + translucent optical layering on mobile
 * - Fluid spring physics: tap swells the droplet, horizontal drag morphs/stretches it
 *   across tabs with real-time velocity stretch and light haptic ticks
 * - Honors Reduce Motion & Reduce Transparency accessibility settings
 */
export function LiquidGlassDock<T extends string>({
  tabs,
  activeKey,
  isDark,
  bottomInset,
  onSelect,
}: LiquidGlassDockProps<T>) {
  const [railWidth, setRailWidth] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const railRef = useRef<React.ComponentRef<typeof View>>(null);
  const railLeftRef = useRef(0);
  const draggingRef = useRef(false);
  const lastTickIdxRef = useRef(-1);

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeKey)
  );
  const innerWidth = Math.max(0, railWidth - RAIL_PAD_X * 2);
  const slotWidth = tabs.length > 0 ? innerWidth / tabs.length : 0;

  // Fluid physics animated values (all native-driver compatible!)
  const lensX = useRef(new Animated.Value(0)).current;
  const lensScaleX = useRef(new Animated.Value(1)).current;
  const lensScaleY = useRef(new Animated.Value(1)).current;
  const railScale = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0)).current;
  const hasMeasuredRef = useRef(false);

  // Sync accessibility preferences
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => setReduceMotion(Boolean(v)))
      .catch(() => {});
    AccessibilityInfo.isReduceTransparencyEnabled?.()
      .then((v) => setReduceTransparency(Boolean(v)))
      .catch(() => {});

    const mSub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (v) => setReduceMotion(Boolean(v))
    );
    const tSub = AccessibilityInfo.addEventListener?.(
      'reduceTransparencyChanged',
      (v) => setReduceTransparency(Boolean(v))
    );
    return () => {
      mSub?.remove?.();
      tSub?.remove?.();
    };
  }, []);

  const animateToSlot = (index: number, instant = false) => {
    if (slotWidth <= 0) return;
    const targetX = index * slotWidth;
    if (instant || reduceMotion) {
      lensX.setValue(targetX);
      return;
    }
    Animated.spring(lensX, {
      toValue: targetX,
      stiffness: 290,
      damping: 22,
      mass: 0.82,
      useNativeDriver: true,
    }).start();
  };

  useEffect(() => {
    if (slotWidth <= 0) return;
    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      animateToSlot(activeIndex, true);
    } else if (!draggingRef.current) {
      animateToSlot(activeIndex, false);
    }
  }, [activeIndex, slotWidth]);

  const swell = (active: boolean, stretchAmount = 0) => {
    if (reduceMotion) {
      lensScaleX.setValue(1);
      lensScaleY.setValue(1);
      railScale.setValue(1);
      glowOpacity.setValue(active ? 1 : 0);
      return;
    }
    if (active) {
      Animated.parallel([
        Animated.spring(lensScaleX, {
          toValue: 1.08 + stretchAmount,
          stiffness: 420,
          damping: 20,
          useNativeDriver: true,
        }),
        Animated.spring(lensScaleY, {
          toValue: 1.15,
          stiffness: 420,
          damping: 19,
          useNativeDriver: true,
        }),
        Animated.spring(railScale, {
          toValue: 1.028,
          stiffness: 380,
          damping: 24,
          useNativeDriver: true,
        }),
        Animated.timing(glowOpacity, {
          toValue: 1,
          duration: 140,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.spring(lensScaleX, {
          toValue: 1,
          stiffness: 280,
          damping: 20,
          useNativeDriver: true,
        }),
        Animated.spring(lensScaleY, {
          toValue: 1,
          stiffness: 280,
          damping: 20,
          useNativeDriver: true,
        }),
        Animated.spring(railScale, {
          toValue: 1,
          stiffness: 280,
          damping: 22,
          useNativeDriver: true,
        }),
        Animated.timing(glowOpacity, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }
  };

  // Refs for latest values inside PanResponder
  const latestRef = useRef({
    slotWidth,
    innerWidth,
    tabs,
    activeIndex,
    onSelect,
    reduceMotion,
  });
  latestRef.current = {
    slotWidth,
    innerWidth,
    tabs,
    activeIndex,
    onSelect,
    reduceMotion,
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 6 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        draggingRef.current = true;
        lastTickIdxRef.current = latestRef.current.activeIndex;
        railRef.current?.measureInWindow((x: number) => {
          railLeftRef.current = x;
        });
        swell(true, 0.03);
      },
      onPanResponderMove: (_, gesture) => {
        const { slotWidth: sw, innerWidth: iw, tabs: list, reduceMotion: rm } =
          latestRef.current;
        if (sw <= 0 || iw <= 0) return;
        const localX = gesture.moveX - railLeftRef.current - RAIL_PAD_X;
        const clampedCenter = Math.max(sw / 2, Math.min(iw - sw / 2, localX));
        const targetX = clampedCenter - sw / 2;
        lensX.setValue(targetX);

        // Velocity-driven liquid droplet stretch
        if (!rm) {
          const speedStretch = Math.min(0.14, Math.abs(gesture.vx) * 0.085);
          lensScaleX.setValue(1.07 + speedStretch);
          lensScaleY.setValue(1.16 - speedStretch * 0.3);
        }

        const idx = Math.max(
          0,
          Math.min(list.length - 1, Math.floor(clampedCenter / sw))
        );
        if (idx !== lastTickIdxRef.current) {
          lastTickIdxRef.current = idx;
          setHoverIndex(idx);
          hapticLight();
        }
      },
      onPanResponderRelease: (_, gesture) => {
        const { slotWidth: sw, innerWidth: iw, tabs: list, onSelect: pick } =
          latestRef.current;
        draggingRef.current = false;
        setHoverIndex(null);
        swell(false);

        if (sw <= 0 || iw <= 0) return;
        const localX = gesture.moveX - railLeftRef.current - RAIL_PAD_X;
        const clampedCenter = Math.max(sw / 2, Math.min(iw - sw / 2, localX));
        const idx = Math.max(
          0,
          Math.min(list.length - 1, Math.floor(clampedCenter / sw))
        );
        animateToSlot(idx, false);
        const chosen = list[idx];
        if (chosen) pick(chosen.key);
      },
      onPanResponderTerminate: () => {
        draggingRef.current = false;
        setHoverIndex(null);
        swell(false);
        animateToSlot(latestRef.current.activeIndex, false);
      },
    })
  ).current;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && w !== railWidth) setRailWidth(w);
    railRef.current?.measureInWindow((x: number) => {
      if (Number.isFinite(x)) railLeftRef.current = x;
    });
  };

  const handleTabPress = (key: T, idx: number) => {
    hapticLight();
    // Subtle quick morph pulse on tap
    if (!reduceMotion) {
      lensScaleX.stopAnimation();
      lensScaleY.stopAnimation();
      Animated.sequence([
        Animated.parallel([
          Animated.timing(lensScaleX, {
            toValue: 1.09,
            duration: 95,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(lensScaleY, {
            toValue: 1.12,
            duration: 95,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(glowOpacity, {
            toValue: 0.85,
            duration: 90,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.spring(lensScaleX, {
            toValue: 1,
            stiffness: 260,
            damping: 18,
            useNativeDriver: true,
          }),
          Animated.spring(lensScaleY, {
            toValue: 1,
            stiffness: 260,
            damping: 18,
            useNativeDriver: true,
          }),
          Animated.timing(glowOpacity, {
            toValue: 0,
            duration: 280,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    }
    animateToSlot(idx, false);
    if (key !== activeKey) onSelect(key);
  };

  const webGlassStyle: any =
    Platform.OS === 'web' && !reduceTransparency
      ? {
          backdropFilter: 'blur(32px) saturate(1.85) brightness(1.06)',
          WebkitBackdropFilter: 'blur(32px) saturate(1.85) brightness(1.06)',
        }
      : {};

  const solidFallback = reduceTransparency
    ? {
        backgroundColor: isDark ? '#1C1C1E' : '#FFFFFF',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: isDark
          ? 'rgba(255,255,255,0.22)'
          : 'rgba(0,0,0,0.14)',
      }
    : {};

  const visualActiveIdx = hoverIndex !== null ? hoverIndex : activeIndex;

  return (
    <View pointerEvents="box-none" style={[styles.anchor, { bottom: bottomInset }]}>
      <Animated.View
        ref={railRef}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
        style={[
          styles.rail,
          webGlassStyle,
          solidFallback,
          {
            shadowColor: '#000000',
            shadowOpacity: isDark ? 0.52 : 0.16,
            shadowRadius: isDark ? 28 : 22,
            shadowOffset: { width: 0, height: isDark ? 14 : 10 },
            elevation: isDark ? 18 : 10,
            transform: [{ scale: railScale }],
          },
        ]}
      >
        {/* === Layer 1: Optical Glass Substrate + Specular & Chromatic Rim === */}
        {!reduceTransparency && railWidth > 0 ? (
          <View style={styles.svgFill} pointerEvents="none">
            <Svg
              width={railWidth}
              height={DOCK_HEIGHT}
              viewBox={`0 0 ${railWidth} ${DOCK_HEIGHT}`}
            >
              <Defs>
                {/* Translucent liquid glass body gradient */}
                <LinearGradient id="glassBody" x1="0" y1="0" x2="0" y2="1">
                  <Stop
                    offset="0%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.20' : '0.86'}
                  />
                  <Stop
                    offset="28%"
                    stopColor={isDark ? '#1E222B' : '#F5F7FC'}
                    stopOpacity={isDark ? '0.62' : '0.62'}
                  />
                  <Stop
                    offset="78%"
                    stopColor={isDark ? '#0E1117' : '#ECEFF6'}
                    stopOpacity={isDark ? '0.72' : '0.58'}
                  />
                  <Stop
                    offset="100%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.14' : '0.82'}
                  />
                </LinearGradient>

                {/* Overhead curved glass cylinder sheen */}
                <LinearGradient id="glassSheen" x1="0" y1="0" x2="0" y2="1">
                  <Stop
                    offset="0%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.26' : '0.68'}
                  />
                  <Stop
                    offset="100%"
                    stopColor="#FFFFFF"
                    stopOpacity="0"
                  />
                </LinearGradient>

                {/* Subtle prismatic chromatic edge refraction border */}
                <LinearGradient id="refractRim" x1="0" y1="0" x2="1" y2="1">
                  <Stop
                    offset="0%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.68' : '1'}
                  />
                  <Stop
                    offset="20%"
                    stopColor={isDark ? '#7DD3FC' : '#38BDF8'}
                    stopOpacity={isDark ? '0.40' : '0.28'}
                  />
                  <Stop
                    offset="49%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.10' : '0.38'}
                  />
                  <Stop
                    offset="78%"
                    stopColor={isDark ? '#C4B5FD' : '#A78BFA'}
                    stopOpacity={isDark ? '0.28' : '0.22'}
                  />
                  <Stop
                    offset="100%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.48' : '0.92'}
                  />
                </LinearGradient>

                {/* Top inner specular rim highlight (crisp 1px arc) */}
                <LinearGradient id="topCaustic" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop
                    offset="18%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.52' : '0.92'}
                  />
                  <Stop
                    offset="50%"
                    stopColor="#E0F2FE"
                    stopOpacity={isDark ? '0.68' : '0.98'}
                  />
                  <Stop
                    offset="82%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.45' : '0.88'}
                  />
                  <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>

                {/* Bottom inner bounce-light rim */}
                <LinearGradient id="bottomCaustic" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop
                    offset="30%"
                    stopColor="#C7D2FE"
                    stopOpacity={isDark ? '0.24' : '0.55'}
                  />
                  <Stop
                    offset="70%"
                    stopColor="#FFFFFF"
                    stopOpacity={isDark ? '0.28' : '0.60'}
                  />
                  <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>

                {/* Soft ambient edge bloom */}
                <RadialGradient id="leftDispersion" cx="8%" cy="30%" rx="30%" ry="85%">
                  <Stop
                    offset="0%"
                    stopColor="#38BDF8"
                    stopOpacity={isDark ? '0.16' : '0.12'}
                  />
                  <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id="rightDispersion" cx="92%" cy="72%" rx="30%" ry="85%">
                  <Stop
                    offset="0%"
                    stopColor="#A78BFA"
                    stopOpacity={isDark ? '0.12' : '0.09'}
                  />
                  <Stop offset="100%" stopColor="#A78BFA" stopOpacity="0" />
                </RadialGradient>
              </Defs>

              {/* Main frosted optical capsule */}
              <Rect
                x={0.5}
                y={0.5}
                width={railWidth - 1}
                height={DOCK_HEIGHT - 1}
                rx={(DOCK_HEIGHT - 1) / 2}
                ry={(DOCK_HEIGHT - 1) / 2}
                fill="url(#glassBody)"
              />

              {/* Subtle chromatic dispersion washes at opposite ends */}
              <Rect
                x={1}
                y={1}
                width={railWidth - 2}
                height={DOCK_HEIGHT - 2}
                rx={(DOCK_HEIGHT - 2) / 2}
                fill="url(#leftDispersion)"
              />
              <Rect
                x={1}
                y={1}
                width={railWidth - 2}
                height={DOCK_HEIGHT - 2}
                rx={(DOCK_HEIGHT - 2) / 2}
                fill="url(#rightDispersion)"
              />

              {/* Curved upper sheen reflection */}
              <Rect
                x={8}
                y={2}
                width={railWidth - 16}
                height={DOCK_HEIGHT * 0.42}
                rx={(DOCK_HEIGHT * 0.42) / 2}
                fill="url(#glassSheen)"
              />

              {/* 1px prismatic outer/inner glass refraction edge */}
              <Rect
                x={0.65}
                y={0.65}
                width={railWidth - 1.3}
                height={DOCK_HEIGHT - 1.3}
                rx={(DOCK_HEIGHT - 1.3) / 2}
                ry={(DOCK_HEIGHT - 1.3) / 2}
                fill="none"
                stroke="url(#refractRim)"
                strokeWidth={1.1}
              />

              {/* Crisp 1px top specular catch-light */}
              <Path
                d={`M 32 1.8 L ${railWidth - 32} 1.8`}
                stroke="url(#topCaustic)"
                strokeWidth={1}
                strokeLinecap="round"
              />

              {/* Soft 1px bottom bounce-light */}
              <Path
                d={`M 38 ${DOCK_HEIGHT - 1.8} L ${railWidth - 38} ${DOCK_HEIGHT - 1.8}`}
                stroke="url(#bottomCaustic)"
                strokeWidth={0.9}
                strokeLinecap="round"
              />
            </Svg>
          </View>
        ) : null}

        {/* === Layer 2: Sliding Convex Liquid Glass Droplet Lens === */}
        {slotWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.lensWrap,
              {
                width: slotWidth,
                height: LENS_HEIGHT,
                top: LENS_TOP,
                left: RAIL_PAD_X,
                transform: [
                  { translateX: lensX },
                  { scaleX: lensScaleX },
                  { scaleY: lensScaleY },
                ],
              },
            ]}
          >
            {reduceTransparency ? (
              <View
                style={[
                  styles.lensFallback,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.18)'
                      : 'rgba(0,0,0,0.08)',
                  },
                ]}
              />
            ) : (
              <Svg
                width={slotWidth}
                height={LENS_HEIGHT}
                viewBox={`0 0 ${slotWidth} ${LENS_HEIGHT}`}
              >
                <Defs>
                  {/* Convex droplet dome fill */}
                  <LinearGradient id="lensDome" x1="0" y1="0" x2="0" y2="1">
                    <Stop
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity={isDark ? '0.30' : '0.96'}
                    />
                    <Stop
                      offset="50%"
                      stopColor="#FFFFFF"
                      stopOpacity={isDark ? '0.14' : '0.72'}
                    />
                    <Stop
                      offset="100%"
                      stopColor={isDark ? '#E0F2FE' : '#E2E8F0'}
                      stopOpacity={isDark ? '0.22' : '0.80'}
                    />
                  </LinearGradient>

                  {/* Specular convex hotspot */}
                  <RadialGradient id="lensHotspot" cx="35%" cy="18%" rx="55%" ry="46%">
                    <Stop
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity={isDark ? '0.42' : '0.95'}
                    />
                    <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </RadialGradient>

                  {/* Crisp 1px lens refraction edge */}
                  <LinearGradient id="lensRim" x1="0" y1="0" x2="1" y2="1">
                    <Stop
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity={isDark ? '0.78' : '1'}
                    />
                    <Stop
                      offset="28%"
                      stopColor={isDark ? '#7DD3FC' : '#38BDF8'}
                      stopOpacity={isDark ? '0.46' : '0.26'}
                    />
                    <Stop
                      offset="60%"
                      stopColor={isDark ? '#FFFFFF' : '#000000'}
                      stopOpacity={isDark ? '0.18' : '0.06'}
                    />
                    <Stop
                      offset="82%"
                      stopColor={isDark ? '#C4B5FD' : '#FFFFFF'}
                      stopOpacity={isDark ? '0.32' : '0.45'}
                    />
                    <Stop
                      offset="100%"
                      stopColor="#FFFFFF"
                      stopOpacity={isDark ? '0.58' : '0.95'}
                    />
                  </LinearGradient>
                </Defs>

                <Rect
                  x={0.7}
                  y={0.7}
                  width={slotWidth - 1.4}
                  height={LENS_HEIGHT - 1.4}
                  rx={(LENS_HEIGHT - 1.4) / 2}
                  ry={(LENS_HEIGHT - 1.4) / 2}
                  fill="url(#lensDome)"
                />
                <Rect
                  x={1}
                  y={1}
                  width={slotWidth - 2}
                  height={LENS_HEIGHT - 2}
                  rx={(LENS_HEIGHT - 2) / 2}
                  ry={(LENS_HEIGHT - 2) / 2}
                  fill="url(#lensHotspot)"
                />
                <Rect
                  x={0.75}
                  y={0.75}
                  width={slotWidth - 1.5}
                  height={LENS_HEIGHT - 1.5}
                  rx={(LENS_HEIGHT - 1.5) / 2}
                  ry={(LENS_HEIGHT - 1.5) / 2}
                  fill="none"
                  stroke="url(#lensRim)"
                  strokeWidth={1.05}
                />
                {/* Tiny crest specular highlight */}
                <Path
                  d={`M 20 2.2 L ${slotWidth - 20} 2.2`}
                  stroke="#FFFFFF"
                  strokeOpacity={isDark ? 0.65 : 0.95}
                  strokeWidth={0.9}
                  strokeLinecap="round"
                />
              </Svg>
            )}

            {/* Interactive bright refraction flash while touching/dragging */}
            {!reduceTransparency ? (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.lensActiveGlow,
                  {
                    opacity: glowOpacity,
                    borderColor: isDark
                      ? 'rgba(125,211,252,0.72)'
                      : 'rgba(56,189,248,0.45)',
                    backgroundColor: isDark
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(255,255,255,0.34)',
                  },
                ]}
              />
            ) : null}
          </Animated.View>
        ) : null}

        {/* === Layer 3: Tab Items (44+ pt targets, SF-style crisp hierarchy) === */}
        <View style={styles.tabsRow}>
          {tabs.map((t, idx) => {
            const isSelected = idx === visualActiveIdx;
            const iconColor = isSelected
              ? isDark
                ? '#FFFFFF'
                : '#0A0A0C'
              : isDark
              ? 'rgba(235, 235, 245, 0.56)'
              : 'rgba(17, 19, 21, 0.50)';

            return (
              <TouchableOpacity
                key={t.key}
                onPress={() => handleTabPress(t.key, idx)}
                activeOpacity={0.85}
                style={styles.tabBtn}
                accessibilityRole="tab"
                accessibilityLabel={t.label}
                accessibilityState={{ selected: t.key === activeKey }}
              >
                <Feather
                  name={t.icon}
                  size={isSelected ? 19.5 : 18.5}
                  color={iconColor}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    {
                      color: iconColor,
                      fontWeight: isSelected ? '600' : '500',
                    },
                  ]}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  anchor: {
    position: 'absolute',
    left: 18,
    right: 18,
    alignItems: 'center',
  },
  rail: {
    width: '100%',
    maxWidth: 356,
    height: DOCK_HEIGHT,
    borderRadius: 9999,
    paddingHorizontal: RAIL_PAD_X,
    overflow: 'visible',
  },
  svgFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 9999,
    overflow: 'hidden',
  },
  lensWrap: {
    position: 'absolute',
    borderRadius: 9999,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  lensFallback: {
    flex: 1,
    borderRadius: 9999,
  },
  lensActiveGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 9999,
    borderWidth: 1,
  },
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabBtn: {
    flex: 1,
    height: '100%',
    minHeight: 48,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
  },
  tabLabel: {
    fontSize: 10.2,
    letterSpacing: 0.08,
  },
});
