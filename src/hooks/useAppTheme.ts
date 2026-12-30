import { usePlayer } from '../context/PlayerContext';
import { getThemeColors, ThemeColors } from '../theme/catppuccin';

export function useAppTheme(): { colors: ThemeColors; isNewYear: boolean } {
  const { settings } = usePlayer();
  const isNewYear = settings.newYearTheme !== false;
  return {
    colors: getThemeColors(isNewYear),
    isNewYear,
  };
}
