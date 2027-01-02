import { TextStyle, ViewStyle } from 'react-native';
import type { VibeEventId } from '../utils/eventCycler';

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

export const NewYear2027Colors: ThemeColors = {
  // Catppuccin Mocha Mauve + Lavender & Rosewater New Year 2027 accents
  canvas: '#11111B',
  canvasAlt: '#181825',
  surface: '#1E1E2E',
  surfaceElevated: '#24273A',
  surfacePill: '#313244',
  surfaceGlass: 'rgba(24, 24, 37, 0.94)',
  surfaceOverlay: 'rgba(17, 17, 27, 0.88)',

  // Hairline Borders
  border: '#313244',
  borderSubtle: 'rgba(49, 50, 68, 0.65)',
  borderAccent: 'rgba(249, 226, 175, 0.36)',

  // Mauve, Champagne Gold & Rosewater Accents
  mauve: '#CBA6F7',
  mauveGlow: 'rgba(203, 166, 247, 0.24)',
  lavender: '#B4BEFE',
  pink: '#F5C2E7',
  peach: '#F5E0DC',
  sapphire: '#B4BEFE',
  teal: '#94E2D5',
  green: '#A6E3A1',
  yellow: '#F9E2AF',
  red: '#F38BA8',

  // Typography
  textPrimary: '#CDD6F4',
  textSecondary: '#A6ADC8',
  textMuted: '#6C7086',
};

export const Colors = NormalColors;

export function getThemeColors(isNewYear: boolean): ThemeColors {
  return isNewYear ? NewYear2027Colors : NormalColors;
}

export function getThemeColorsForEvent(eventId: VibeEventId): ThemeColors {
  switch (eventId) {
    case 'new_year':
      return NewYear2027Colors;
    case 'diwali':
    case 'makar_sankranti':
      return {
        ...NormalColors,
        borderAccent: 'rgba(249, 226, 175, 0.36)',
        peach: '#FAB387',
        yellow: '#F9E2AF',
      };
    case 'diwali_halloween_fusion':
    case 'halloween':
    case 'raksha_bandhan':
      return {
        ...NormalColors,
        borderAccent: 'rgba(250, 179, 135, 0.38)',
        peach: '#FAB387',
        yellow: '#F9E2AF',
        mauveGlow: 'rgba(250, 179, 135, 0.18)',
      };
    case 'valentines_day':
    case 'holi':
      return {
        ...NormalColors,
        borderAccent: 'rgba(245, 194, 231, 0.36)',
        pink: '#F5C2E7',
        mauveGlow: 'rgba(245, 194, 231, 0.22)',
      };
    case 'independence_day':
    case 'christmas':
      return {
        ...NormalColors,
        borderAccent: 'rgba(166, 227, 161, 0.32)',
        green: '#A6E3A1',
      };
    default:
      return NormalColors;
  }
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
