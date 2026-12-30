import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow, spacing, typography } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { ToastState } from '../types/crm';

export const HairlineCard: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}> = ({ children, style, padded = true }) => {
  const { palette } = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.borderStrong,
        },
        padded && { padding: spacing.lg },
        style,
      ]}
    >
      {children}
    </View>
  );
};

export const SectionLabel: React.FC<{
  title: string;
  rightText?: string;
  onRightPress?: () => void;
  style?: ViewStyle;
}> = ({ title, rightText, onRightPress, style }) => {
  const { palette } = useTheme();
  return (
    <View style={[styles.sectionRow, style]}>
      <Text style={[styles.sectionTitle, { color: palette.textMuted }]}>
        {title}
      </Text>
      {rightText ? (
        <TouchableOpacity
          onPress={onRightPress}
          disabled={!onRightPress}
          hitSlop={8}
          activeOpacity={0.65}
        >
          <Text style={[styles.sectionAction, { color: palette.emerald }]}>
            {rightText}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export const ThinBar: React.FC<{
  progress: number; // 0..100
  color?: string;
  trackColor?: string;
  height?: number;
}> = ({
  progress,
  color = colors.emerald,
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
}> = ({ label, count, active = false, onPress, dotColor, compact = false }) => {
  const { isDark, palette } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.72}
      style={[
        styles.chip,
        {
          backgroundColor: active ? palette.text : palette.surface,
          borderColor: active ? palette.text : palette.borderStrong,
        },
        compact && styles.chipCompact,
      ]}
    >
      {dotColor ? (
        <View
          style={[
            styles.chipDot,
            { backgroundColor: active ? palette.textInverse : dotColor },
          ]}
        />
      ) : null}
      <Text
        style={[
          styles.chipText,
          { color: active ? palette.textInverse : palette.textSecondary },
          compact && { fontSize: 12.5 },
          active && { fontWeight: '600' },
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
            {
              color: active
                ? isDark
                  ? 'rgba(8, 8, 10, 0.56)'
                  : 'rgba(255, 255, 255, 0.72)'
                : palette.textMuted,
            },
          ]}
        >
          {count}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
};

export const MinimalSwitch: React.FC<{
  value: boolean;
  onValueChange: (val: boolean) => void;
  disabled?: boolean;
}> = ({ value, onValueChange, disabled }) => {
  const { isDark, palette } = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: isDark ? '#2C2C2E' : '#E5E5EA', true: palette.emerald }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={isDark ? '#2C2C2E' : '#E5E5EA'}
    />
  );
};

export const EmptyState: React.FC<{
  icon: keyof typeof Feather.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, title, subtitle, actionLabel, onAction }) => (
  <View style={styles.emptyWrap}>
    <View style={styles.emptyIconBox}>
      <Feather name={icon} size={20} color={colors.textMuted} />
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

/**
 * Apple HIG–inspired draggable Bottom Sheet:
 * - Slides up to 80% height by default (or maxHeightPct when specified).
 * - Drag the top grabber/header UP to expand to 100% full screen.
 * - Drag DOWN to collapse to 80%, or drag past threshold to dismiss cleanly.
 * - Tap the grabber pill to toggle 80% ↔ Full screen.
 */
export const SheetModal: React.FC<{
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeightPct?: `${number}%`;
  /** Default detent fraction of window height (Apple-style 0.8 = 80%). */
  initialHeightRatio?: number;
  /** Allow dragging up to 100% full screen. */
  allowExpandFull?: boolean;
}> = ({
  visible,
  onClose,
  title,
  subtitle,
  headerRight,
  children,
  footer,
  maxHeightPct,
  initialHeightRatio,
  allowExpandFull = true,
}) => {
  const insets = useSafeAreaInsets();
  const { isDark, palette } = useTheme();
  const { height: winHeight } = useWindowDimensions();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasVisibleRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const parsedRatio = useMemo(() => {
    if (initialHeightRatio) return initialHeightRatio;
    if (maxHeightPct) {
      const n = Number(maxHeightPct.replace('%', ''));
      if (Number.isFinite(n) && n > 20 && n <= 100) return n / 100;
    }
    return 0.8; // Crisp Apple 80% detent
  }, [initialHeightRatio, maxHeightPct]);

  const defaultHeight = Math.round(winHeight * parsedRatio);
  const fullHeight = winHeight;

  const heightAnim = useRef(new Animated.Value(defaultHeight)).current;
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const isExpandedRef = useRef(false);
  const dragStartHeightRef = useRef(defaultHeight);
  const [isFull, setIsFull] = useState(false);

  const animateToHeight = (target: number, onDone?: () => void) => {
    const full = target >= fullHeight - 24;
    isExpandedRef.current = full;
    setIsFull(full);
    Animated.spring(heightAnim, {
      toValue: target,
      damping: 28,
      stiffness: 290,
      mass: 0.9,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && onDone) onDone();
    });
  };

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      isExpandedRef.current = false;
      setIsFull(false);
      heightAnim.setValue(0);
      backdropAnim.setValue(0);
      Animated.parallel([
        Animated.spring(heightAnim, {
          toValue: defaultHeight,
          damping: 28,
          stiffness: 280,
          mass: 0.9,
          useNativeDriver: false,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (visible && wasVisibleRef.current) {
      heightAnim.setValue(isExpandedRef.current ? fullHeight : defaultHeight);
    }
    wasVisibleRef.current = visible;
  }, [visible, defaultHeight, fullHeight]);

  const closeAnimated = () => {
    Animated.parallel([
      Animated.timing(heightAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: false,
      }),
      Animated.timing(backdropAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (mountedRef.current) onCloseRef.current();
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderGrant: () => {
          dragStartHeightRef.current = isExpandedRef.current
            ? fullHeight
            : defaultHeight;
        },
        onPanResponderMove: (_, gesture) => {
          const next = dragStartHeightRef.current - gesture.dy;
          const maxH = allowExpandFull ? fullHeight : defaultHeight + 24;
          const clamped = Math.max(80, Math.min(maxH, next));
          heightAnim.setValue(clamped);
        },
        onPanResponderRelease: (_, gesture) => {
          const current = dragStartHeightRef.current - gesture.dy;
          const vy = gesture.vy;

          // Strong downward flick -> collapse or dismiss
          if (vy > 0.9) {
            if (isExpandedRef.current) {
              animateToHeight(defaultHeight);
            } else {
              closeAnimated();
            }
            return;
          }

          // Strong upward flick -> expand full
          if (allowExpandFull && vy < -0.75) {
            animateToHeight(fullHeight);
            return;
          }

          // Snap by position
          if (allowExpandFull && current > defaultHeight + (fullHeight - defaultHeight) * 0.4) {
            animateToHeight(fullHeight);
          } else if (current < defaultHeight * 0.62) {
            closeAnimated();
          } else {
            animateToHeight(defaultHeight);
          }
        },
      }),
    [allowExpandFull, defaultHeight, fullHeight]
  );

  const toggleDetent = () => {
    if (!allowExpandFull) return;
    if (isExpandedRef.current) {
      animateToHeight(defaultHeight);
    } else {
      animateToHeight(fullHeight);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent
      onRequestClose={closeAnimated}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.sheetRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[styles.sheetBackdrop, { opacity: backdropAnim, backgroundColor: palette.overlay }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeAnimated} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: palette.bg,
              borderColor: palette.borderStrong,
              height: heightAnim,
              borderTopLeftRadius: isFull ? 0 : radius.xl,
              borderTopRightRadius: isFull ? 0 : radius.xl,
              paddingTop: isFull ? insets.top : 0,
              paddingBottom: footer ? 0 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          {/* Draggable top zone (grabber + header) */}
          <View
            {...panResponder.panHandlers}
            style={[
              styles.sheetDragZone,
              {
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <TouchableOpacity
              onPress={toggleDetent}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 48, right: 48 }}
              accessibilityLabel={
                isFull ? 'Collapse sheet to 80 percent' : 'Expand sheet to full screen'
              }
              style={styles.grabberWrap}
            >
              <View
                style={[
                  styles.sheetHandle,
                  {
                    backgroundColor: isDark
                      ? 'rgba(235, 235, 245, 0.28)'
                      : 'rgba(17, 19, 21, 0.22)',
                  },
                ]}
              />
            </TouchableOpacity>

            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[styles.sheetTitle, { color: palette.text }]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text
                    style={[styles.sheetSubtitle, { color: palette.textMuted }]}
                    numberOfLines={1}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {headerRight}
              <TouchableOpacity
                onPress={closeAnimated}
                style={[styles.closeBtn, { backgroundColor: palette.surfaceMuted }]}
                hitSlop={10}
                activeOpacity={0.7}
                accessibilityLabel="Close"
              >
                <Feather name="x" size={17} color={palette.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={[
                styles.sheetFooter,
                {
                  backgroundColor: palette.surface,
                  borderTopColor: palette.border,
                  paddingBottom: Math.max(insets.bottom, 14),
                },
              ]}
            >
              {footer}
            </View>
          ) : null}
        </Animated.View>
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
}) => {
  const { palette } = useTheme();
  return (
    <View style={[styles.segTrack, { backgroundColor: palette.surfaceMuted }]}>
      {items.map((item) => {
        const active = item.key === value;
        return (
          <TouchableOpacity
            key={item.key}
            onPress={() => onChange(item.key)}
            activeOpacity={0.78}
            style={[
              styles.segItem,
              active && [styles.segItemActive, { backgroundColor: palette.surface }],
            ]}
          >
            <Text
              style={[
                styles.segLabel,
                { color: active ? palette.text : palette.textMuted },
                active && { fontWeight: '600' },
              ]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.45,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  sectionAction: {
    fontSize: 13.5,
    fontWeight: '500',
    color: colors.emerald,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  chipCompact: {
    paddingHorizontal: 11,
    paddingVertical: 6,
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
    fontSize: 13.5,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.textInverse,
    fontWeight: '600',
  },
  chipCount: {
    fontSize: 12.5,
    fontWeight: '500',
    color: colors.textMuted,
  },
  chipCountActive: {
    color: 'rgba(8, 8, 10, 0.56)',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: spacing.xxl,
  },
  emptyIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyBtn: {
    marginTop: spacing.lg,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  emptyBtnText: {
    fontSize: 14,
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
    overflow: 'hidden',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  sheetDragZone: {
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  sheetHandle: {
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(235, 235, 245, 0.28)',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing.xl,
    paddingTop: 6,
    paddingBottom: 14,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.35,
  },
  sheetSubtitle: {
    fontSize: 13,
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
    flex: 1,
  },
  sheetScrollContent: {
    padding: spacing.xl,
    paddingBottom: 36,
    gap: spacing.lg,
  },
  sheetFooter: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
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
    backgroundColor: '#1C1C1E',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.pill,
    maxWidth: 480,
    width: '100%',
    ...shadow.floating,
  },
  toastText: {
    color: '#F5F5F7',
    fontSize: 13.5,
    fontWeight: '500',
    flex: 1,
  },
  toastActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toastSecondaryBtn: {
    color: colors.emerald,
    fontSize: 13,
    fontWeight: '600',
  },
  toastActionBtn: {
    color: '#F5F5F7',
    fontSize: 13,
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
    paddingVertical: 8,
    borderRadius: radius.sm - 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segItemActive: {
    backgroundColor: colors.surface,
    ...shadow.subtle,
  },
  segLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textMuted,
  },
  segLabelActive: {
    color: colors.text,
    fontWeight: '600',
  },
});
