import { TextStyle, ViewStyle } from 'react-native';

export const NormalColors = {
  // Canvas & Surfaces (Catppuccin Mocha Evolved — Rich Deep Depth)
  canvas: '#11111B', // Deep Crust Canvas
  canvasAlt: '#181825', // Mantle Surface
  surface: '#1E1E2E', // Base Card Surface
  surfaceElevated: '#24273A', // Interactive Elevated Tile
  surfacePill: '#313244', // Floating Pill & Chip Surface
  surfaceGlass: 'rgba(24, 24, 37, 0.94)', // Frosted Dock & Bar
  surfaceOverlay: 'rgba(17, 17, 27, 0.88)',

  // Hairline Borders
  border: '#313244',
  borderSubtle: 'rgba(49, 50, 68, 0.65)',
  borderAccent: 'rgba(203, 166, 247, 0.22)',

  // Primary & Vibrant Accents
  mauve: '#CBA6F7',
  mauveGlow: 'rgba(203, 166, 247, 0.22)',
  lavender: '#B4BEFE',
  pink: '#F5C2E7',
  peach: '#FAB387',
  sapphire: '#89B4FA',
  teal: '#94E2D5',
  green: '#A6E3A1',
  yellow: '#F9E2AF',
  red: '#F38BA8',

  // Typography
  textPrimary: '#CDD6F4',
  textSecondary: '#A6ADC8',
  textMuted: '#6C7086',
};

export type ThemeColors = typeof NormalColors;

export const ChristmasColors: ThemeColors = {
  // Winter-night pine & evergreen obsidian surfaces
  canvas: '#0A120F',
  canvasAlt: '#101C17',
  surface: '#15241E',
  surfaceElevated: '#1D3129',
  surfacePill: '#263F35',
  surfaceGlass: 'rgba(16, 28, 23, 0.95)',
  surfaceOverlay: 'rgba(10, 18, 15, 0.90)',

  // Pine & Frost Borders
  border: '#2B463B',
  borderSubtle: 'rgba(43, 70, 59, 0.72)',
  borderAccent: 'rgba(244, 209, 122, 0.32)',

  // Warm Cranberry, Pine & Frost Gold Accents (zero neon green)
  mauve: '#E05A5A',
  mauveGlow: 'rgba(224, 90, 90, 0.24)',
  lavender: '#E6C07B',
  pink: '#E88585',
  peach: '#E6C07B',
  sapphire: '#7CB8A4',
  teal: '#4A9E74',
  green: '#4A9E74',
  yellow: '#E6C07B',
  red: '#E05A5A',

  // Frost-White High Contrast Typography
  textPrimary: '#F2EFE9',
  textSecondary: '#A9B4AF',
  textMuted: '#72827B',
};

export const Colors = NormalColors;

export function getThemeColors(isChristmas: boolean): ThemeColors {
  return isChristmas ? ChristmasColors : NormalColors;
}

export const Typography = {
  heroTitle: {
    color: Colors.textPrimary,
    fontSize: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.7,
  } satisfies TextStyle,

  titleLarge: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  } satisfies TextStyle,

  titleMedium: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '600' as const,
    letterSpacing: -0.3,
  } satisfies TextStyle,

  body: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '400' as const,
  } satisfies TextStyle,

  caption: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '400' as const,
  } satisfies TextStyle,

  timestamp: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '500' as const,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  badge: {
    color: Colors.sapphire,
    fontSize: 11,
    fontWeight: '600' as const,
    letterSpacing: 0.2,
  } satisfies TextStyle,
};

export const CardStyles = {
  card: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 16,
  } satisfies ViewStyle,

  pill: {
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
  } satisfies ViewStyle,
};
