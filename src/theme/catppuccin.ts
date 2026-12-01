import { TextStyle, ViewStyle } from 'react-native';

export const Colors = {
  // Canvas & Surfaces (Catppuccin Mocha Evolved — Rich Deep Depth)
  canvas: '#11111B', // Deep Crust Canvas
  canvasAlt: '#181825', // Mantle Surface
  surface: '#1E1E2E', // Base Card Surface
  surfaceElevated: '#26273A', // Interactive Elevated Tile
  surfacePill: '#313244', // Floating Pill & Chip Surface
  surfaceGlass: 'rgba(20, 20, 32, 0.94)', // Frosted Dock & Bar
  surfaceOverlay: 'rgba(17, 17, 27, 0.88)',

  // Hairline Borders
  border: 'rgba(205, 214, 244, 0.10)',
  borderSubtle: 'rgba(205, 214, 244, 0.06)',
  borderAccent: 'rgba(203, 166, 247, 0.28)',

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
