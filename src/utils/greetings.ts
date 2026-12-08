/**
 * Rotating Claude-style greetings combining time-of-day context with optional display name.
 */
export function getRotatingGreeting(displayName?: string | null, seedOffset: number = 0): string {
  const name = (displayName || '').trim();
  const suffix = name ? `, ${name}` : '';
  const hour = new Date().getHours();

  let pool: string[];
  if (hour >= 5 && hour < 12) {
    pool = [
      `Good morning${suffix}`,
      `Coffee & beats${suffix}?`,
      `Morning rotation${suffix}`,
      `Ready to vibe${suffix}?`,
    ];
  } else if (hour >= 12 && hour < 17) {
    pool = [
      `Good afternoon${suffix}`,
      `What's rolling${suffix}?`,
      `Midday crate${suffix}?`,
      `Ready to vibe${suffix}?`,
    ];
  } else if (hour >= 17 && hour < 22) {
    pool = [
      `Good evening${suffix}`,
      `Unwind & listen${suffix}`,
      `What's rolling${suffix}?`,
      `Evening rotation${suffix}`,
    ];
  } else {
    pool = [
      `Late night crate${suffix}?`,
      `Still spinning${suffix}?`,
      `Midnight frequencies${suffix}`,
      `Ready to vibe${suffix}?`,
    ];
  }

  const index = Math.abs(Math.floor(seedOffset)) % pool.length;
  return pool[index];
}
