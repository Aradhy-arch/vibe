import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Rocket, Search } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { searchTracks } from '../services/streamService';
import { VibeLogo } from './VibeLogo';

const LANGUAGES = [
  'English',
  'Hindi',
  'Japanese',
  'Punjabi',
  'Korean',
  'Spanish',
  'Instrumental',
  'Lo-Fi',
];

const ARTISTS_BY_LANGUAGE: Record<string, string[]> = {
  English: [
    'The Weeknd',
    'Arctic Monkeys',
    'Tame Impala',
    'Frank Ocean',
    'Billie Eilish',
    'Daft Punk',
    'Fred again..',
    'Radiohead',
  ],
  Hindi: [
    'Arijit Singh',
    'Pritam',
    'A.R. Rahman',
    'Anuv Jain',
    'Prateek Kuhad',
    'Ritviz',
    'Amit Trivedi',
    'Shreya Ghoshal',
  ],
  Japanese: [
    'Fujii Kaze',
    'YOASOBI',
    'Nujabes',
    'Eve',
    'Kenshi Yonezu',
    'Lamp',
    'Ado',
    'Tatsuro Yamashita',
  ],
  Punjabi: [
    'Diljit Dosanjh',
    'AP Dhillon',
    'Karan Aujla',
    'Sidhu Moose Wala',
    'Shubh',
    'Talwiinder',
  ],
  Korean: ['BTS', 'NewJeans', 'IU', 'DEAN', 'wave to earth', 'SEVENTEEN', 'BLACKPINK'],
  Spanish: ['Bad Bunny', 'Rosalía', 'Feid', 'Peso Pluma', 'Karol G', 'Rauw Alejandro'],
  Instrumental: [
    'Ludovico Einaudi',
    'Nils Frahm',
    'Ólafur Arnalds',
    'Khruangbin',
    'Polyphia',
    'Hermanos Gutiérrez',
  ],
  'Lo-Fi': ['J Dilla', 'Lofi Girl', 'potsu', 'Idealism', 'eevee', 'Kupla'],
};

const GENRES = [
  'Indie Pop',
  'Lo-Fi & Chill',
  'Hip-Hop & Rap',
  'Electronic',
  'R&B & Soul',
  'Rock & Alt',
  'Synthwave',
  'Jazz & Acoustic',
  'J-Pop & City Pop',
  'Desi & Bollywood',
];

