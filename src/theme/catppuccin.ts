import { TextStyle, ViewStyle } from 'react-native';

export const Colors = {
  // Canvas & Backgrounds
  canvas: '#1E1E2E', // Deep Velvet Slate
  surface: '#2A2B3C', // Elevated Card Surface
  surfacePill: '#313244', // Floating Pill Surface
  surfaceOverlay: 'rgba(30, 30, 46, 0.88)', // Frosted overlay

  // Hairline Borders
  border: '#45475A', // Crisp 1px hairline border
  borderSubtle: '#36384A',

  // Primary Accent
  mauve: '#CBA6F7', // Mauve: Active playback, scrubbers, switches, primary actions
  mauveGlow: 'rgba(203, 166, 247, 0.25)',

  // Secondary Accents
  peach: '#FAB387', // Warm highlights, undo toasts
  sapphire: '#89B4FA', // Metadata badges
  green: '#A6E3A1', // Active states, confirmations
  red: '#F38BA8', // Destructive actions

  // Typography
  textPrimary: '#CDD6F4', // High contrast title & body
  textSecondary: '#A6ADC8', // Artist, secondary labels
  textMuted: '#6C7086', // Placeholders, timestamps, borders
};

export const Typography = {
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

  // Tabular figures for timestamps (prevents digit-jitter during playback)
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
