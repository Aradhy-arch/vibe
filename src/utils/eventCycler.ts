export type VibeEventId =
  | 'new_year'
  | 'makar_sankranti'
  | 'valentines_day'
  | 'holi'
  | 'independence_day'
  | 'raksha_bandhan'
  | 'halloween'
  | 'diwali'
  | 'diwali_halloween_fusion'
  | 'christmas'
  | 'default';

export interface VibeEventConfig {
  id: VibeEventId;
  year: number;
  badgeLabel: string | null;
  hasFireworks: boolean;
  isFestive: boolean;
  crateTitle: string;
  emptyCrateText: string;
  insightExploratory: string;
  insightPickedPrefix: string;
  insightDefault: string;
  nowPlayingOverline: string;
  themeLabel: string;
  themeDesc: string;
  accentColor: string;
  heroColors: [string, string, string];
}

// 10-year lunar date lookup tables (YYYY-MM-DD, local calendar date)
const HOLI_DATES: Record<number, string> = {
  2025: '2025-03-14',
  2026: '2026-03-04',
  2027: '2027-03-22',
  2028: '2028-03-11',
  2029: '2029-03-01',
  2030: '2030-03-20',
  2031: '2031-03-09',
  2032: '2032-03-27',
  2033: '2033-03-16',
  2034: '2034-03-05',
};

const RAKSHA_BANDHAN_DATES: Record<number, string> = {
  2025: '2025-08-09',
  2026: '2026-08-28',
  2027: '2027-08-17',
  2028: '2028-08-05',
  2029: '2029-08-23',
  2030: '2030-08-13',
  2031: '2031-08-02',
  2032: '2032-08-20',
  2033: '2033-08-10',
  2034: '2034-08-29',
};

const DIWALI_DATES: Record<number, string> = {
  2025: '2025-10-20',
  2026: '2026-11-08',
  2027: '2027-10-29',
  2028: '2028-10-17',
  2029: '2029-11-05',
  2030: '2030-10-26',
  2031: '2031-11-14',
  2032: '2032-11-02',
  2033: '2033-10-22',
  2034: '2034-11-10',
};

const MS_PER_DAY = 86_400_000;
const CANVAS = '#11111B';

