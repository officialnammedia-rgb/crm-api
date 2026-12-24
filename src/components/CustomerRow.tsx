import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, spacing } from '../theme/tokens';
import { Customer } from '../types/crm';
import { diffDaysFromToday } from '../utils/dates';

interface CustomerRowProps {
  customer: Customer;
  onOpenDetail: () => void;
  onQuickCheck: () => void;
  isLast?: boolean;
}

/**
 * Calm, Apple HIG–inspired subscriber row:
 * - Shows ONLY a refined status tick + the customer's full name + subtle chevron.
 * - Zero phone/ID/plan clutter; tap the row for the draggable 80% -> full-screen sheet.
 * - 44x44 pt comfortable hit region on the leading tick for 1-tap toggle.
 */
export const CustomerRow: React.FC<CustomerRowProps> = ({
  customer,
  onOpenDetail,
  onQuickCheck,
  isLast = false,
}) => {
  const isPaid = customer.status === 'paid';
  const diff = diffDaysFromToday(customer.dueDate);
  const isDueSoon = !isPaid && (diff === 0 || diff === 1);

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {/* Minimal Apple-green tick (paid) or quiet hairline ring (unpaid) */}
        <TouchableOpacity
          onPress={onQuickCheck}
          activeOpacity={0.6}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          style={styles.tickTarget}
          accessibilityLabel={
            isPaid
              ? `Paid. Tap to mark ${customer.name} unpaid`
              : `Unpaid. Tap to mark ${customer.name} paid`
          }
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isPaid }}
        >
          {isPaid ? (
            <View style={styles.tickBadgePaid}>
              <Feather name="check" size={14} color={colors.paidText} />
            </View>
          ) : (
            <View
              style={[
                styles.tickRing,
                isDueSoon && { borderColor: colors.dueDot },
              ]}
            />
          )}
        </TouchableOpacity>

        {/* Full breathing-room name row */}
        <TouchableOpacity
          onPress={onOpenDetail}
          activeOpacity={0.65}
          style={styles.body}
          accessibilityLabel={`Open ${customer.name}`}
          accessibilityRole="button"
        >
          <Text style={styles.name} numberOfLines={1}>
            {customer.name}
          </Text>
          <Feather
            name="chevron-right"
            size={16}
            color="rgba(235, 235, 245, 0.28)"
          />
        </TouchableOpacity>
      </View>

      {/* Inset Apple hairline separator aligned with the name */}
      {!isLast ? <View style={styles.insetDivider} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingLeft: 10,
    paddingRight: spacing.lg,
  },
  tickTarget: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickBadgePaid: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.paidBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickRing: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  body: {
    flex: 1,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingLeft: 6,
  },
  name: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '500',
    color: colors.text,
    letterSpacing: -0.25,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 60,
  },
});
