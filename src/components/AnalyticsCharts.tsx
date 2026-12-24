import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { formatCurrency } from '../utils/format';
import { hapticLight } from '../utils/haptics';
import { SegmentedTabs } from './MinimalPrimitives';

export interface DailyBarPoint {
  label: string;
  amount: number;
  isToday?: boolean;
  fullLabel?: string;
}

export type ChartRange = '7d' | '30d' | '3m' | '12m';

/**
 * Velvety Apple-style easeOutQuart count-up hook:
 * snappy launch (<120ms feels responsive), silky deceleration to the exact value.
 */
export function useCountUp(target: number, durationMs = 680): number {
  const [display, setDisplay] = useState(0);
  const prevRef = useRef(0);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = Number.isFinite(target) ? target : 0;
    if (startVal === endVal) {
      setDisplay(endVal);
      return;
    }
    const startedAt = Date.now();
    let raf = 0;
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const t = Math.min(1, elapsed / durationMs);
      // easeOutQuart: ultra-smooth landing
      const eased = 1 - Math.pow(1 - t, 4);
      setDisplay(Math.round(startVal + (endVal - startVal) * eased));
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = endVal;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return display;
}

/** Builds a smooth monotone-like cubic Bezier SVG path through points. */
function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = p1.x - p0.x;
    const c1x = p0.x + dx * 0.45;
    const c2x = p1.x - dx * 0.45;
    d += ` C ${c1x} ${p0.y}, ${c2x} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

/**
 * Converts daily payment buckets into real cumulative progress points
 * so even 1-2 active payment days produce a truthful, clean climbing curve
 * (never a flat dead line stuck at the bottom!).
 */
function toCumulativePoints(data: DailyBarPoint[]): DailyBarPoint[] {
  let running = 0;
  return data.map((d) => {
    running += d.amount;
    return {
      ...d,
      amount: running,
    };
  });
}

/**
 * Reusable interactive animated spline chart with thumb-scrubbing crosshair.
 * Uses a pure Animated.View overflow-hidden reveal mask (100% glitch-free on Android & iOS —
 * NEVER uses SVG AnimatedRect ClipPath which can stall on Android!).
 */
export const InteractiveSplineChart: React.FC<{
  data: DailyBarPoint[];
  height: number;
  isDark?: boolean;
  strokeColor?: string;
  onScrub?: (point: DailyBarPoint | null, index: number | null) => void;
  showAxisLabels?: boolean;
  showGridLines?: boolean;
  cumulative?: boolean;
  animKey?: string;
}> = ({
  data,
  height,
  isDark = true,
  strokeColor,
  onScrub,
  showAxisLabels = false,
  showGridLines = false,
  cumulative = false,
  animKey = 'default',
}) => {
  const [width, setWidth] = useState(320);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const lastHapticIdx = useRef<number | null>(null);
  const revealAnim = useRef(new Animated.Value(0)).current;
  const dotOpacity = useRef(new Animated.Value(0)).current;

  const rawData = useMemo(
    () =>
      data.length >= 2
        ? data
        : [
            { label: '—', amount: 0 },
            { label: 'Now', amount: data[0]?.amount ?? 0 },
          ],
    [data]
  );

  // Use cumulative values for plotted curve height when requested,
  // while preserving raw daily values for scrub callback if not cumulative.
  const plottedData = useMemo(
    () => (cumulative ? toCumulativePoints(rawData) : rawData),
    [rawData, cumulative]
  );

  const padX = 14;
  const padTop = 20;
  const padBot = 18;
  const maxVal = Math.max(100, ...plottedData.map((d) => d.amount));

  const points = useMemo(
    () =>
      plottedData.map((d, i) => {
        const x = padX + (i / (plottedData.length - 1)) * Math.max(1, width - padX * 2);
        const norm = d.amount / maxVal;
        const y = height - padBot - norm * (height - padTop - padBot);
        return { x, y, plotted: d, raw: rawData[i] };
      }),
    [plottedData, rawData, width, height, maxVal]
  );

  // Smooth, glitch-free reveal animation using native View mask
  useEffect(() => {
    revealAnim.setValue(0);
    dotOpacity.setValue(0);
    Animated.sequence([
      Animated.timing(revealAnim, {
        toValue: 1,
        duration: 620,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
    Animated.timing(dotOpacity, {
      toValue: 1,
      duration: 280,
      delay: 320,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [animKey, rawData.length, maxVal]);

  const pickIndexForX = (localX: number) => {
    const usable = Math.max(1, width - padX * 2);
    const ratio = Math.max(0, Math.min(1, (localX - padX) / usable));
    return Math.round(ratio * (rawData.length - 1));
  };

  const emitScrub = (idx: number) => {
    onScrub?.(plottedData[idx], idx);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 4 && Math.abs(g.dx) >= Math.abs(g.dy),
        onPanResponderGrant: (evt) => {
          const idx = pickIndexForX(evt.nativeEvent.locationX);
          setActiveIdx(idx);
          lastHapticIdx.current = idx;
          hapticLight();
          emitScrub(idx);
        },
        onPanResponderMove: (evt) => {
          const idx = pickIndexForX(evt.nativeEvent.locationX);
          if (idx !== lastHapticIdx.current) {
            lastHapticIdx.current = idx;
            setActiveIdx(idx);
            hapticLight();
            emitScrub(idx);
          }
        },
        onPanResponderRelease: () => {
          lastHapticIdx.current = null;
          setActiveIdx(null);
          onScrub?.(null, null);
        },
        onPanResponderTerminate: () => {
          lastHapticIdx.current = null;
          setActiveIdx(null);
          onScrub?.(null, null);
        },
      }),
    [width, plottedData, rawData, onScrub]
  );

  const linePath = buildSmoothPath(points);
  const first = points[0];
  const last = points[points.length - 1];
  const areaPath = `${linePath} L ${last.x} ${height} L ${first.x} ${height} Z`;
  const activePt = activeIdx !== null ? points[activeIdx] : null;
  const displayDot = activePt ?? last;
  const accentStroke = strokeColor || (isDark ? '#FFFFFF' : '#A8387A');
  const gradId = `chart_${animKey.replace(/[^a-zA-Z0-9]/g, '_')}`;

  const maskWidth = revealAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, width],
  });

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 20 && Math.abs(w - width) > 2) setWidth(w);
  };

  return (
    <View>
      <View
        onLayout={handleLayout}
        {...panResponder.panHandlers}
        style={{ width: '100%', height, position: 'relative' }}
      >
        {/* Subtle horizontal reference grid lines for full-screen chart */}
        {showGridLines ? (
          <Svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={StyleSheet.absoluteFill}
          >
            {[0.25, 0.5, 0.75].map((f) => {
              const gy = padTop + (height - padTop - padBot) * f;
              return (
                <Line
                  key={f}
                  x1={padX}
                  y1={gy}
                  x2={width - padX}
                  y2={gy}
                  stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,19,21,0.08)'}
                  strokeWidth={1}
                  strokeDasharray="4 6"
                />
              );
            })}
          </Svg>
        ) : null}

        {/* Glitch-free animated View reveal mask (works identically on Android & iOS!) */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            height,
            width: maskWidth,
            overflow: 'hidden',
          }}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
              <LinearGradient id={`${gradId}_area`} x1="0" y1="0" x2="0" y2="1">
                <Stop
                  offset="0%"
                  stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                  stopOpacity={isDark ? '0.36' : '0.20'}
                />
                <Stop
                  offset="65%"
                  stopColor={isDark ? '#C84B93' : '#C84B93'}
                  stopOpacity={isDark ? '0.10' : '0.06'}
                />
                <Stop
                  offset="100%"
                  stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                  stopOpacity="0"
                />
              </LinearGradient>
              <LinearGradient id={`${gradId}_stroke`} x1="0" y1="0" x2="1" y2="0">
                <Stop
                  offset="0%"
                  stopColor={isDark ? 'rgba(255,255,255,0.42)' : 'rgba(168,56,122,0.45)'}
                />
                <Stop offset="100%" stopColor={accentStroke} />
              </LinearGradient>
            </Defs>
            <Path d={areaPath} fill={`url(#${gradId}_area)`} />
            <Path
              d={linePath}
              fill="none"
              stroke={`url(#${gradId}_stroke)`}
              strokeWidth={2.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>

        {/* Thumb-scrub vertical guide + luminous dot layer (always crisp on top) */}
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: activePt ? 1 : dotOpacity }]}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            {activePt ? (
              <Line
                x1={activePt.x}
                y1={6}
                x2={activePt.x}
                y2={height - 4}
                stroke={isDark ? 'rgba(255,255,255,0.38)' : 'rgba(17,19,21,0.24)'}
                strokeWidth={1}
                strokeDasharray="3 4"
              />
            ) : null}
            <Circle
              cx={displayDot.x}
              cy={displayDot.y}
              r={activePt ? 13 : 10}
              fill={isDark ? '#FFFFFF' : '#A8387A'}
              fillOpacity={activePt ? 0.30 : 0.22}
            />
            <Circle
              cx={displayDot.x}
              cy={displayDot.y}
              r={activePt ? 5.5 : 4.5}
              fill={isDark ? '#FFFFFF' : '#A8387A'}
            />
          </Svg>
        </Animated.View>
      </View>

      {showAxisLabels ? (
        <View style={styles.axisRow}>
          <Text
            style={[
              styles.axisLabel,
              { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted },
            ]}
          >
            {rawData[0]?.label}
          </Text>
          <Text
            style={[
              styles.axisLabel,
              { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted },
            ]}
          >
            {rawData[Math.floor(rawData.length / 2)]?.label}
          </Text>
          <Text
            style={[
              styles.axisLabel,
              { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted },
            ]}
          >
            {rawData[rawData.length - 1]?.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

/**
 * Hero Revenue Spline Card — plum/orchid ambient glow, smooth cumulative curve,
 * silky count-up metric, direct thumb-scrubbing, and tap to open 100% full-screen chart.
 */
export const HeroSplineCard: React.FC<{
  title: string;
  amount: number;
  caption: string;
  deltaLabel: string;
  currencySymbol: string;
  data: DailyBarPoint[];
  isDark?: boolean;
  onPress?: () => void;
}> = ({
  title,
  amount,
  caption,
  deltaLabel,
  currencySymbol,
  data,
  isDark = true,
  onPress,
}) => {
  const [scrubPoint, setScrubPoint] = useState<DailyBarPoint | null>(null);
  const animatedTotal = useCountUp(amount, 680);
  const displayValue = scrubPoint ? scrubPoint.amount : animatedTotal;

  return (
    <TouchableOpacity
      activeOpacity={0.94}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.heroCard,
        {
          backgroundColor: isDark ? '#09070B' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.11)' : 'rgba(17,19,21,0.08)',
        },
      ]}
    >
      {/* Ambient bottom plum/orchid glow */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 360 220" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="plumGlow" cx="56%" cy="98%" rx="70%" ry="62%">
              <Stop
                offset="0%"
                stopColor={isDark ? '#D14F9C' : '#C84B93'}
                stopOpacity={isDark ? '0.66' : '0.18'}
              />
              <Stop
                offset="48%"
                stopColor={isDark ? '#5C1B44' : '#E9B9D5'}
                stopOpacity={isDark ? '0.34' : '0.09'}
              />
              <Stop offset="100%" stopColor={isDark ? '#09070B' : '#FFFFFF'} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={360} height={220} fill="url(#plumGlow)" />
        </Svg>
      </View>

      {/* Top row */}
      <View style={styles.heroTop}>
        <View style={styles.heroLabelRow}>
          <Feather
            name="activity"
            size={12}
            color={isDark ? 'rgba(245,245,247,0.62)' : colors.textMuted}
          />
          <Text
            style={[
              styles.heroLabel,
              { color: isDark ? 'rgba(245,245,247,0.66)' : colors.textSecondary },
            ]}
          >
            {scrubPoint ? scrubPoint.fullLabel || scrubPoint.label : title}
          </Text>
        </View>
        <View
          style={[
            styles.heroIconRing,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(17,19,21,0.05)',
              borderColor: isDark
                ? 'rgba(255,255,255,0.16)'
                : 'rgba(17,19,21,0.08)',
            },
          ]}
        >
          <Feather
            name="maximize-2"
            size={12}
            color={isDark ? '#F5F5F7' : '#111315'}
          />
        </View>
      </View>

      {/* Animated hero metric (updates live while thumb-scrubbing!) */}
      <View style={styles.heroMetricWrap}>
        <Text
          style={[
            styles.heroNumber,
            typography.tabular,
            { color: isDark ? '#FFFFFF' : '#111315' },
          ]}
        >
          {formatCurrency(displayValue, currencySymbol)}
        </Text>
        <Text
          style={[
            styles.heroDelta,
            { color: isDark ? 'rgba(245,245,247,0.64)' : colors.textMuted },
          ]}
        >
          {scrubPoint ? (
            <Text style={{ color: isDark ? '#F4A2D0' : '#A8387A', fontWeight: '600' }}>
              Cumulative · Drag to scrub
            </Text>
          ) : (
            <>
              <Text style={{ color: isDark ? '#F4A2D0' : '#A8387A', fontWeight: '600' }}>
                {deltaLabel}
              </Text>{' '}
              · {caption}
            </>
          )}
        </Text>
      </View>

      {/* Smooth cumulative curve (always visually clean, even with 1 active day!) */}
      <View style={styles.curveWrap}>
        <InteractiveSplineChart
          data={data}
          height={108}
          isDark={isDark}
          cumulative
          onScrub={(pt) => setScrubPoint(pt)}
          animKey="hero"
        />
      </View>
    </TouchableOpacity>
  );
};

