import { usePlayer } from '../context/PlayerContext';
import { getThemeColors, ThemeColors } from '../theme/catppuccin';

export function useAppTheme(): { colors: ThemeColors; isChristmas: boolean } {
  const { settings } = usePlayer();
  const isChristmas = settings.christmasTheme !== false;
  return {
    colors: getThemeColors(isChristmas),
    isChristmas,
  };
}