export const OnboardingScreen: React.FC = () => {
  const { christmasTheme, completeOnboarding, signInWithGoogle } = usePlayer();

  const [step, setStep] = useState<number>(1);
  const [displayName, setDisplayName] = useState<string>('');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [selectedArtists, setSelectedArtists] = useState<string[]>([]);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [artistQuery, setArtistQuery] = useState<string>('');
  const [searchedArtists, setSearchedArtists] = useState<string[]>([]);
  const [isSearchingArtists, setIsSearchingArtists] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);

  // Debounced live artist search matching Android OnboardingScreen
  useEffect(() => {
    const q = artistQuery.trim();
    if (q.length < 2) {
      setSearchedArtists([]);
      setIsSearchingArtists(false);
      return;
    }

    let cancelled = false;
    setIsSearchingArtists(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await searchTracks(`${q} artist`, false);
        if (cancelled) return;
        const unique = new Set<string>();
        for (const r of results) {
          const a = (r.artist || '').trim();
          if (a && a.toLowerCase() !== 'unknown artist') {
            unique.add(a);
          }
          if (unique.size >= 8) break;
        }
        setSearchedArtists(Array.from(unique));
      } catch {
        if (!cancelled) setSearchedArtists([]);
      } finally {
        if (!cancelled) setIsSearchingArtists(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [artistQuery]);

  const suggestedArtists = useMemo(() => {
    const langs =
      selectedLanguages.length > 0 ? selectedLanguages : ['English', 'Hindi', 'Japanese'];
    const pool = new Set<string>(selectedArtists);
    for (const lang of langs) {
      for (const artist of ARTISTS_BY_LANGUAGE[lang] || []) {
        pool.add(artist);
      }
    }
    return Array.from(pool);
  }, [selectedLanguages, selectedArtists]);

  const displayedArtists =
    artistQuery.trim().length >= 2 && searchedArtists.length > 0
      ? searchedArtists
      : suggestedArtists;

  const toggleItem = (
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    item: string
  ) => {
    setList((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const handleFinish = () => {
    if (isFinishing) return;
    setIsFinishing(true);
    completeOnboarding({
      displayName: displayName.trim(),
      preferredLanguages: selectedLanguages,
      preferredArtists: selectedArtists,
      preferredGenres: selectedGenres,
    });
  };

  const handleGooglePress = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    try {
      completeOnboarding({
        displayName: displayName.trim(),
        preferredLanguages: selectedLanguages,
        preferredArtists: selectedArtists,
        preferredGenres: selectedGenres,
      });
      await signInWithGoogle();
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="onboarding-root">
      <div className="onboarding-shell">
        {/* 5-segment Progress Dots */}
        <div className="ob-progress-row" aria-label={`Step ${step} of 5`}>
          {[1, 2, 3, 4, 5].map((dot) => (
            <div
              key={dot}
              className={`ob-progress-dot ${dot === step ? 'active' : ''} ${
                dot < step ? 'done' : ''
              }`}
            />
          ))}
        </div>

        <div key={step} className="ob-step-pane">
          {step === 1 && (
            <>
              <div className="ob-top-content">
                <div className="ob-badge">
                  <VibeLogo size={15} santaHat={christmasTheme} />
                  <span>WELCOME TO VIBE</span>
                </div>
                <h1 className="ob-headline">What should we call you?</h1>
                <p className="ob-subtext">
                  Your music stays 100% on your device. No account needed.
                </p>
                <input
                  type="text"
                  className="ob-name-input"
                  placeholder="First name (optional)"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && setStep(2)}
                  autoFocus
                />
              </div>

              <div className="ob-footer">
                <button type="button" className="ob-primary-btn" onClick={() => setStep(2)}>
                  Continue
                </button>
                <button
                  type="button"
                  className="ob-skip-btn"
                  onClick={() => {
                    setDisplayName('');
                    setStep(2);
                  }}
                >
                  Skip
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="ob-top-content">
                <h1 className="ob-headline">Pick your languages</h1>
                <p className="ob-subtext">
                  Shapes your initial artist picks and recommendations.
                </p>
                <div className="ob-chip-grid">
                  {LANGUAGES.map((lang) => {
                    const selected = selectedLanguages.includes(lang);
                    return (
                      <button
                        key={lang}
                        type="button"
                        className={`ob-chip ${selected ? 'selected' : ''}`}
                        onClick={() => toggleItem(setSelectedLanguages, lang)}
                      >
                        {selected && <Check size={14} />}
                        <span>{lang}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ob-footer">
                <button type="button" className="ob-primary-btn" onClick={() => setStep(3)}>
                  Continue
                </button>
                <button type="button" className="ob-skip-btn" onClick={() => setStep(3)}>
                  Skip
                </button>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="ob-top-content ob-step3-content">
                <h1 className="ob-headline">Pick a few artists</h1>
                <p className="ob-subtext">
                  Tap artists you enjoy to tune your local crate.
                </p>

                <div className="ob-search-box">
                  <Search size={16} className="muted-icon" />
                  <input
                    type="text"
                    className="ob-search-input"
                    placeholder="Search any artist..."
                    value={artistQuery}
                    onChange={(e) => setArtistQuery(e.target.value)}
                  />
                  {isSearchingArtists && <Loader2 size={16} className="spin accent-icon" />}
                </div>

                <div className="ob-artist-scroll custom-scrollbar">
                  <div className="ob-artist-grid">
                    {displayedArtists.map((artist) => {
                      const selected = selectedArtists.includes(artist);
                      const initial = artist.charAt(0).toUpperCase();
                      return (
                        <button
                          key={artist}
                          type="button"
                          className={`ob-artist-tile ${selected ? 'selected' : ''}`}
                          onClick={() => toggleItem(setSelectedArtists, artist)}
                        >
                          <div className={`ob-artist-avatar ${selected ? 'selected' : ''}`}>
                            <span>{initial}</span>
                          </div>
                          <span className="ob-artist-name truncate-2">{artist}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="ob-footer">
                <button type="button" className="ob-primary-btn" onClick={() => setStep(4)}>
                  Continue{selectedArtists.length > 0 ? ` (${selectedArtists.length})` : ''}
                </button>
                <button type="button" className="ob-skip-btn" onClick={() => setStep(4)}>
                  Skip if you don't care about artists
                </button>
              </div>
            </>
          )}

          {step === 4 && (
            <>
              <div className="ob-top-content">
                <h1 className="ob-headline">Music styles you gravitate to</h1>
                <p className="ob-subtext">
                  Optional — helps Vibe seed your discovery deck.
                </p>
                <div className="ob-chip-grid">
                  {GENRES.map((genre) => {
                    const selected = selectedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        className={`ob-chip ${selected ? 'selected' : ''}`}
                        onClick={() => toggleItem(setSelectedGenres, genre)}
                      >
                        {selected && <Check size={14} />}
                        <span>{genre}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ob-footer">
                <button type="button" className="ob-primary-btn" onClick={() => setStep(5)}>
                  Continue
                </button>
                <button type="button" className="ob-skip-btn" onClick={() => setStep(5)}>
                  Skip if you think good music is good music
                </button>
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div className="ob-center-done">
                <div className="ob-rocket-circle">
                  <Rocket size={40} className="accent-icon" />
                </div>
                <h1 className="ob-done-headline">You're All Set</h1>
                <p className="ob-done-subtext">
                  {displayName.trim()
                    ? `Welcome, ${displayName.trim()}. Your offline-first music library is ready.`
                    : 'Your offline-first music library is ready.'}
                </p>
              </div>

              <div className="ob-footer">
                <button
                  type="button"
                  className="ob-lets-go-btn"
                  disabled={isFinishing}
                  onClick={handleFinish}
                >
                  {isFinishing ? <Loader2 size={18} className="spin" /> : "Let's Go"}
                </button>

                <div className="ob-cloud-footer">
                  <button
                    type="button"
                    className="ob-google-link"
                    disabled={isSigningIn}
                    onClick={() => void handleGooglePress()}
                  >
                    {isSigningIn ? (
                      <Loader2 size={15} className="spin accent-icon" />
                    ) : (
                      'Sign in with Google to enable cloud sync'
                    )}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
