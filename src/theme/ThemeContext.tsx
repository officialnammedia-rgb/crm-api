import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import {
  AppColors,
  DARK_COLORS,
  LIGHT_COLORS,
  setGlobalThemeColors,
  ThemeMode,
} from './tokens';

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  palette: AppColors;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const systemScheme = useColorScheme();
  const mode: ThemeMode = systemScheme === 'light' ? 'light' : 'dark';

  // Keep global token proxy aligned with the system appearance
  setGlobalThemeColors(mode);

  useEffect(() => {
    setGlobalThemeColors(mode);
  }, [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === 'dark',
      palette: mode === 'dark' ? DARK_COLORS : LIGHT_COLORS,
    }),
    [mode]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: 'dark',
      isDark: true,
      palette: DARK_COLORS,
    };
  }
  return ctx;
}
