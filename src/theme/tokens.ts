import { Platform } from 'react-native';

export type ThemeMode = 'dark' | 'light';

export const DARK_COLORS = {
  // True Apple OLED Obsidian neutrals
  bg: '#040406',
  surface: '#0D0E12',
  surfaceMuted: '#171920',
  surfaceSubtle: '#111218',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',

  // Crisp Apple SF-style typography (true Apple dark-mode neutrals)
  text: '#F5F5F7',
  textSecondary: 'rgba(235, 235, 245, 0.64)',
  textMuted: 'rgba(235, 235, 245, 0.42)',
  textInverse: '#08080A',

  // Signature accents (Apple HIG system green = paid, clean monochrome/orchid reserved sparingly)
  accent: '#E07AB2',
  accentHover: '#EC93C4',
  accentSoft: 'rgba(224, 122, 178, 0.14)',
  accentBorder: 'rgba(224, 122, 178, 0.28)',

  // Ambient glow card anchors
  orchid: '#C84B93',
  sapphire: '#4D7CFE',
  ember: '#EA6A2C',
  emerald: '#30D158',

  // Semantic tones (Apple HIG dark-mode system colors)
  paidText: '#30D158',
  paidBg: 'rgba(48, 209, 88, 0.14)',
  paidDot: '#30D158',

  dueText: '#FF9F0A',
  dueBg: 'rgba(255, 159, 10, 0.14)',
  dueDot: '#FF9F0A',

  unpaidText: '#FF453A',
  unpaidBg: 'rgba(255, 69, 58, 0.14)',
  unpaidDot: '#FF453A',

  advanceText: '#64D2FF',
  advanceBg: 'rgba(100, 210, 255, 0.14)',
  advanceDot: '#64D2FF',

  offlineText: '#D6D3CD',
  offlineBg: 'rgba(255, 255, 255, 0.08)',

  onlineText: '#93C5FD',
  onlineBg: 'rgba(77, 124, 254, 0.14)',

  overlay: 'rgba(0, 0, 0, 0.68)',
};

export const LIGHT_COLORS: typeof DARK_COLORS = {
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceMuted: '#ECECF1',
  surfaceSubtle: '#F8F8FA',
  border: 'rgba(17, 19, 21, 0.08)',
  borderStrong: 'rgba(17, 19, 21, 0.15)',

  text: '#111315',
  textSecondary: 'rgba(17, 19, 21, 0.66)',
  textMuted: 'rgba(17, 19, 21, 0.44)',
  textInverse: '#FFFFFF',

  accent: '#A8387A',
  accentHover: '#8F2D67',
  accentSoft: 'rgba(168, 56, 122, 0.10)',
  accentBorder: 'rgba(168, 56, 122, 0.22)',

  orchid: '#C84B93',
  sapphire: '#2563EB',
  ember: '#EA580C',
  emerald: '#34C759',

  paidText: '#248A3D',
  paidBg: 'rgba(52, 199, 89, 0.12)',
  paidDot: '#34C759',

  dueText: '#C93400',
  dueBg: 'rgba(255, 149, 0, 0.12)',
  dueDot: '#FF9500',

  unpaidText: '#D70015',
  unpaidBg: 'rgba(255, 59, 48, 0.10)',
  unpaidDot: '#FF3B30',

  advanceText: '#1D4ED8',
  advanceBg: 'rgba(37, 99, 235, 0.10)',
  advanceDot: '#2563EB',

  offlineText: '#44403C',
  offlineBg: 'rgba(17, 19, 21, 0.06)',

  onlineText: '#1D4ED8',
  onlineBg: 'rgba(37, 99, 235, 0.10)',

  overlay: 'rgba(0, 0, 0, 0.36)',
};

export type AppColors = typeof DARK_COLORS;

/** Default active palette (flagship Apple Obsidian Dark). */
export const colors: AppColors = { ...DARK_COLORS };

export function setGlobalThemeColors(mode: ThemeMode) {
  const next = mode === 'dark' ? DARK_COLORS : LIGHT_COLORS;
  Object.assign(colors, next);
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 22,
  xl: 28,
  pill: 999,
};

export const typography = {
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  }),
  tabular: {
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },
};

export const shadow = {
  none: {},
  subtle: Platform.select({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
    },
    android: {
      elevation: 2,
    },
    default: {
      boxShadow: '0 2px 10px rgba(0, 0, 0, 0.22)',
    },
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.55,
      shadowRadius: 24,
    },
    android: {
      elevation: 10,
    },
    default: {
      boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
    },
  }),
};
