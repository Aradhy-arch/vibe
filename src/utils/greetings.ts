import { getEventGreeting } from './eventCycler';

/**
 * Rotating greetings combining time-of-day context, display name, and active date-based event.
 */
export function getRotatingGreeting(
  displayName?: string | null,
  seedOffset: number = 0,
  _newYearMode?: boolean
): string {
  return getEventGreeting(displayName, seedOffset);
}