/**
 * 100% Full-Screen Interactive Revenue Chart Modal with signature plum/orchid ambient gradient.
 * Opens edge-to-edge full screen with smooth fade + lift, 7D / 30D / 3M / 12M filters,
 * Daily / Cumulative toggle, huge thumb-scrubbing chart, and live stats.
 */
export const RevenueChartSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  range: ChartRange;
  onChangeRange: (r: ChartRange) => void;
  data: DailyBarPoint[];
  currencySymbol: string;
  isDark?: boolean;
}> = ({
  visible,
  onClose,
  range,
  onChangeRange,
  data,
  currencySymbol,
  isDark = true,
}) => {
  const insets = useSafeAreaInsets();
  const [scrubPoint, setScrubPoint] = useState<DailyBarPoint | null>(null);
  const [chartMode, setChartMode] = useState<'cumulative' | 'daily'>('cumulative');
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const liftAnim = useRef(new Animated.Value(22)).current;

  useEffect(() => {
    setScrubPoint(null);
  }, [range, chartMode, visible]);

  useEffect(() => {
    if (visible) {
      fadeAnim.setValue(0);
      liftAnim.setValue(24);
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(liftAnim, {
          toValue: 0,
          damping: 26,
          stiffness: 260,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  const handleClose = () => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(liftAnim, {
        toValue: 20,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  };

  const total = useMemo(() => data.reduce((sum, d) => sum + d.amount, 0), [data]);
  const animatedTotal = useCountUp(total, 580);
  const avg = data.length > 0 ? Math.round(total / data.length) : 0;
  const animatedAvg = useCountUp(avg, 580);
  const peak = useMemo(() => {
    if (data.length === 0) return { label: '—', amount: 0 };
    return data.reduce((best, cur) => (cur.amount > best.amount ? cur : best), data[0]);
  }, [data]);
  const animatedPeak = useCountUp(peak.amount, 580);

  const shownValue = scrubPoint ? scrubPoint.amount : animatedTotal;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <Animated.View
        style={[
          styles.fsRoot,
          {
            backgroundColor: isDark ? '#07050A' : '#F4F4F8',
            opacity: fadeAnim,
          },
        ]}
      >
        {/* Signature rich full-screen ambient gradient backdrop */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="fsPlumTop" cx="72%" cy="18%" rx="78%" ry="42%">
                <Stop
                  offset="0%"
                  stopColor={isDark ? '#D14F9C' : '#C84B93'}
                  stopOpacity={isDark ? '0.42' : '0.14'}
                />
                <Stop
                  offset="55%"
                  stopColor={isDark ? '#4F183B' : '#F3D2E5'}
                  stopOpacity={isDark ? '0.20' : '0.07'}
                />
                <Stop offset="100%" stopColor={isDark ? '#07050A' : '#F4F4F8'} stopOpacity="0" />
              </RadialGradient>
              <RadialGradient id="fsSapphireBot" cx="18%" cy="84%" rx="70%" ry="38%">
                <Stop
                  offset="0%"
                  stopColor={isDark ? '#4D7CFE' : '#3B82F6'}
                  stopOpacity={isDark ? '0.34' : '0.12'}
                />
                <Stop
                  offset="55%"
                  stopColor={isDark ? '#142357' : '#DBEAFE'}
                  stopOpacity={isDark ? '0.14' : '0.05'}
                />
                <Stop offset="100%" stopColor={isDark ? '#07050A' : '#F4F4F8'} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={390} height={844} fill="url(#fsPlumTop)" />
            <Rect x={0} y={0} width={390} height={844} fill="url(#fsSapphireBot)" />
          </Svg>
        </View>

        <Animated.View
          style={[
            styles.fsInner,
            {
              paddingTop: Math.max(insets.top + 8, 20),
              paddingBottom: Math.max(insets.bottom + 16, 24),
              transform: [{ translateY: liftAnim }],
            },
          ]}
        >
          {/* Full-screen header */}
          <View style={styles.fsHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fsTitle, { color: isDark ? '#FFFFFF' : '#111315' }]}>
                Revenue Analytics
              </Text>
              <Text style={[styles.fsSubtitle, { color: isDark ? 'rgba(235,235,245,0.56)' : colors.textMuted }]}>
                Drag across the curve to inspect any period
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleClose}
              style={[
                styles.fsCloseBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(255,255,255,0.12)'
                    : 'rgba(17,19,21,0.08)',
                },
              ]}
              activeOpacity={0.75}
              accessibilityLabel="Close full screen chart"
            >
              <Feather
                name="minimize-2"
                size={16}
                color={isDark ? '#FFFFFF' : '#111315'}
              />
            </TouchableOpacity>
          </View>

          {/* Hero live number */}
          <View style={styles.fsMetricBlock}>
            <Text style={[styles.fsMetricLabel, { color: isDark ? '#F4A2D0' : '#A8387A' }]}>
              {scrubPoint
                ? scrubPoint.fullLabel || scrubPoint.label
                : chartMode === 'cumulative'
                ? `Cumulative · ${range.toUpperCase()}`
                : `Period Total · ${range.toUpperCase()}`}
            </Text>
            <Text
              style={[
                styles.fsMetricNumber,
                typography.tabular,
                { color: isDark ? '#FFFFFF' : '#111315' },
              ]}
            >
              {formatCurrency(shownValue, currencySymbol)}
            </Text>
          </View>

          {/* Range filters (Hick's Law: clean 4 options) */}
          <SegmentedTabs<ChartRange>
            value={range}
            onChange={onChangeRange}
            items={[
              { key: '7d', label: '7D' },
              { key: '30d', label: '30D' },
              { key: '3m', label: '3M' },
              { key: '12m', label: '12M' },
            ]}
          />

          {/* Large interactive glass chart canvas */}
          <View
            style={[
              styles.fsChartCard,
              {
                backgroundColor: isDark
                  ? 'rgba(16, 14, 22, 0.56)'
                  : 'rgba(255, 255, 255, 0.72)',
                borderColor: isDark
                  ? 'rgba(255, 255, 255, 0.14)'
                  : 'rgba(17, 19, 21, 0.08)',
              },
            ]}
          >
            <View style={styles.fsModeRow}>
              <Text style={[styles.fsModeHint, { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted }]}>
                {chartMode === 'cumulative' ? 'Running total curve' : 'Per-period collections'}
              </Text>
              <View style={styles.fsModeToggle}>
                {(['cumulative', 'daily'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setChartMode(m)}
                    activeOpacity={0.75}
                    style={[
                      styles.fsModePill,
                      chartMode === m && {
                        backgroundColor: isDark ? '#FFFFFF' : '#111315',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.fsModePillText,
                        {
                          color:
                            chartMode === m
                              ? isDark
                                ? '#08080A'
                                : '#FFFFFF'
                              : isDark
                              ? 'rgba(235,235,245,0.58)'
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {m === 'cumulative' ? 'Cumulative' : 'Daily'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={{ marginTop: 14 }}>
              <InteractiveSplineChart
                data={data}
                height={270}
                isDark={isDark}
                cumulative={chartMode === 'cumulative'}
                showAxisLabels
                showGridLines
                animKey={`fs_${range}_${chartMode}`}
                onScrub={(pt) => setScrubPoint(pt)}
              />
            </View>
          </View>

          {/* Bottom glass summary stats */}
          <View style={styles.fsStatsRow}>
            <View
              style={[
                styles.fsStatCard,
                {
                  backgroundColor: isDark
                    ? 'rgba(16, 14, 22, 0.62)'
                    : 'rgba(255, 255, 255, 0.78)',
                  borderColor: isDark
                    ? 'rgba(255, 255, 255, 0.12)'
                    : 'rgba(17, 19, 21, 0.08)',
                },
              ]}
            >
              <Text style={[styles.sheetMicro, { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted }]}>
                Average
              </Text>
              <Text
                style={[
                  styles.sheetMiniVal,
                  typography.tabular,
                  { color: isDark ? '#FFFFFF' : '#111315' },
                ]}
              >
                {formatCurrency(animatedAvg, currencySymbol)}
              </Text>
            </View>

            <View
              style={[
                styles.fsStatCard,
                {
                  backgroundColor: isDark
                    ? 'rgba(16, 14, 22, 0.62)'
                    : 'rgba(255, 255, 255, 0.78)',
                  borderColor: isDark
                    ? 'rgba(255, 255, 255, 0.12)'
                    : 'rgba(17, 19, 21, 0.08)',
                },
              ]}
            >
              <Text style={[styles.sheetMicro, { color: isDark ? 'rgba(235,235,245,0.52)' : colors.textMuted }]}>
                Peak ({peak.label})
              </Text>
              <Text
                style={[
                  styles.sheetMiniVal,
                  typography.tabular,
                  { color: isDark ? '#FFFFFF' : '#111315' },
                ]}
              >
                {formatCurrency(animatedPeak, currencySymbol)}
              </Text>
            </View>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

/**
 * Left Bento Tile — Sapphire / cobalt corner bloom with silky animated count-up & waveform bars.
 */
export const WaveStatTile: React.FC<{
  label: string;
  amount: number;
  sublabel: string;
  currencySymbol: string;
  data: DailyBarPoint[];
  isDark?: boolean;
  onPress?: () => void;
}> = ({ label, amount, sublabel, currencySymbol, data, isDark = true, onPress }) => {
  const animatedAmt = useCountUp(amount, 640);
  const scaleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    scaleAnim.setValue(0);
    Animated.timing(scaleAnim, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [amount, data.length]);

  const bars: number[] = [];
  const src = data.length > 0 ? data.map((d) => d.amount) : [1, 2, 1, 3, 2, 4, 3];
  const maxVal = Math.max(1, ...src);
  for (let i = 0; i < 15; i += 1) {
    const idx = Math.floor((i / 15) * src.length);
    const val = src[idx] ?? 0;
    const neighbor = src[Math.min(src.length - 1, idx + 1)] ?? val;
    const interp = i % 2 === 0 ? val : (val + neighbor) / 2;
    const ratio = maxVal > 0 ? interp / maxVal : 0.2;
    bars.push(Math.max(0.18, Math.min(1, ratio)));
  }

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.bentoTile,
        {
          backgroundColor: isDark ? '#070912' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(17,19,21,0.08)',
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 180 165" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="sapphireGlow" cx="12%" cy="10%" rx="88%" ry="76%">
              <Stop
                offset="0%"
                stopColor={isDark ? '#4D7CFE' : '#3B82F6'}
                stopOpacity={isDark ? '0.68' : '0.18'}
              />
              <Stop
                offset="48%"
                stopColor={isDark ? '#162866' : '#DBEAFE'}
                stopOpacity={isDark ? '0.32' : '0.08'}
              />
              <Stop offset="100%" stopColor={isDark ? '#070912' : '#FFFFFF'} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={180} height={165} fill="url(#sapphireGlow)" />
        </Svg>
      </View>

      <View style={styles.bentoTop}>
        <Feather
          name="trending-up"
          size={12}
          color={isDark ? 'rgba(255,255,255,0.72)' : '#2563EB'}
        />
        <Text
          style={[
            styles.bentoLabel,
            { color: isDark ? 'rgba(255,255,255,0.76)' : colors.textSecondary },
          ]}
        >
          {label}
        </Text>
      </View>

      <View style={styles.bentoValueBlock}>
        <Text
          style={[
            styles.bentoValue,
            typography.tabular,
            { color: isDark ? '#FFFFFF' : '#111315' },
          ]}
          numberOfLines={1}
        >
          {formatCurrency(animatedAmt, currencySymbol)}
        </Text>
        <Text
          style={[
            styles.bentoSub,
            { color: isDark ? 'rgba(255,255,255,0.48)' : colors.textMuted },
          ]}
          numberOfLines={1}
        >
          {sublabel}
        </Text>
      </View>

      <View style={styles.waveRow}>
        {bars.map((r, idx) => {
          const targetH = Math.round(6 + r * 22);
          return (
            <Animated.View
              key={idx}
              style={[
                styles.waveBar,
                {
                  height: scaleAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [4, targetH],
                  }),
                  backgroundColor:
                    idx === bars.length - 1 || idx === 10
                      ? isDark
                        ? '#FFFFFF'
                        : '#2563EB'
                      : isDark
                      ? 'rgba(255,255,255,0.34)'
                      : 'rgba(37,99,235,0.28)',
                },
              ]}
            />
          );
        })}
      </View>
    </TouchableOpacity>
  );
};

/**
 * Right Bento Tile — Burnt amber / ember corner bloom with smooth animated SVG arc gauge.
 * Drives strokeDashoffset cleanly via requestAnimationFrame (60fps on Android & iOS!).
 */
export const ArcGaugeTile: React.FC<{
  label: string;
  percentage: number;
  sublabel: string;
  isDark?: boolean;
  onPress?: () => void;
}> = ({ label, percentage, sublabel, isDark = true, onPress }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const animatedPct = useCountUp(clamped, 660);

  const size = 78;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const sweep = circ * 0.78;
  const arcOffset = sweep * (1 - animatedPct / 100);

  return (
    <TouchableOpacity
      activeOpacity={0.86}
      disabled={!onPress}
      onPress={onPress}
      style={[
        styles.bentoTile,
        {
          backgroundColor: isDark ? '#0E0907' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(17,19,21,0.08)',
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 180 165" preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="emberGlow" cx="92%" cy="94%" rx="82%" ry="72%">
              <Stop
                offset="0%"
                stopColor={isDark ? '#EA580C' : '#EA580C'}
                stopOpacity={isDark ? '0.68' : '0.18'}
              />
              <Stop
                offset="52%"
                stopColor={isDark ? '#6D250E' : '#FFEDD5'}
                stopOpacity={isDark ? '0.30' : '0.08'}
              />
              <Stop offset="100%" stopColor={isDark ? '#0E0907' : '#FFFFFF'} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={180} height={165} fill="url(#emberGlow)" />
        </Svg>
      </View>

      <View style={styles.bentoTop}>
        <Feather
          name="pie-chart"
          size={12}
          color={isDark ? 'rgba(255,255,255,0.72)' : '#EA580C'}
        />
        <Text
          style={[
            styles.bentoLabel,
            { color: isDark ? 'rgba(255,255,255,0.76)' : colors.textSecondary },
          ]}
        >
          {label}
        </Text>
      </View>

      <View style={styles.gaugeWrap}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={isDark ? 'rgba(255,255,255,0.14)' : 'rgba(17,19,21,0.09)'}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${sweep} ${circ}`}
            transform={`rotate(130 ${size / 2} ${size / 2})`}
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={isDark ? '#FDBA74' : '#EA580C'}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${sweep} ${circ}`}
            strokeDashoffset={arcOffset}
            transform={`rotate(130 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <View style={styles.gaugeCenter}>
          <Text
            style={[
              styles.gaugeNum,
              typography.tabular,
              { color: isDark ? '#FFFFFF' : '#111315' },
            ]}
          >
            {animatedPct}%
          </Text>
          <Text
            style={[
              styles.gaugeSub,
              { color: isDark ? 'rgba(255,255,255,0.48)' : colors.textMuted },
            ]}
            numberOfLines={1}
          >
            {sublabel}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

/**
 * Animated horizontal goal rail with velvety count-up & luminous thumb node.
 */
export const GoalTrackCard: React.FC<{
  label: string;
  current: number;
  target: number;
  currencySymbol: string;
  isDark?: boolean;
}> = ({ label, current, target, currencySymbol, isDark = true }) => {
  const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
  const animatedCurrent = useCountUp(current, 660);
  const animatedPct = useCountUp(pct, 660);

  return (
    <View
      style={[
        styles.goalCard,
        {
          backgroundColor: isDark ? '#0D0E12' : '#FFFFFF',
          borderColor: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(17,19,21,0.08)',
        },
      ]}
    >
      <View style={styles.goalTop}>
        <View style={styles.goalLabelRow}>
          <Feather
            name="target"
            size={13}
            color={isDark ? 'rgba(255,255,255,0.68)' : colors.textSecondary}
          />
          <Text
            style={[
              styles.goalLabel,
              { color: isDark ? '#F5F5F7' : '#111315' },
            ]}
          >
            {label}
          </Text>
        </View>
        <Text
          style={[
            styles.goalValue,
            typography.tabular,
            { color: isDark ? 'rgba(245,245,247,0.58)' : colors.textMuted },
          ]}
        >
          <Text style={{ color: isDark ? '#FFFFFF' : '#111315', fontWeight: '700' }}>
            {formatCurrency(animatedCurrent, currencySymbol)}
          </Text>{' '}
          / {formatCurrency(target, currencySymbol)}
        </Text>
      </View>

      <View style={styles.railWrap}>
        <View
          style={[
            styles.railBg,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.14)'
                : 'rgba(17,19,21,0.10)',
            },
          ]}
        />
        <View
          style={[
            styles.railFill,
            {
              width: `${animatedPct}%`,
              backgroundColor: isDark ? '#FFFFFF' : '#111315',
            },
          ]}
        />
        <View
          style={[
            styles.thumbGlow,
            {
              left: `${animatedPct}%`,
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.22)'
                : 'rgba(17,19,21,0.14)',
            },
          ]}
        >
          <View
            style={[
              styles.thumbCore,
              { backgroundColor: isDark ? '#FFFFFF' : '#111315' },
            ]}
          />
        </View>
      </View>
    </View>
  );
};

export const RevenueSplitBar: React.FC<{
  offline: number;
  online: number;
  remaining: number;
  currencySymbol: string;
}> = ({ offline, online, remaining, currencySymbol }) => {
  const total = Math.max(1, offline + online + remaining);
  return (
    <View style={styles.splitWrap}>
      <View style={styles.splitTrack}>
        {offline > 0 ? (
          <View
            style={[
              styles.splitSeg,
              { width: `${(offline / total) * 100}%`, backgroundColor: '#30D158' },
            ]}
          />
        ) : null}
        {online > 0 ? (
          <View
            style={[
              styles.splitSeg,
              { width: `${(online / total) * 100}%`, backgroundColor: '#4D7CFE' },
            ]}
          />
        ) : null}
        {remaining > 0 ? (
          <View
            style={[
              styles.splitSeg,
              {
                width: `${(remaining / total) * 100}%`,
                backgroundColor: 'rgba(255,255,255,0.12)',
              },
            ]}
          />
        ) : null}
      </View>
      <View style={styles.splitLegend}>
        <Text style={[styles.splitItem, typography.tabular]}>
          Cash {formatCurrency(offline, currencySymbol)}
        </Text>
        <Text style={[styles.splitItem, typography.tabular]}>
          Online {formatCurrency(online, currencySymbol)}
        </Text>
        <Text style={[styles.splitItem, typography.tabular]}>
          Due {formatCurrency(remaining, currencySymbol)}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  heroCard: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 6,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  heroIconRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMetricWrap: {
    marginTop: 8,
    gap: 3,
  },
  heroNumber: {
    fontSize: 38,
    fontWeight: '700',
    letterSpacing: -1.4,
  },
  heroDelta: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  curveWrap: {
    marginTop: 8,
    marginHorizontal: -6,
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 6,
  },
  axisLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  fsRoot: {
    flex: 1,
  },
  fsInner: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    gap: 18,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  fsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fsTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  fsSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  fsCloseBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsMetricBlock: {
    gap: 4,
    marginTop: 6,
  },
  fsMetricLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  fsMetricNumber: {
    fontSize: 44,
    fontWeight: '700',
    letterSpacing: -1.6,
  },
  fsChartCard: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginTop: 4,
  },
  fsModeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fsModeHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  fsModeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.pill,
    padding: 3,
    gap: 2,
  },
  fsModePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  fsModePillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  fsStatsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  fsStatCard: {
    flex: 1,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  sheetMicro: {
    fontSize: 11.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sheetMiniVal: {
    fontSize: 22,
    fontWeight: '700',
    marginTop: 5,
    letterSpacing: -0.5,
  },
  bentoTile: {
    flex: 1,
    borderRadius: radius.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    padding: 15,
    minHeight: 156,
    justifyContent: 'space-between',
  },
  bentoTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bentoLabel: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  bentoValueBlock: {
    marginTop: 10,
    gap: 2,
  },
  bentoValue: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  bentoSub: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 30,
    marginTop: 12,
    gap: 3,
  },
  waveBar: {
    flex: 1,
    borderRadius: 2,
  },
  gaugeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    height: 86,
  },
  gaugeCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeNum: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  gaugeSub: {
    fontSize: 9.5,
    fontWeight: '500',
    marginTop: 1,
  },
  goalCard: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 13,
  },
  goalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  goalLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  goalLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  goalValue: {
    fontSize: 12.5,
  },
  railWrap: {
    height: 16,
    justifyContent: 'center',
    marginRight: 8,
  },
  railBg: {
    height: 3,
    borderRadius: 2,
    width: '100%',
  },
  railFill: {
    position: 'absolute',
    left: 0,
    height: 3,
    borderRadius: 2,
  },
  thumbGlow: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  splitWrap: {
    gap: 8,
  },
  splitTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    flexDirection: 'row',
  },
  splitSeg: {
    height: '100%',
  },
  splitLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  splitItem: {
    fontSize: 11.5,
    color: colors.textSecondary,
  },
});
