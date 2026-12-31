import { useColorScheme } from 'react-native';

export interface AppPalette {
  readonly isDark: boolean;
  readonly background: string;
  readonly surface: string;
  readonly surfaceSubtle: string;
  readonly text: string;
  readonly textSecondary: string;
  readonly border: string;
  readonly primary: string;
  readonly primaryMuted: string;
  readonly primaryText: string;
  readonly success: string;
  readonly successMuted: string;
  readonly danger: string;
  readonly dangerMuted: string;
  readonly warning: string;
  readonly warningMuted: string;
}

export const LightPalette: AppPalette = {
  isDark: false,
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#475569',
  border: '#CBD5E1',
  primary: '#1D4ED8',
  primaryMuted: '#DBEAFE',
  primaryText: '#FFFFFF',
  success: '#15803D',
  successMuted: '#DCFCE7',
  danger: '#B91C1C',
  dangerMuted: '#FEE2E2',
  warning: '#B45309',
  warningMuted: '#FEF3C7',
};

export const DarkPalette: AppPalette = {
  isDark: true,
  background: '#0B1120',
  surface: '#111827',
  surfaceSubtle: '#1E293B',
  border: '#334155',
  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  primary: '#3B82F6',
  primaryMuted: '#1E3A8A',
  primaryText: '#FFFFFF',
  success: '#22C55E',
  successMuted: '#14532D',
  danger: '#F87171',
  dangerMuted: '#7F1D1D',
  warning: '#FBBF24',
  warningMuted: '#78350F',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const MIN_TOUCH_TARGET = 44;

export function useAppTheme(): AppPalette {
  const scheme = useColorScheme();
  return scheme === 'dark' ? DarkPalette : LightPalette;
}
