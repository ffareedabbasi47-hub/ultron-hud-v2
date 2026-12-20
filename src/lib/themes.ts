import type { ThemePreset } from '../types/ultron';

export interface ThemePalette {
  id: ThemePreset;
  name: string;
  shortLabel: string;
  desc: string;
  primaryHex: string;
  secondaryHex: string;
  alertHex: string;
  primaryRgb: readonly [number, number, number];
  secondaryRgb: readonly [number, number, number];
  alertRgb: readonly [number, number, number];
  sentinelFilter: string;
}

/**
 * Exact 7 official accent themes from OpenUltron (UltronPage.tsx ACCENTS).
 */
export const THEMES: Record<ThemePreset, ThemePalette> = {
  ultron: {
    id: 'ultron',
    name: 'Ultron Red',
    shortLabel: 'ULTRON',
    desc: 'OpenUltron native red-gold core',
    primaryHex: '#FF2A1F',
    secondaryHex: '#FF8A3D',
    alertHex: '#FF2E63',
    primaryRgb: [255, 42, 31],
    secondaryRgb: [255, 138, 61],
    alertRgb: [255, 46, 99],
    sentinelFilter: 'none',
  },
  neon: {
    id: 'neon',
    name: 'Neon Blue',
    shortLabel: 'NEON',
    desc: 'OpenUltron electric blue',
    primaryHex: '#2F9BFF',
    secondaryHex: '#7CE0FF',
    alertHex: '#FF5C6C',
    primaryRgb: [47, 155, 255],
    secondaryRgb: [124, 224, 255],
    alertRgb: [255, 92, 108],
    sentinelFilter: 'hue-rotate(208deg) saturate(1.15) brightness(1.05)',
  },
  arc: {
    id: 'arc',
    name: 'Arc Cyan',
    shortLabel: 'ARC',
    desc: 'Stark Mark VII arc reactor cyan',
    primaryHex: '#3EE6FF',
    secondaryHex: '#A8F5FF',
    alertHex: '#FF5C6C',
    primaryRgb: [62, 230, 255],
    secondaryRgb: [168, 245, 255],
    alertRgb: [255, 92, 108],
    sentinelFilter: 'hue-rotate(188deg) saturate(1.08) brightness(1.06)',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    shortLabel: 'CRIMSON',
    desc: 'Deep ruby crimson pulse',
    primaryHex: '#FF4D5E',
    secondaryHex: '#FF9EAA',
    alertHex: '#FF2E63',
    primaryRgb: [255, 77, 94],
    secondaryRgb: [255, 158, 170],
    alertRgb: [255, 46, 99],
    sentinelFilter: 'hue-rotate(344deg) saturate(1.05) brightness(1.02)',
  },
  gold: {
    id: 'gold',
    name: 'Stark Gold',
    shortLabel: 'GOLD',
    desc: 'Classic J.A.R.V.I.S. amber gold',
    primaryHex: '#FFC247',
    secondaryHex: '#45D9F5',
    alertHex: '#F05252',
    primaryRgb: [255, 194, 71],
    secondaryRgb: [69, 217, 245],
    alertRgb: [240, 82, 82],
    sentinelFilter: 'hue-rotate(38deg) saturate(0.95) brightness(1.06)',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald',
    shortLabel: 'EMERALD',
    desc: 'Bio-neural emerald green',
    primaryHex: '#3DFFA8',
    secondaryHex: '#45E0F5',
    alertHex: '#FF6B6B',
    primaryRgb: [61, 255, 168],
    secondaryRgb: [69, 224, 245],
    alertRgb: [255, 107, 107],
    sentinelFilter: 'hue-rotate(142deg) saturate(1.02) brightness(1.04)',
  },
  violet: {
    id: 'violet',
    name: 'Violet',
    shortLabel: 'VIOLET',
    desc: 'Quantum void violet',
    primaryHex: '#B388FF',
    secondaryHex: '#F472B6',
    alertHex: '#FB7185',
    primaryRgb: [179, 136, 255],
    secondaryRgb: [244, 114, 182],
    alertRgb: [251, 113, 133],
    sentinelFilter: 'hue-rotate(278deg) saturate(1.08) brightness(1.06)',
  },
};

export const THEME_LIST: ThemePalette[] = [
  THEMES.ultron,
  THEMES.neon,
  THEMES.arc,
  THEMES.crimson,
  THEMES.gold,
  THEMES.emerald,
  THEMES.violet,
];

export function getThemePalette(theme: ThemePreset): ThemePalette {
  return THEMES[theme] || THEMES.ultron;
}
