import '@/global.css';

import { Platform, useColorScheme } from 'react-native';

/**
 * Warm "ops ledger" palette: paper background, ink text, one green for done,
 * amber for overdue. Partner colours come from household_members.color.
 */
const light = {
  bg: '#F5F2EC',
  surface: '#FFFFFF',
  surfaceAlt: '#EDE8DF',
  border: '#E2DBCF',
  text: '#1C1B19',
  textMuted: '#6E6A62',
  textFaint: '#A29C91',
  accent: '#1F5C4A',
  accentSoft: '#DCEBE3',
  done: '#2F7D5B',
  doneSoft: '#D6EDE1',
  skip: '#8A847A',
  caution: '#A8861A',
  warn: '#B8661F',
  warnSoft: '#F6E5D2',
  danger: '#B3423A',
  onAccent: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#141412',
  surface: '#1E1D1A',
  surfaceAlt: '#282723',
  border: '#33312C',
  text: '#F1EEE7',
  textMuted: '#A9A397',
  textFaint: '#6F6A61',
  accent: '#6CC2A0',
  accentSoft: '#1F3A30',
  done: '#5BBE8E',
  doneSoft: '#1E3A2D',
  skip: '#8A847A',
  caution: '#D9BC55',
  warn: '#E59A55',
  warnSoft: '#3D2C1C',
  danger: '#E2756C',
  onAccent: '#0E1F19',
};

export type Palette = typeof light;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MAX_WIDTH = 640;

export const fonts = {
  body: Platform.select({ web: 'var(--font-display)', ios: 'System', default: undefined }),
  mono: Platform.select({ web: 'var(--font-mono)', ios: 'Menlo', default: 'monospace' }),
};
