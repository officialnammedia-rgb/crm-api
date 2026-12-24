import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
  KeyboardAvoidingView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow, spacing, typography } from '../theme/tokens';
import { ToastState } from '../types/crm';

export const HairlineCard: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}> = ({ children, style, padded = true }) => (
  <View
    style={[
      styles.card,
      padded && { padding: spacing.lg },
      style,
    ]}
  >
    {children}
  </View>
);

export const SectionLabel: React.FC<{
  title: string;
  rightText?: string;
  onRightPress?: () => void;
  style?: ViewStyle;
}> = ({ title, rightText, onRightPress, style }) => (
  <View style={[styles.sectionRow, style]}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {rightText ? (
      <TouchableOpacity
        onPress={onRightPress}
        disabled={!onRightPress}
        hitSlop={8}
        activeOpacity={0.65}
      >
        <Text style={styles.sectionAction}>{rightText}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export const ThinBar: React.FC<{
  progress: number; // 0..100
  color?: string;
  trackColor?: string;
  height?: number;
}> = ({
  progress,
  color = colors.accent,
  trackColor = colors.surfaceMuted,
  height = 5,
}) => (
  <View
    style={{
      height,
      borderRadius: radius.pill,
      backgroundColor: trackColor,
      overflow: 'hidden',
      width: '100%',
    }}
  >
    <View
      style={{
        height: '100%',
        width: `${Math.max(0, Math.min(100, progress))}%`,
        borderRadius: radius.pill,
        backgroundColor: color,
      }}
    />
  </View>
);

export const PillChip: React.FC<{
  label: string;
  count?: number;
  active?: boolean;
  onPress: () => void;
  dotColor?: string;
  compact?: boolean;
}> = ({ label, count, active = false, onPress, dotColor, compact = false }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.72}
    style={[
      styles.chip,
      compact && styles.chipCompact,
      active && styles.chipActive,
    ]}
  >
    {dotColor ? (
      <View
        style={[
          styles.chipDot,
          { backgroundColor: active ? colors.textInverse : dotColor },
        ]}
      />
    ) : null}
    <Text
      style={[
        styles.chipText,
        compact && { fontSize: 12 },
        active && styles.chipTextActive,
      ]}
      numberOfLines={1}
    >
      {label}
    </Text>
    {count !== undefined ? (
      <Text
        style={[
          styles.chipCount,
          typography.tabular,
          active && styles.chipCountActive,
        ]}
      >
        {count}
      </Text>
    ) : null}
  </TouchableOpacity>
);

export const MinimalSwitch: React.FC<{
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
}> = ({ value, onValueChange, disabled }) => (
  <Switch
    value={value}
    onValueChange={onValueChange}
    disabled={disabled}
    trackColor={{ false: '#2A2C34', true: colors.emerald }}
    thumbColor="#FFFFFF"
    ios_backgroundColor="#2A2C34"
  />
);

export const EmptyState: React.FC<{
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, subtitle, actionLabel, onAction }) => (
  <View style={styles.emptyWrap}>
    <View style={styles.emptyIconBox}>
      <Feather name={icon} size={18} color={colors.textMuted} />
    </View>
    <Text style={styles.emptyTitle}>{title}</Text>
    {subtitle ? <Text style={styles.emptySubtitle}>{subtitle}</Text> : null}
    {actionLabel && onAction ? (
      <TouchableOpacity
        onPress={onAction}
        style={styles.emptyBtn}
        activeOpacity={0.75}
      >
        <Text style={styles.emptyBtnText}>{actionLabel}</Text>
      </TouchableOpacity>
    ) : null}
  </View>
);

export const SheetModal: React.FC<{
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeightPct?: `${number}%`;
}> = ({
  visible,
  onClose,
  title,
  subtitle,
  headerRight,
  children,
  footer,
  maxHeightPct = '90%',
}) => {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.sheetRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.sheetBackdrop} onPress={onClose} />
        <View
          style={[
            styles.sheetContainer,
            {
              maxHeight: maxHeightPct,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.sheetSubtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {headerRight}
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={10}
              activeOpacity={0.7}
            >
              <Feather name="x" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export const SegmentedTabs = <T extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) => (
  <View style={styles.segTrack}>
    {items.map((item) => {
      const active = item.key === value;
      return (
        <TouchableOpacity
          key={item.key}
          onPress={() => onChange(item.key)}
          activeOpacity={0.78}
          style={[styles.segItem, active && styles.segItemActive]}
        >
          <Text
            style={[styles.segLabel, active && styles.segLabelActive]}
            numberOfLines={1}
          >
            {item.label}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

export const ToastBar: React.FC<{
  toast: ToastState | null;
  bottomOffset: number;
}> = ({ toast, bottomOffset }) => {
  if (!toast) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.toastAnchor, { bottom: bottomOffset }]}
    >
      <View style={styles.toast}>
        <Text style={styles.toastText} numberOfLines={1}>
          {toast.message}
        </Text>
        <View style={styles.toastActions}>
          {toast.secondaryActionLabel && toast.onSecondaryAction ? (
            <TouchableOpacity
              onPress={toast.onSecondaryAction}
              hitSlop={6}
              activeOpacity={0.7}
            >
              <Text style={styles.toastSecondaryBtn}>
                {toast.secondaryActionLabel}
              </Text>
            </TouchableOpacity>
          ) : null}
          {toast.actionLabel && toast.onAction ? (
            <TouchableOpacity
              onPress={toast.onAction}
              hitSlop={6}
              activeOpacity={0.7}
            >
              <Text style={styles.toastActionBtn}>{toast.actionLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.accent,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipCompact: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textInverse,
  },
  chipCount: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.textMuted,
  },
  chipCountActive: {
    color: 'rgba(8, 8, 10, 0.56)',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: spacing.xxl,
  },
  emptyIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: spacing.lg,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textInverse,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
  },
  sheetContainer: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    marginTop: 10,
    marginBottom: 6,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
    letterSpacing: -0.2,
  },
  sheetSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetScrollContent: {
    padding: spacing.xl,
    gap: spacing.lg,
  },
  sheetFooter: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  toastAnchor: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 50,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#191B22',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radius.pill,
    maxWidth: 480,
    width: '100%',
    ...shadow.floating,
  },
  toastText: {
    color: '#F4F5F3',
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  toastActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toastSecondaryBtn: {
    color: colors.accent,
    fontSize: 12.5,
    fontWeight: '600',
  },
  toastActionBtn: {
    color: '#F5F5F7',
    fontSize: 12.5,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  segTrack: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  segItem: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.sm - 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segItemActive: {
    backgroundColor: colors.surface,
    ...shadow.subtle,
  },
  segLabel: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  segLabelActive: {
    color: colors.text,
    fontWeight: '600',
  },
});
