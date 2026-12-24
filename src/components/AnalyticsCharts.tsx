import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { formatCurrency } from '../utils/format';
import { hapticLight } from '../utils/haptics';
import { HairlineCard, SegmentedTabs, SheetModal } from './MinimalPrimitives';

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface DailyBarPoint {
  label: string;
  amount: number;
  isToday?: boolean;
  fullLabel?: string;
}

export type ChartRange = '7d' | '30d' | '3m' | '12m';

/** Doherty-tuned fast count-up hook (≤ 380ms) for live metric numbers. */
export function useCountUp(target: number, durationMs = 360): number {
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
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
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

/** Builds a smooth cubic Bezier SVG path through data points. */
function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

/**
 * Reusable interactive animated spline chart with thumb-scrubbing crosshair.
 * Used inline on HeroSplineCard and enlarged inside RevenueChartSheet.
 */
export const InteractiveSplineChart: React.FC<{
  data: DailyBarPoint[];
  height: number;
  isDark?: boolean;
  strokeColor?: string;
  onScrub?: (point: DailyBarPoint | null, index: number | null) => void;
  showAxisLabels?: boolean;
  animKey?: string;
}> = ({
  data,
  height,
  isDark = true,
  strokeColor,
  onScrub,
  showAxisLabels = false,
  animKey = 'default',
}) => {
  const [width, setWidth] = useState(320);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const lastHapticIdx = useRef<number | null>(null);
  const revealAnim = useRef(new Animated.Value(0)).current;

  const safeData = useMemo(
    () =>
      data.length >= 2
        ? data
        : [
            { label: '—', amount: 0 },
            { label: 'Now', amount: data[0]?.amount ?? 0 },
          ],
    [data]
  );

  const padX = 12;
  const padTop = 18;
  const padBot = 16;
  const maxVal = Math.max(100, ...safeData.map((d) => d.amount));

  const points = useMemo(
    () =>
      safeData.map((d, i) => {
        const x = padX + (i / (safeData.length - 1)) * Math.max(1, width - padX * 2);
        const norm = d.amount / maxVal;
        const y = height - padBot - norm * (height - padTop - padBot);
        return { x, y, item: d };
      }),
    [safeData, width, height, maxVal]
  );

  // Doherty-threshold curve reveal animation (360ms)
  useEffect(() => {
    revealAnim.setValue(0);
    Animated.timing(revealAnim, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [animKey, safeData.length]);

  const pickIndexForX = (localX: number) => {
    const usable = Math.max(1, width - padX * 2);
    const ratio = Math.max(0, Math.min(1, (localX - padX) / usable));
    return Math.round(ratio * (safeData.length - 1));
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
          onScrub?.(safeData[idx], idx);
        },
        onPanResponderMove: (evt) => {
          const idx = pickIndexForX(evt.nativeEvent.locationX);
          if (idx !== lastHapticIdx.current) {
            lastHapticIdx.current = idx;
            setActiveIdx(idx);
            hapticLight();
            onScrub?.(safeData[idx], idx);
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
    [width, safeData, onScrub]
  );

  const linePath = buildSmoothPath(points);
  const first = points[0];
  const last = points[points.length - 1];
  const areaPath = `${linePath} L ${last.x} ${height} L ${first.x} ${height} Z`;
  const activePt = activeIdx !== null ? points[activeIdx] : null;
  const displayDot = activePt ?? last;
  const accentStroke = strokeColor || (isDark ? '#FFFFFF' : '#A8387A');
  const clipWidth = revealAnim.interpolate({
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
        style={{ width: '100%', height }}
      >
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          <Defs>
            <LinearGradient id={`areaGrad_${animKey}`} x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0%"
                stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                stopOpacity={isDark ? '0.32' : '0.20'}
              />
              <Stop
                offset="100%"
                stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                stopOpacity="0"
              />
            </LinearGradient>
            <LinearGradient id={`strokeGrad_${animKey}`} x1="0" y1="0" x2="1" y2="0">
              <Stop
                offset="0%"
                stopColor={isDark ? 'rgba(255,255,255,0.40)' : 'rgba(168,56,122,0.45)'}
              />
              <Stop offset="100%" stopColor={accentStroke} />
            </LinearGradient>
            <ClipPath id={`revealClip_${animKey}`}>
              <AnimatedRect x={0} y={0} width={clipWidth} height={height} />
            </ClipPath>
          </Defs>

          {/* Animated clipped curve & area */}
          <AnimatedRect x={0} y={0} width={0} height={0} fill="none" />
          <Path
            d={areaPath}
            fill={`url(#areaGrad_${animKey})`}
            clipPath={`url(#revealClip_${animKey})`}
          />
          <Path
            d={linePath}
            fill="none"
            stroke={`url(#strokeGrad_${animKey})`}
            strokeWidth={2.5}
            strokeLinecap="round"
            clipPath={`url(#revealClip_${animKey})`}
          />

          {/* Thumb-scrub crosshair guide line */}
          {activePt ? (
            <Line
              x1={activePt.x}
              y1={4}
              x2={activePt.x}
              y2={height - 2}
              stroke={isDark ? 'rgba(255,255,255,0.34)' : 'rgba(17,19,21,0.22)'}
              strokeWidth={1}
              strokeDasharray="3 4"
            />
          ) : null}

          {/* Luminous active/endpoint dot */}
          <Circle
            cx={displayDot.x}
            cy={displayDot.y}
            r={activePt ? 12 : 9}
            fill={isDark ? '#FFFFFF' : '#A8387A'}
            fillOpacity={activePt ? 0.28 : 0.20}
          />
          <Circle
            cx={displayDot.x}
            cy={displayDot.y}
            r={activePt ? 5.5 : 4.5}
            fill={isDark ? '#FFFFFF' : '#A8387A'}
          />
        </Svg>
      </View>

      {showAxisLabels ? (
        <View style={styles.axisRow}>
          <Text style={[styles.axisLabel, { color: isDark ? 'rgba(235,235,245,0.44)' : colors.textMuted }]}>
            {safeData[0]?.label}
          </Text>
          <Text style={[styles.axisLabel, { color: isDark ? 'rgba(235,235,245,0.44)' : colors.textMuted }]}>
            {safeData[Math.floor(safeData.length / 2)]?.label}
          </Text>
          <Text style={[styles.axisLabel, { color: isDark ? 'rgba(235,235,245,0.44)' : colors.textMuted }]}>
            {safeData[safeData.length - 1]?.label}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

/**
 * Hero Revenue Spline Card — animates metrics & curve on Home entry,
 * supports direct thumb scrubbing, and taps to open the full expandable chart sheet.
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
  const animatedTotal = useCountUp(amount, 380);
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
            <RadialGradient id="plumGlow" cx="56%" cy="98%" rx="68%" ry="60%">
              <Stop
                offset="0%"
                stopColor={isDark ? '#D14F9C' : '#C84B93'}
                stopOpacity={isDark ? '0.62' : '0.18'}
              />
              <Stop
                offset="48%"
                stopColor={isDark ? '#5C1B44' : '#E9B9D5'}
                stopOpacity={isDark ? '0.32' : '0.09'}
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
                ? 'rgba(255,255,255,0.07)'
                : 'rgba(17,19,21,0.05)',
              borderColor: isDark
                ? 'rgba(255,255,255,0.14)'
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
              Tracking · Drag to scrub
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

      {/* Live interactive scrubbing curve */}
      <View style={styles.curveWrap}>
        <InteractiveSplineChart
          data={data}
          height={102}
          isDark={isDark}
          onScrub={(pt) => setScrubPoint(pt)}
          animKey="hero"
        />
      </View>
    </TouchableOpacity>
  );
};

/**
 * Expandable Draggable Revenue Chart Sheet (80% -> Full Screen)
 * Hick's Law: keeps Home calm, reveals 7D / 30D / 3M / 12M filters + scrubbing here!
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
  const [scrubPoint, setScrubPoint] = useState<DailyBarPoint | null>(null);

  useEffect(() => {
    setScrubPoint(null);
  }, [range, visible]);

  const total = useMemo(
    () => data.reduce((sum, d) => sum + d.amount, 0),
    [data]
  );
  const animatedTotal = useCountUp(total, 320);
  const avg = data.length > 0 ? Math.round(total / data.length) : 0;
  const peak = useMemo(() => {
    if (data.length === 0) return { label: '—', amount: 0 };
    return data.reduce((best, cur) => (cur.amount > best.amount ? cur : best), data[0]);
  }, [data]);

  const shownValue = scrubPoint ? scrubPoint.amount : animatedTotal;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Revenue Trend"
      subtitle="Drag across chart to inspect any period"
      initialHeightRatio={0.8}
      allowExpandFull
    >
      {/* Clean 4-choice filter bar (Hick's Law) */}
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

      <HairlineCard>
        <View style={styles.sheetStatTop}>
          <Text style={styles.sheetMicro}>
            {scrubPoint
              ? scrubPoint.fullLabel || scrubPoint.label
              : `Total · ${range.toUpperCase()}`}
          </Text>
          <Text style={[styles.sheetHeroVal, typography.tabular]}>
            {formatCurrency(shownValue, currencySymbol)}
          </Text>
        </View>

        <View style={{ marginTop: 12 }}>
          <InteractiveSplineChart
            data={data}
            height={220}
            isDark={isDark}
            showAxisLabels
            animKey={`sheet_${range}`}
            onScrub={(pt) => setScrubPoint(pt)}
          />
        </View>
      </HairlineCard>

      <View style={styles.sheetMetaGrid}>
        <HairlineCard style={{ flex: 1 }}>
          <Text style={styles.sheetMicro}>Average</Text>
          <Text style={[styles.sheetMiniVal, typography.tabular]}>
            {formatCurrency(avg, currencySymbol)}
          </Text>
        </HairlineCard>
        <HairlineCard style={{ flex: 1 }}>
          <Text style={styles.sheetMicro}>Peak ({peak.label})</Text>
          <Text style={[styles.sheetMiniVal, typography.tabular]}>
            {formatCurrency(peak.amount, currencySymbol)}
          </Text>
        </HairlineCard>
      </View>
    </SheetModal>
  );
};

/**
 * Left Bento Tile — Sapphire / cobalt corner bloom with animated count-up & waveform bars.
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
  const animatedAmt = useCountUp(amount, 360);
  const scaleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    scaleAnim.setValue(0);
    Animated.timing(scaleAnim, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [amount]);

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

      {/* Animated micro waveform bars */}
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
 * Right Bento Tile — Burnt amber / ember corner bloom with animated SVG arc gauge.
 */
export const ArcGaugeTile: React.FC<{
  label: string;
  percentage: number;
  sublabel: string;
  isDark?: boolean;
  onPress?: () => void;
}> = ({ label, percentage, sublabel, isDark = true, onPress }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const animatedPct = useCountUp(clamped, 380);
  const progressAnim = useRef(new Animated.Value(0)).current;

  const size = 78;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const sweep = circ * 0.78;

  useEffect(() => {
    progressAnim.setValue(0);
    Animated.timing(progressAnim, {
      toValue: clamped / 100,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [clamped]);

  const strokeDashoffset = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [sweep, 0],
  });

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
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={isDark ? '#FDBA74' : '#EA580C'}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${sweep} ${circ}`}
            strokeDashoffset={strokeDashoffset}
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
 * Animated horizontal goal rail with luminous thumb node.
 */
export const GoalTrackCard: React.FC<{
  label: string;
  current: number;
  target: number;
  currencySymbol: string;
  isDark?: boolean;
}> = ({ label, current, target, currencySymbol, isDark = true }) => {
  const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
  const animatedCurrent = useCountUp(current, 360);
  const railAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    railAnim.setValue(0);
    Animated.timing(railAnim, {
      toValue: pct,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [pct]);

  const widthPct = railAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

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
        <Animated.View
          style={[
            styles.railFill,
            {
              width: widthPct,
              backgroundColor: isDark ? '#FFFFFF' : '#111315',
            },
          ]}
        />
        <Animated.View
          style={[
            styles.thumbGlow,
            {
              left: widthPct,
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.20)'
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
        </Animated.View>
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
    marginTop: 6,
    paddingHorizontal: 4,
  },
  axisLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  sheetStatTop: {
    gap: 2,
  },
  sheetMicro: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sheetHeroVal: {
    fontSize: 32,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -1,
  },
  sheetMetaGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  sheetMiniVal: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
    letterSpacing: -0.4,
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
