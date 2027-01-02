import { getEventGreeting } from './eventCycler';

export function getRotatingGreeting(
  displayName?: string | null,
  seedOffset: number = 0,
  now: Date = new Date()
): string {
  return getEventGreeting(displayName, seedOffset, now);
}
