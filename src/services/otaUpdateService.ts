import { Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { getPlaybackState } from '../../modules/vibe-audio';
import { getSettingValue, setSettingValue } from '../db/database';

const LAST_OTA_CHECK_KEY = 'last_eas_ota_check_at';
const CHECK_INTERVAL_MS = 48 * 60 * 60 * 1000;
const SESSION_MIN_RETRY_MS = 60 * 1000;

let inFlightOtaPromise: Promise<boolean> | null = null;
let lastAttemptedInSessionMs = 0;
let hasStagedUpdateForNextLaunch = false;

export interface SilentOtaOptions {
  isPlaybackActive?: () => boolean;
}

export function isOtaUpdatesSupported(): boolean {
  if (Platform.OS === 'web' || __DEV__) return false;
  try {
    return Boolean(
      Updates &&
        Updates.isEnabled &&
        typeof Updates.checkForUpdateAsync === 'function' &&
        typeof Updates.fetchUpdateAsync === 'function' &&
        typeof Updates.reloadAsync === 'function'
    );
  } catch {
    return false;
  }
}

async function isAudioCurrentlyPlaying(options?: SilentOtaOptions): Promise<boolean> {
  try {
    if (options?.isPlaybackActive?.()) {
      return true;
    }
    const state = await getPlaybackState();
    return Boolean(state?.isPlaying);
  } catch {
    return false;
  }
}

/**
 * Checks for an EAS OTA update silently if 48+ hours have elapsed since the last check.
 * Downloads any available update quietly in the background and applies immediately when idle,
 * or stages seamlessly for the next app launch if audio playback is active.
 */
export async function checkForSilentOtaUpdateIfDue(
  options?: SilentOtaOptions
): Promise<boolean> {
  if (!isOtaUpdatesSupported() || hasStagedUpdateForNextLaunch) return false;

  const now = Date.now();
  if (now - lastAttemptedInSessionMs < SESSION_MIN_RETRY_MS) {
    return false;
  }

  if (inFlightOtaPromise) {
    return inFlightOtaPromise;
  }

  inFlightOtaPromise = (async () => {
    try {
      const rawLast = await getSettingValue(LAST_OTA_CHECK_KEY);
      const lastCheckMs = rawLast ? parseInt(rawLast, 10) : 0;

      if (Number.isFinite(lastCheckMs) && lastCheckMs > 0 && now - lastCheckMs < CHECK_INTERVAL_MS) {
        return false;
      }

      lastAttemptedInSessionMs = now;
      const checkResult = await Updates.checkForUpdateAsync();
      await setSettingValue(LAST_OTA_CHECK_KEY, String(Date.now()));

      if (!checkResult?.isAvailable) {
        return false;
      }

      const fetchResult = await Updates.fetchUpdateAsync();
      if (!fetchResult?.isNew) {
        return false;
      }

      // Apply automatically unless playback is active so music is never interrupted
      const playing = await isAudioCurrentlyPlaying(options);
      if (playing) {
        hasStagedUpdateForNextLaunch = true;
        return true;
      }

      await Updates.reloadAsync();
      return true;
    } catch {
      return false;
    } finally {
      inFlightOtaPromise = null;
    }
  })();

  return inFlightOtaPromise;
}
