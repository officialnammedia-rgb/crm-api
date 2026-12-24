import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { formatCurrency } from '../utils/format';

export interface DailyBarPoint {
  label: string;
  amount: number;
  isToday?: boolean;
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
 * Hero Revenue Spline Card — Apple Obsidian dark with soft plum/orchid bottom ambient glow
 * and a silky glowing Bezier curve ending in a luminous white endpoint dot.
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
  const W = 320;
  const H = 96;
  const padX = 10;
  const padTop = 14;
  const padBot = 14;
  const safeData =
    data.length >= 2
      ? data
      : [
          { label: 'D1', amount: 0 },
          { label: 'D2', amount: amount || 1 },
        ];
  const maxVal = Math.max(100, ...safeData.map((d) => d.amount));

  const points = safeData.map((d, i) => {
    const x = padX + (i / (safeData.length - 1)) * (W - padX * 2);
    const norm = d.amount / maxVal;
    // Give flat zero lines a graceful subtle wave baseline visually proportional to actual values
    const y = H - padBot - norm * (H - padTop - padBot);
    return { x, y };
  });

  const linePath = buildSmoothPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  const areaPath = `${linePath} L ${last.x} ${H} L ${first.x} ${H} Z`;

  return (
    <TouchableOpacity
      activeOpacity={0.92}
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
      {/* Soft ambient bottom plum/orchid glow (no cheesy rainbow) */}
      <View style={StyleSheet.absoluteFill}>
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
            {title}
          </Text>
        </View>
        <View
          style={[
            styles.heroIconRing,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.06)'
                : 'rgba(17,19,21,0.05)',
              borderColor: isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(17,19,21,0.08)',
            },
          ]}
        >
          <Feather
            name="arrow-up-right"
            size={13}
            color={isDark ? '#F5F5F7' : '#111315'}
          />
        </View>
      </View>

      {/* Hero metric */}
      <View style={styles.heroMetricWrap}>
        <Text
          style={[
            styles.heroNumber,
            typography.tabular,
            { color: isDark ? '#FFFFFF' : '#111315' },
          ]}
        >
          {formatCurrency(amount, currencySymbol)}
        </Text>
        <Text
          style={[
            styles.heroDelta,
            { color: isDark ? 'rgba(245,245,247,0.64)' : colors.textMuted },
          ]}
        >
          <Text style={{ color: isDark ? '#F4A2D0' : '#A8387A', fontWeight: '600' }}>
            {deltaLabel}
          </Text>{' '}
          · {caption}
        </Text>
      </View>

      {/* Smooth glowing SVG curve */}
      <View style={styles.curveWrap}>
        <Svg
          width="100%"
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="curveArea" x1="0" y1="0" x2="0" y2="1">
              <Stop
                offset="0%"
                stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                stopOpacity={isDark ? '0.28' : '0.18'}
              />
              <Stop
                offset="100%"
                stopColor={isDark ? '#F4A2D0' : '#A8387A'}
                stopOpacity="0"
              />
            </LinearGradient>
            <LinearGradient id="curveStroke" x1="0" y1="0" x2="1" y2="0">
              <Stop
                offset="0%"
                stopColor={isDark ? 'rgba(255,255,255,0.45)' : 'rgba(168,56,122,0.5)'}
              />
              <Stop
                offset="100%"
                stopColor={isDark ? '#FFFFFF' : '#A8387A'}
              />
            </LinearGradient>
          </Defs>
          <Path d={areaPath} fill="url(#curveArea)" />
          <Path
            d={linePath}
            fill="none"
            stroke="url(#curveStroke)"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          {/* Subtle glow halo around endpoint */}
          <Circle
            cx={last.x}
            cy={last.y}
            r={9}
            fill={isDark ? '#FFFFFF' : '#A8387A'}
            fillOpacity={0.22}
          />
          <Circle
            cx={last.x}
            cy={last.y}
            r={4.5}
            fill={isDark ? '#FFFFFF' : '#A8387A'}
          />
        </Svg>
      </View>
    </TouchableOpacity>
  );
};

/**
 * Left Bento Tile — Sapphire / cobalt corner bloom with vertical micro waveform bars.
 */
export const WaveStatTile: React.FC<{
  label: string;
  value: string;
  sublabel: string;
  data: DailyBarPoint[];
  isDark?: boolean;
  onPress?: () => void;
}> = ({ label, value, sublabel, data, isDark = true, onPress }) => {
  // Expand 7 days into 15 crisp rhythmic micro bars for refined waveform feel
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
      <View style={StyleSheet.absoluteFill}>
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
          {value}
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

      {/* Micro waveform bars */}
      <View style={styles.waveRow}>
        {bars.map((r, idx) => (
          <View
            key={idx}
            style={[
              styles.waveBar,
              {
                height: Math.round(6 + r * 22),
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
        ))}
      </View>
    </TouchableOpacity>
  );
};

/**
 * Right Bento Tile — Burnt amber / ember corner bloom with crisp circular SVG arc gauge.
 */
export const ArcGaugeTile: React.FC<{
  label: string;
  percentage: number;
  sublabel: string;
  isDark?: boolean;
  onPress?: () => void;
}> = ({ label, percentage, sublabel, isDark = true, onPress }) => {
  const clamped = Math.max(0, Math.min(100, percentage));
  const size = 78;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const sweep = circ * 0.78;
  const progress = sweep * (clamped / 100);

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
      <View style={StyleSheet.absoluteFill}>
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

      {/* Circular SVG Arc Gauge */}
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
            strokeDasharray={`${progress} ${circ}`}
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
            {clamped}%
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
 * Sleek horizontal goal capsule with tick-marked rail and luminous white thumb node.
 */
export const GoalTrackCard: React.FC<{
  label: string;
  current: number;
  target: number;
  currencySymbol: string;
  isDark?: boolean;
}> = ({ label, current, target, currencySymbol, isDark = true }) => {
  const pct = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;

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
            {formatCurrency(current, currencySymbol)}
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
              width: `${pct}%`,
              backgroundColor: isDark ? '#FFFFFF' : '#111315',
            },
          ]}
        />
        {/* Luminous thumb node */}
        <View
          style={[
            styles.thumbGlow,
            {
              left: `${pct}%`,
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
        </View>
      </View>
    </View>
  );
};

/** Legacy wrapper export kept for compatibility if referenced elsewhere. */
export const CollectionBarChart: React.FC<{
  data: DailyBarPoint[];
  currencySymbol: string;
  accentColor?: string;
}> = ({ data, currencySymbol }) => (
  <WaveStatTile
    label="7-Day Total"
    value={formatCurrency(
      data.reduce((s, d) => s + d.amount, 0),
      currencySymbol
    )}
    sublabel="Daily trend"
    data={data}
  />
);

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
              { width: `${(offline / total) * 100}%`, backgroundColor: '#34D399' },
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
    borderWidth: 1,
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
    borderWidth: 1,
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
  bentoTile: {
    flex: 1,
    borderRadius: radius.lg + 2,
    borderWidth: 1,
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
    borderWidth: 1,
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
    marginLeft: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCore: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  splitWrap: {
    gap: 8,
  },
  splitTrack: {
    flexDirection: 'row',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    gap: 2,
  },
  splitSeg: {
    height: '100%',
    borderRadius: 2,
  },
  splitLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  splitItem: {
    fontSize: 11.5,
    color: colors.textMuted,
  },
});
