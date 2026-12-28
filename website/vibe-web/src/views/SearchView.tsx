import React, { useEffect, useState } from 'react';
import { Disc3, ListPlus, Loader2, MoreHorizontal, Plus, Search as SearchIcon, X } from 'lucide-react';
import { SongArtwork } from '../components/SongArtwork';
import { TrackMenuModal } from '../components/TrackMenuModal';
import { usePlayer } from '../context/PlayerContext';
import { searchTracks } from '../services/streamService';
import { Track } from '../types';
import { formatDuration } from '../utils/format';

const VIBE_GENRES: { label: string; query: string; gradient: string }[] = [
  { label: 'Dream Pop', query: 'Dream Pop full song', gradient: 'linear-gradient(135deg, #5B3A7D, #2C1D42)' },
  { label: 'Indie Rock', query: 'Indie Rock full song', gradient: 'linear-gradient(135deg, #354F8C, #1D294A)' },
  { label: 'Shoegaze', query: 'Shoegaze music', gradient: 'linear-gradient(135deg, #7A3E5D, #3B1E2E)' },
  { label: 'Psychedelic Soul', query: 'Psychedelic Soul music', gradient: 'linear-gradient(135deg, #8C583A, #42281A)' },
  { label: 'Bedroom Pop', query: 'Bedroom Pop chill', gradient: 'linear-gradient(135deg, #346E68, #1A3835)' },
  { label: 'Chillwave', query: 'Chillwave synth music', gradient: 'linear-gradient(135deg, #4C468A, #242145)' },
  { label: 'Post-Punk', query: 'Post-Punk indie song', gradient: 'linear-gradient(135deg, #6E3B4B, #361B24)' },
  { label: 'Acoustic & Folk', query: 'Indie Folk acoustic song', gradient: 'linear-gradient(135deg, #4A6B4A, #223322)' },
];

export const SearchView: React.FC = () => {
  const { playback, playTrack, addToQueue, smartAudioMatch } = usePlayer();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [menuTrack, setMenuTrack] = useState<Track | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!debouncedQuery) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    searchTracks(debouncedQuery, smartAudioMatch)
      .then((res) => {
        if (!cancelled) setResults(res);
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, smartAudioMatch]);

  // Single-tap plays ONLY that track (matches Android SearchScreen)
  const handleSingleTapPlay = (track: Track) => {
    void playTrack(track, [track], 0);
  };

  return (
    <div className="vibe-page">
      <div className="search-header">
        <h1 className="vibe-hero-title">Search</h1>
        <div className="search-box">
          <SearchIcon size={18} className="sub-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="What do you want to listen to?"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          {query.length > 0 && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setQuery('');
                setDebouncedQuery('');
                setResults([]);
              }}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      <div className="vibe-page-body">
        {!debouncedQuery ? (
          <section className="vibe-section">
            <h2 className="search-section-title">Explore Vibes</h2>
            <div className="genre-grid">
              {VIBE_GENRES.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  className="genre-tile"
                  style={{ background: g.gradient }}
                  onClick={() => {
                    setQuery(g.query);
                    setDebouncedQuery(g.query);
                  }}
                >
                  <span className="genre-tile-label">{g.label}</span>
                  <Disc3 size={34} className="genre-tile-disc" />
                </button>
              ))}
            </div>
          </section>
        ) : isSearching ? (
          <div className="vibe-empty-card">
            <Loader2 size={26} className="spin accent-icon" />
            <div className="vibe-empty-text">Searching tracks...</div>
          </div>
        ) : results.length === 0 ? (
          <div className="vibe-empty-card">
            <div className="vibe-empty-title">No matching songs found</div>
            <div className="vibe-empty-text">Try a different song title or artist name.</div>
          </div>
        ) : (
          <div className="search-results-list">
            {results.map((track) => {
              const isCurrent = playback.currentTrack?.videoId === track.videoId;
              return (
                <div key={track.videoId} className={`search-track-row ${isCurrent ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="search-track-main"
                    onClick={() => handleSingleTapPlay(track)}
                  >
                    <SongArtwork uri={track.artworkUrl} alt={track.title} size={50} radius={8} />
                    <div className="min-w-0" style={{ flex: 1, textAlign: 'left' }}>
                      <div className={`search-track-title truncate ${isCurrent ? 'current' : ''}`}>
                        {track.title}
                      </div>
                      <div className="search-track-artist truncate">
                        {track.artist} • {formatDuration(track.durationSec)}
                      </div>
                    </div>
                  </button>

                  <div className="search-track-actions">
                    <button
                      type="button"
                      className="icon-btn peach-icon"
                      onClick={() => setMenuTrack(track)}
                      title="Add to playlist"
                      aria-label="Add to playlist"
                    >
                      <ListPlus size={19} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => addToQueue(track)}
                      title="Add to queue"
                      aria-label="Add to queue"
                    >
                      <Plus size={19} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setMenuTrack(track)}
                      aria-label={`More options for ${track.title}`}
                    >
                      <MoreHorizontal size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <TrackMenuModal track={menuTrack} onClose={() => setMenuTrack(null)} />
    </div>
  );
};
