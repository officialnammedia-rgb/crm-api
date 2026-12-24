import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { formatCurrency, percent } from '../utils/format';
import { HairlineCard } from './MinimalPrimitives';
import { RevenueSplitBar } from './AnalyticsCharts';

interface RevenueSummaryProps {
  title?: string;
  estimated: number;
  collected: number;
  remaining: number;
  online: number;
  offline: number;
  advanceTotal: number;
  currencySymbol: string;
  paidCount: number;
  totalCount: number;
}

export const RevenueSummary: React.FC<RevenueSummaryProps> = ({
  title = 'Monthly Revenue',
  estimated,
  collected,
  remaining,
  online,
  offline,
  advanceTotal,
  currencySymbol,
  paidCount,
  totalCount,
}) => {
  const rate = percent(collected, estimated);

  return (
    <HairlineCard style={styles.card}>
      <View style={styles.topRow}>
        <Text style={styles.label}>{title}</Text>
        <Text style={[styles.rateBadge, typography.tabular]}>
          {rate}% collected
        </Text>
      </View>

      <View style={styles.primaryRow}>
        <Text style={[styles.heroAmount, typography.tabular]}>
          {formatCurrency(collected, currencySymbol)}
        </Text>
        <Text style={[styles.heroCaption, typography.tabular]}>
          {paidCount}/{totalCount} paid
        </Text>
      </View>

      <View style={styles.barWrap}>
        <RevenueSplitBar
          offline={offline}
          online={online}
          remaining={remaining}
          currencySymbol={currencySymbol}
        />
      </View>

      <View style={styles.metricsRow}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Estimated</Text>
          <Text style={[styles.metricValue, typography.tabular]}>
            {formatCurrency(estimated, currencySymbol)}
          </Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Remaining</Text>
          <Text
            style={[
              styles.metricValue,
              typography.tabular,
              remaining > 0 && { color: colors.unpaidText },
            ]}
          >
            {formatCurrency(remaining, currencySymbol)}
          </Text>
        </View>
        <View style={styles.metricDivider} />
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Advance</Text>
          <Text
            style={[
              styles.metricValue,
              typography.tabular,
              { color: colors.advanceText },
            ]}
          >
            {formatCurrency(advanceTotal, currencySymbol)}
          </Text>
        </View>
      </View>
    </HairlineCard>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg + 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  rateBadge: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.paidText,
    backgroundColor: colors.paidBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  primaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  heroAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.9,
  },
  heroCaption: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  barWrap: {
    marginTop: 14,
    marginBottom: 14,
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  metricDivider: {
    width: 1,
    height: 26,
    backgroundColor: colors.border,
    marginHorizontal: 10,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  metricValue: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.text,
  },
});
