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
}

export const THEMES: Record<ThemePreset, ThemePalette> = {
  stark: {
    id: 'stark',
    name: 'Stark Gold',
    shortLabel: 'STARK',
    desc: 'Classic J.A.R.V.I.S. gold + arc cyan',
    primaryHex: '#F2B64D',
    secondaryHex: '#45D9F5',
    alertHex: '#F05252',
    primaryRgb: [242, 182, 77],
    secondaryRgb: [69, 217, 245],
    alertRgb: [240, 82, 82],
  },
  crimson: {
    id: 'crimson',
    name: 'Ultron Crimson',
    shortLabel: 'CRIMSON',
    desc: 'Core crimson + solar amber',
    primaryHex: '#FF4F4F',
    secondaryHex: '#FFA05C',
    alertHex: '#FF2E63',
    primaryRgb: [255, 79, 79],
    secondaryRgb: [255, 160, 92],
    alertRgb: [255, 46, 99],
  },
  cobalt: {
    id: 'cobalt',
    name: 'Arc Cobalt',
    shortLabel: 'COBALT',
    desc: 'Reactor blue + ice platinum',
    primaryHex: '#4DA6FF',
    secondaryHex: '#7EF3FF',
    alertHex: '#FF5C6C',
    primaryRgb: [77, 166, 255],
    secondaryRgb: [126, 243, 255],
    alertRgb: [255, 92, 108],
  },
  emerald: {
    id: 'emerald',
    name: 'Quantum Emerald',
    shortLabel: 'EMERALD',
    desc: 'Neural emerald + crisp teal',
    primaryHex: '#2CE59B',
    secondaryHex: '#45E0F5',
    alertHex: '#FF6B6B',
    primaryRgb: [44, 229, 155],
    secondaryRgb: [69, 224, 245],
    alertRgb: [255, 107, 107],
  },
  violet: {
    id: 'violet',
    name: 'Nebula Violet',
    shortLabel: 'VIOLET',
    desc: 'Quantum violet + aurora rose',
    primaryHex: '#A78BFA',
    secondaryHex: '#F472B6',
    alertHex: '#FB7185',
    primaryRgb: [167, 139, 250],
    secondaryRgb: [244, 114, 182],
    alertRgb: [251, 113, 133],
  },
};

export const THEME_LIST: ThemePalette[] = [
  THEMES.stark,
  THEMES.crimson,
  THEMES.cobalt,
  THEMES.emerald,
  THEMES.violet,
];

export function getThemePalette(theme: ThemePreset): ThemePalette {
  return THEMES[theme] || THEMES.stark;
}