function isWithinLunarWindow(
  now: Date,
  lookup: Record<number, string>,
  startOffsetDays: number,
  endOffsetDays: number
): boolean {
  const year = now.getFullYear();
  const iso = lookup[year];
  if (!iso) return false;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
  const [ty, tm, td] = parts;
  const todayUtc = Date.UTC(year, now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((todayUtc - targetUtc) / MS_PER_DAY);
  return diffDays >= startOffsetDays && diffDays <= endOffsetDays;
}

/**
 * Automatic date-based event cycler across fixed & lunar festival dates.
 * Includes Diwali × Halloween overlap fusion and clean Catppuccin Mocha Mauve fallback.
 */
export function getActiveEvent(now: Date = new Date()): VibeEventConfig {
  const month = now.getMonth();
  const day = now.getDate();
  const year = now.getFullYear();

  // 1. New Year (Dec 31 – Jan 5)
  if ((month === 11 && day === 31) || (month === 0 && day <= 5)) {
    return {
      id: 'new_year',
      year,
      badgeLabel: String(year),
      hasFireworks: true,
      isFestive: true,
      crateTitle: `${year} Vibes`,
      emptyCrateText: `You've spun through the ${year} crate!`,
      insightExploratory: `${year} explore • Broadens your taste profile`,
      insightPickedPrefix: `${year} Vibes`,
      insightDefault: `${year} Vibes • Fresh picks tailored to your taste`,
      nowPlayingOverline: `${year} • Playing Now`,
      themeLabel: `New Year ${year} Theme`,
      themeDesc: 'Catppuccin Mocha Mauve with firework bursts, star twinkles & gold confetti.',
      accentColor: '#F9E2AF',
      heroColors: ['rgba(203, 166, 247, 0.26)', 'rgba(249, 226, 175, 0.09)', CANVAS],
    };
  }

  // 2. Makar Sankranti (Jan 14)
  if (month === 0 && day === 14) {
    return {
      id: 'makar_sankranti',
      year,
      badgeLabel: 'Sankranti',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Sankranti Sky Crate',
      emptyCrateText: "You've flown through the Sankranti crate!",
      insightExploratory: 'Sunlit explore • Broadens your taste profile',
      insightPickedPrefix: 'Sankranti pick',
      insightDefault: 'Makar Sankranti • Sunlit gold & upbeat picks',
      nowPlayingOverline: 'Sankranti • Playing Now',
      themeLabel: 'Makar Sankranti Theme',
      themeDesc: 'Catppuccin Mocha Mauve with drifting kites & warm sunlit gold accents.',
      accentColor: '#F9E2AF',
      heroColors: ['rgba(249, 226, 175, 0.20)', 'rgba(203, 166, 247, 0.08)', CANVAS],
    };
  }

  // 3. Valentine's Day (Feb 14)
  if (month === 1 && day === 14) {
    return {
      id: 'valentines_day',
      year,
      badgeLabel: 'Feb 14',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Velvet After-Hours',
      emptyCrateText: "You've spun through the evening crate!",
      insightExploratory: 'Velvet explore • Broadens your taste profile',
      insightPickedPrefix: 'Velvet pick',
      insightDefault: 'Rose & Mauve • Chill & late-night picks',
      nowPlayingOverline: 'Feb 14 • Playing Now',
      themeLabel: "Valentine's Rose Theme",
      themeDesc: 'Catppuccin Mocha Mauve paired with soft rose & pink highlights.',
      accentColor: '#F5C2E7',
      heroColors: ['rgba(245, 194, 231, 0.20)', 'rgba(203, 166, 247, 0.09)', CANVAS],
    };
  }

  // 4. Holi (Lunar lookup D-1 to D)
  if (isWithinLunarWindow(now, HOLI_DATES, -1, 0)) {
    return {
      id: 'holi',
      year,
      badgeLabel: 'Holi',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Holi Color Crate',
      emptyCrateText: "You've splashed through the Holi crate!",
      insightExploratory: 'Color explore • Broadens your taste profile',
      insightPickedPrefix: 'Holi pick',
      insightDefault: 'Holi crate • Playful & colorful picks',
      nowPlayingOverline: 'Holi • Playing Now',
      themeLabel: 'Holi Color Theme',
      themeDesc: 'Catppuccin Mocha Mauve with subtle pastel festival splashes.',
      accentColor: '#F5C2E7',
      heroColors: ['rgba(245, 194, 231, 0.20)', 'rgba(148, 226, 213, 0.08)', CANVAS],
    };
  }

  // 5. Independence Day (Aug 15)
  if (month === 7 && day === 15) {
    return {
      id: 'independence_day',
      year,
      badgeLabel: 'Aug 15',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Aug 15 Rotation',
      emptyCrateText: "You've explored the Aug 15 crate!",
      insightExploratory: 'Fresh explore • Broadens your taste profile',
      insightPickedPrefix: 'Aug 15 pick',
      insightDefault: 'Aug 15 • Homegrown & uplifting picks',
      nowPlayingOverline: 'Aug 15 • Playing Now',
      themeLabel: 'Independence Day Theme',
      themeDesc: 'Catppuccin Mocha Mauve with subtle tricolor hairline accents.',
      accentColor: '#FAB387',
      heroColors: ['rgba(250, 179, 135, 0.16)', 'rgba(166, 227, 161, 0.07)', CANVAS],
    };
  }

  // 6. Raksha Bandhan (Lunar lookup D-1 to D+1)
  if (isWithinLunarWindow(now, RAKSHA_BANDHAN_DATES, -1, 1)) {
    return {
      id: 'raksha_bandhan',
      year,
      badgeLabel: 'Rakhi',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Rakhi Festive Crate',
      emptyCrateText: "You've explored the Rakhi festive crate!",
      insightExploratory: 'Festive explore • Broadens your taste profile',
      insightPickedPrefix: 'Rakhi pick',
      insightDefault: 'Rakhi crate • Warm orange & gold picks',
      nowPlayingOverline: 'Rakhi • Playing Now',
      themeLabel: 'Raksha Bandhan Theme',
      themeDesc: 'Catppuccin Mocha Mauve with warm orange & gold shimmer.',
      accentColor: '#FAB387',
      heroColors: ['rgba(250, 179, 135, 0.20)', 'rgba(249, 226, 175, 0.08)', CANVAS],
    };
  }

  // 7, 8 & 9. Halloween (Oct 29 – Oct 31) + Diwali (Lunar D-1 to D+2) + Fusion
  const isHalloween = month === 9 && day >= 29 && day <= 31;
  const isDiwali = isWithinLunarWindow(now, DIWALI_DATES, -1, 2);

  if (isDiwali && isHalloween) {
    return {
      id: 'diwali_halloween_fusion',
      year,
      badgeLabel: 'Diwali × Spooky',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Lights & Pumpkins Crate',
      emptyCrateText: "You've spun through the Diwali × Halloween crate!",
      insightExploratory: 'Fusion explore • Broadens your taste profile',
      insightPickedPrefix: 'Diwali × Spooky',
      insightDefault: 'Diwali × Halloween • Warm amber lights & after-dark picks',
      nowPlayingOverline: 'Diwali × Halloween • Playing Now',
      themeLabel: 'Diwali × Halloween Fusion',
      themeDesc: 'Warm Diwali diyas above, glowing pumpkins below, blended over Mauve.',
      accentColor: '#FAB387',
      heroColors: ['rgba(249, 226, 175, 0.22)', 'rgba(250, 179, 135, 0.11)', CANVAS],
    };
  }

  if (isDiwali) {
    return {
      id: 'diwali',
      year,
      badgeLabel: 'Diwali',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Diwali Glow Crate',
      emptyCrateText: "You've spun through the Diwali crate!",
      insightExploratory: 'Festive explore • Broadens your taste profile',
      insightPickedPrefix: 'Diwali pick',
      insightDefault: 'Diwali crate • Warm fairy lights & festive picks',
      nowPlayingOverline: 'Diwali • Playing Now',
      themeLabel: 'Diwali Lights Theme',
      themeDesc: 'Catppuccin Mocha Mauve with warm fairy lights & glowing diyas.',
      accentColor: '#F9E2AF',
      heroColors: ['rgba(249, 226, 175, 0.22)', 'rgba(250, 179, 135, 0.08)', CANVAS],
    };
  }

  if (isHalloween) {
    return {
      id: 'halloween',
      year,
      badgeLabel: 'Spooky',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Spooky Midnight Crate',
      emptyCrateText: "You've spun through the spooky crate!",
      insightExploratory: 'After-dark explore • Broadens your taste profile',
      insightPickedPrefix: 'Spooky pick',
      insightDefault: 'Halloween crate • Atmospheric & after-dark picks',
      nowPlayingOverline: 'Halloween • Playing Now',
      themeLabel: 'Halloween Spooky Theme',
      themeDesc: 'Catppuccin Mocha Mauve with subtle glowing pumpkins.',
      accentColor: '#FAB387',
      heroColors: ['rgba(250, 179, 135, 0.20)', 'rgba(203, 166, 247, 0.10)', CANVAS],
    };
  }

  // 10. Christmas (Dec 24 – Dec 26)
  if (month === 11 && day >= 24 && day <= 26) {
    return {
      id: 'christmas',
      year,
      badgeLabel: 'Holiday',
      hasFireworks: false,
      isFestive: true,
      crateTitle: 'Holiday Cozy Crate',
      emptyCrateText: "You've spun through the holiday crate!",
      insightExploratory: 'Winter explore • Broadens your taste profile',
      insightPickedPrefix: 'Holiday pick',
      insightDefault: 'Holiday crate • Cozy winter & fireside picks',
      nowPlayingOverline: 'Holiday • Playing Now',
      themeLabel: 'Christmas Holiday Theme',
      themeDesc: 'Catppuccin Mocha Mauve with subtle winter snowfall & holiday accents.',
      accentColor: '#A6E3A1',
      heroColors: ['rgba(166, 227, 161, 0.16)', 'rgba(203, 166, 247, 0.09)', CANVAS],
    };
  }

  // 11. Default fallback
  return {
    id: 'default',
    year,
    badgeLabel: null,
    hasFireworks: false,
    isFestive: false,
    crateTitle: 'Discover For You',
    emptyCrateText: "You've explored the current crate!",
    insightExploratory: 'Explore pick • Broadens your taste profile',
    insightPickedPrefix: 'Picked for you',
    insightDefault: 'Picked for you • Based on your listening & likes',
    nowPlayingOverline: 'Playing Now',
    themeLabel: 'Seasonal Event Effects',
    themeDesc: 'Automatically activates Catppuccin Mocha Mauve festival themes on special dates.',
    accentColor: '#C4A7E7',
    heroColors: ['rgba(203, 166, 247, 0.20)', 'rgba(137, 180, 250, 0.06)', CANVAS],
  };
}

export function getEventGreeting(
  displayName?: string | null,
  seedOffset: number = 0,
  now: Date = new Date()
): string {
  const name = (displayName || '').trim();
  const suffix = name ? `, ${name}` : '';
  const hour = now.getHours();
  const event = getActiveEvent(now);
  const year = event.year;

  let pool: string[];

  switch (event.id) {
    case 'new_year':
      if (hour >= 5 && hour < 12) {
        pool = [
          `Hello ${year}${suffix}`,
          `Fresh ${year} rotation${suffix}`,
          `New year, pure sound${suffix}`,
          `Ready for ${year}${suffix}?`,
        ];
      } else if (hour >= 12 && hour < 17) {
        pool = [
          `Hello ${year}${suffix}`,
          `${year} soundtrack${suffix}`,
          `Spin into ${year}${suffix}`,
          `Ready to vibe${suffix}?`,
        ];
      } else if (hour >= 17 && hour < 22) {
        pool = [
          `Hello ${year}${suffix}`,
          `${year} party mix${suffix}`,
          `Celebration frequencies${suffix}`,
          `Evening glow${suffix}`,
        ];
      } else {
        pool = [
          `Midnight vibes ${year}${suffix}`,
          `After-hours crate${suffix}`,
          `Ring in ${year}${suffix}`,
          `Late night frequencies${suffix}`,
        ];
      }
      break;

    case 'makar_sankranti':
      pool = [
        `Happy Makar Sankranti${suffix}`,
        `Sunlit sky rotation${suffix}`,
        `Kites & beats${suffix}`,
        `Golden morning sound${suffix}`,
      ];
      break;

    case 'valentines_day':
      pool =
        hour >= 18 || hour < 5
          ? [
              `Late-night glow${suffix}`,
              `Velvet frequencies${suffix}`,
              `Soft evening mix${suffix}`,
              `Unwind & listen${suffix}`,
            ]
          : [
              `Warm rose rotation${suffix}`,
              `Chill & listen${suffix}`,
              `Velvet crate${suffix}`,
              `Soft frequencies${suffix}`,
            ];
      break;

    case 'holi':
      pool = [
        `Happy Holi${suffix}`,
        `Colors & chords${suffix}`,
        `Playful rotation${suffix}`,
        `Vibrant frequencies${suffix}`,
      ];
      break;

    case 'independence_day':
      pool = [
        `Happy Independence Day${suffix}`,
        `August 15 mix${suffix}`,
        `Homegrown sound${suffix}`,
        `Morning rotation${suffix}`,
      ];
      break;

    case 'raksha_bandhan':
      pool = [
        `Happy Raksha Bandhan${suffix}`,
        `Warm golden mix${suffix}`,
        `Festive rotation${suffix}`,
        `Golden hour sound${suffix}`,
      ];
      break;

    case 'halloween':
      pool = [
        `Spooky rotation${suffix}`,
        `After-dark crate${suffix}`,
        `Haunted frequencies${suffix}`,
        `Midnight pumpkin mix${suffix}`,
      ];
      break;

    case 'diwali':
      pool = [
        `Happy Diwali${suffix}`,
        `Festival of lights${suffix}`,
        `Diyas & beats${suffix}`,
        `Warm festive glow${suffix}`,
      ];
      break;

    case 'diwali_halloween_fusion':
      pool = [
        `Lights & pumpkins${suffix}`,
        `Happy Diwali × Halloween${suffix}`,
        `Amber glow rotation${suffix}`,
        `Festive midnight crate${suffix}`,
      ];
      break;

    case 'christmas':
      pool = [
        `Merry Christmas${suffix}`,
        `Cozy holiday mix${suffix}`,
        `Winter evening glow${suffix}`,
        `Fireside frequencies${suffix}`,
      ];
      break;

    default:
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
      break;
  }

  const index = Math.abs(Math.floor(seedOffset)) % pool.length;
  return pool[index];
}
