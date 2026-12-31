import * as Updates from 'expo-updates';
import { getSettingValue, setSettingValue } from '../db/database';

const LAST_OTA_CHECK_KEY = 'last_eas_ota_check_at';
const CHECK_INTERVAL_MS = 48 * 60 * 60 * 1000;
const SESSION_MIN_RETRY_MS = 60 * 1000;

let inFlightOtaPromise: Promise<boolean> | null = null;
let lastAttemptedInSessionMs = 0;

/**
 * Checks for an EAS OTA update silently if 48+ hours have elapsed since the last check.
 * Downloads any available update quietly in the background and returns true when ready to apply.
 */
export async function checkForSilentOtaUpdateIfDue(): Promise<boolean> {
  if (!Updates.isEnabled) return false;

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

      if (!checkResult.isAvailable) {
        return false;
      }

      const fetchResult = await Updates.fetchUpdateAsync();
      return Boolean(fetchResult.isNew);
    } catch {
      return false;
    } finally {
      inFlightOtaPromise = null;
    }
  })();

  return inFlightOtaPromise;
}

export async function reloadAppliedOtaUpdate(): Promise<void> {
  await Updates.reloadAsync();
}
