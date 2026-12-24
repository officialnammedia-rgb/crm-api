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

  // Crisp Apple SF-style typography
  text: '#F5F5F7',
  textSecondary: 'rgba(245, 245, 247, 0.68)',
  textMuted: 'rgba(245, 245, 247, 0.44)',
  textInverse: '#08080A',

  // Signature Obsidian accents (plum orchid, sapphire, ember, emerald)
  accent: '#E07AB2',
  accentHover: '#EC93C4',
  accentSoft: 'rgba(224, 122, 178, 0.14)',
  accentBorder: 'rgba(224, 122, 178, 0.28)',

  // Ambient glow card anchors
  orchid: '#C84B93',
  sapphire: '#4D7CFE',
  ember: '#EA6A2C',
  emerald: '#34D399',

  // Semantic tones (calm, luminous on dark obsidian)
  paidText: '#6EE7B7',
  paidBg: 'rgba(52, 211, 153, 0.13)',
  paidDot: '#34D399',

  dueText: '#FDBA74',
  dueBg: 'rgba(234, 106, 44, 0.14)',
  dueDot: '#FB923C',

  unpaidText: '#FCA5A5',
  unpaidBg: 'rgba(248, 113, 113, 0.14)',
  unpaidDot: '#F87171',

  advanceText: '#93C5FD',
  advanceBg: 'rgba(77, 124, 254, 0.14)',
  advanceDot: '#60A5FA',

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
  emerald: '#059669',

  paidText: '#047857',
  paidBg: 'rgba(5, 150, 105, 0.10)',
  paidDot: '#10B981',

  dueText: '#C2410C',
  dueBg: 'rgba(234, 88, 12, 0.10)',
  dueDot: '#EA580C',

  unpaidText: '#B91C1C',
  unpaidBg: 'rgba(220, 38, 38, 0.10)',
  unpaidDot: '#DC2626',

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
