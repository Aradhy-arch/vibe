import { useMemo } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { getThemeColorsForEvent, ThemeColors } from '../theme/catppuccin';
import { getActiveEvent, VibeEventConfig } from '../utils/eventCycler';

export function useAppTheme(): {
  colors: ThemeColors;
  isNewYear: boolean;
  activeEvent: VibeEventConfig;
  effectsEnabled: boolean;
} {
  const { settings } = usePlayer();
  const effectsEnabled = settings.newYearTheme !== false;
  const activeEvent = useMemo(() => getActiveEvent(), []);
  const effectiveId = effectsEnabled ? activeEvent.id : 'default';

  return {
    colors: getThemeColorsForEvent(effectiveId),
    isNewYear: effectsEnabled && activeEvent.id === 'new_year',
    activeEvent,
    effectsEnabled,
  };
}
