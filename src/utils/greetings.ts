/**
 * Rotating greetings combining time-of-day context with optional display name and New Year 2027 mode.
 */
export function getRotatingGreeting(
  displayName?: string | null,
  seedOffset: number = 0,
  newYearMode: boolean = false
): string {
  const name = (displayName || '').trim();
  const suffix = name ? `, ${name}` : '';
  const hour = new Date().getHours();

  let pool: string[];
  if (newYearMode) {
    if (hour >= 5 && hour < 12) {
      pool = [
        `Hello 2027${suffix}`,
        `Fresh 2027 rotation${suffix}`,
        `New year, pure sound${suffix}`,
        `Ready for 2027${suffix}?`,
      ];
    } else if (hour >= 12 && hour < 17) {
      pool = [
        `2027 soundtrack${suffix}`,
        `Spin into 2027${suffix}`,
        `Party prep crate${suffix}?`,
        `Ready to vibe${suffix}?`,
      ];
    } else if (hour >= 17 && hour < 22) {
      pool = [
        `Midnight approaches${suffix}`,
        `2027 party mix${suffix}`,
        `Countdown frequencies${suffix}`,
        `Evening glow${suffix}`,
      ];
    } else {
      pool = [
        `Midnight vibes 2027${suffix}`,
        `After-hours crate${suffix}`,
        `Ring in 2027${suffix}`,
        `Late night frequencies${suffix}`,
      ];
    }
  } else if (hour >= 5 && hour < 12) {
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
