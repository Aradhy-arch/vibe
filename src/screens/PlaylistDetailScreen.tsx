import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowDownToLine,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  Edit2,
  FileDown,
  FolderOpen,
  Heart,
  Link2,
  ListMusic,
  MoreVertical,
  Pin,
  Play,
  Plus,
  Share2,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../context/PlayerContext';
import {
  getCachedTracksForPlaylistSync,
  getTracksForPlaylist,
} from '../db/database';
import { useResponsive } from '../hooks/useResponsive';
import { Colors, Typography } from '../theme/catppuccin';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_SONGS_PLAYLIST_ID,
  Playlist,
  PlaylistTrack,
  Track,
} from '../types';
import { DownloadsBadge } from '../components/DownloadsBadge';
import { LikedSongsBadge } from '../components/LikedSongsBadge';
import { SongArtwork } from '../components/SongArtwork';
import {
  exportPlaylistAsVibe,
  importPlaylistFromUrl,
  pickAndParseVibePlaylist,
} from '../services/vibePlaylistService';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

interface PlaylistDetailScreenProps {
  playlist: Playlist;
  onBack: () => void;
  embedded?: boolean;
}

interface PlaylistTrackRowProps {
  item: PlaylistTrack;
  index: number;
  isCurrent: boolean;
  isLiked: boolean;
  durationLabel: string;
  artSize: number;
  rowHeight: number;
  rowPaddingH: number;
  titleFontSize: number;
  artistFontSize: number;
  onPlay: (index: number) => void;
  onToggleLike: (track: PlaylistTrack) => void;
  onMore: (track: PlaylistTrack, index: number) => void;
}

export const PlaylistTrackRow = React.memo<PlaylistTrackRowProps>(
  ({
    item,
    index,
    isCurrent,
    isLiked,
    durationLabel,
    artSize,
    rowHeight,
    rowPaddingH,
    titleFontSize,
    artistFontSize,
    onPlay,
    onToggleLike,
    onMore,
  }) => {
    const handlePlay = useCallback(() => {
      onPlay(index);
    }, [index, onPlay]);

    const handleLike = useCallback(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onToggleLike(item);
    }, [item, onToggleLike]);

    const handleMore = useCallback(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onMore(item, index);
    }, [index, item, onMore]);

    return (
      <View
        style={[
          styles.trackRow,
          { height: rowHeight, paddingHorizontal: rowPaddingH, paddingVertical: 0 },
          isCurrent && styles.trackRowActive,
        ]}
      >
        <TouchableOpacity
          onPress={handlePlay}
          style={styles.trackMain}
          activeOpacity={0.75}
        >
          <SongArtwork uri={item.artworkUrl} size={artSize} borderRadius={8} />
          <View style={styles.meta}>
            <Text
              style={[styles.trackTitle, { fontSize: titleFontSize }, isCurrent && { color: Colors.mauve }]}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <Text style={[styles.trackArtist, { fontSize: artistFontSize }]} numberOfLines={1}>
              {item.artist} • {durationLabel}
            </Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleLike}
          style={styles.trackMoreBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={isLiked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
        >
          <Heart
            size={17}
            color={isLiked ? Colors.mauve : Colors.textSecondary}
            fill={isLiked ? Colors.mauve : 'none'}
          />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleMore}
          style={styles.trackMoreBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <MoreVertical size={18} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>
    );
  }
);

export const PlaylistDetailScreen: React.FC<PlaylistDetailScreenProps> = ({
  playlist,
  onBack,
  embedded = false,
}) => {
  const insets = useSafeAreaInsets();
  const { s, fs, vs } = useResponsive();
  const {
    playbackState,
    playTrack,
    addToQueue,
    downloadTrack,
    removeDownload,
    isDownloaded,
    downloadedTracks,
    likedTracks,
    isLiked,
    toggleLike,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deletePlaylist,
    renamePlaylist,
    reorderPlaylistTracks,
    settings,
    updateSettings,
    showToast,
  } = usePlayer();
  const isLikedSongs = playlist.id === LIKED_SONGS_PLAYLIST_ID;
  const isDownloads = playlist.id === DOWNLOADS_PLAYLIST_ID;
  const isSpecialCollection = isLikedSongs || isDownloads;
  const currentVideoId = playbackState.currentTrack?.videoId ?? null;
  const pinnedIds = settings.pinnedPlaylistIds || [];
  const isPinnedToHome = isLikedSongs
    ? settings.pinLikedToHome
    : isDownloads
      ? settings.pinDownloadsToHome
      : pinnedIds.includes(playlist.id);
  const [downloadStatusMap, setDownloadStatusMap] = useState<
    Record<string, 'queued' | 'downloading' | 'done' | 'failed'>
  >({});
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [isBatchPaused, setIsBatchPaused] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [downloadRemoveTarget, setDownloadRemoveTarget] = useState<PlaylistTrack | null>(null);
  const batchCancelRef = useRef(false);
  const batchPauseRef = useRef(false);

  const [tracks, setTracks] = useState<PlaylistTrack[]>(() => {
    if (isLikedSongs) {
      return likedTracks.map((t, idx) => ({
        id: `liked_${t.videoId}`,
        playlistId: LIKED_SONGS_PLAYLIST_ID,
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
        durationSec: t.durationSec,
        position: idx,
      }));
    }
    if (isDownloads) {
      return downloadedTracks.map((d, idx) => ({
        id: `dl_${d.videoId}`,
        playlistId: DOWNLOADS_PLAYLIST_ID,
        videoId: d.videoId,
        title: d.title,
        artist: d.artist,
        artworkUrl: d.localArtworkUri || d.artworkUrl || '',
        durationSec: d.durationSec,
        position: idx,
      }));
    }
    return getCachedTracksForPlaylistSync(playlist.id) || [];
  });
  const [isLoadingTracks, setIsLoadingTracks] = useState<boolean>(
    () => !isSpecialCollection && !getCachedTracksForPlaylistSync(playlist.id)
  );
  const tracksRef = useRef<PlaylistTrack[]>(tracks);
  tracksRef.current = tracks;
  const [headerHeight, setHeaderHeight] = useState<number>(0);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState(playlist.name);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<'main' | 'load'>('main');
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [importLink, setImportLink] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);
  const [trackMenuTarget, setTrackMenuTarget] = useState<{
    track: PlaylistTrack;
    index: number;
  } | null>(null);

  useEffect(() => {
    setEditedTitle(playlist.name);
  }, [playlist.id, playlist.name]);

  const loadTracks = useCallback(async () => {
    if (isLikedSongs || isDownloads) return;
    if (tracksRef.current.length === 0) {
      setIsLoadingTracks(true);
    }
    try {
      const items = await getTracksForPlaylist(playlist.id);
      setTracks(items);
    } catch (e) {
      console.warn('Error loading playlist tracks', e);
    } finally {
      setIsLoadingTracks(false);
    }
  }, [isDownloads, isLikedSongs, playlist.id]);

  // Load regular playlist tracks locally first, then verify from SQLite without resetting on unrelated state changes
  useEffect(() => {
    if (isSpecialCollection) return;

    const cached = getCachedTracksForPlaylistSync(playlist.id);
    if (cached) {
      setTracks(cached);
      setIsLoadingTracks(false);
    } else {
      setTracks([]);
      setIsLoadingTracks(true);
    }

    let cancelled = false;
    getTracksForPlaylist(playlist.id)
      .then((items) => {
        if (!cancelled) {
          setTracks(items);
        }
      })
      .catch((e) => {
        console.warn('Error loading playlist tracks', e);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTracks(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isSpecialCollection, playlist.id]);

  // Keep Liked Songs view live
  useEffect(() => {
    if (!isLikedSongs) return;
    setTracks(
      likedTracks.map((t, idx) => ({
        id: `liked_${t.videoId}`,
        playlistId: LIKED_SONGS_PLAYLIST_ID,
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
        durationSec: t.durationSec,
        position: idx,
      }))
    );
    setIsLoadingTracks(false);
  }, [isLikedSongs, likedTracks]);

  // Keep Downloads view live
  useEffect(() => {
    if (!isDownloads) return;
    setTracks(
      downloadedTracks.map((d, idx) => ({
        id: `dl_${d.videoId}`,
        playlistId: DOWNLOADS_PLAYLIST_ID,
        videoId: d.videoId,
        title: d.title,
        artist: d.artist,
        artworkUrl: d.localArtworkUri || d.artworkUrl || '',
        durationSec: d.durationSec,
        position: idx,
      }))
    );
    setIsLoadingTracks(false);
  }, [isDownloads, downloadedTracks]);

  const formatDuration = useCallback((sec: number) => {
    const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    const m = Math.floor(safeSec / 60);
    const s = Math.floor(safeSec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }, []);

  const mapToTrackList = useCallback((playlistTracks: PlaylistTrack[]): Track[] =>
    playlistTracks.map((pt) => ({
      videoId: pt.videoId,
      title: pt.title,
      artist: pt.artist,
      artworkUrl: pt.artworkUrl,
      durationSec: pt.durationSec,
    })), []);

  const handlePlayFromTrack = useCallback((index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const mapped = mapToTrackList(tracksRef.current);
    if (!mapped[index]) return;
    playTrack(mapped[index], mapped, index);
  }, [mapToTrackList, playTrack]);

  const handleToggleTrackLike = useCallback((track: PlaylistTrack) => {
    void toggleLike({
      videoId: track.videoId,
      title: track.title,
      artist: track.artist,
      artworkUrl: track.artworkUrl,
      durationSec: track.durationSec,
    });
  }, [toggleLike]);

  const handleOpenTrackMore = useCallback((track: PlaylistTrack, index: number) => {
    setTrackMenuTarget({ track, index });
  }, []);

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const mapped = mapToTrackList(tracks);
    playTrack(mapped[0], mapped, 0);
  };

  const runBatchDownload = useCallback(
    async (targetTracks: PlaylistTrack[]) => {
      const pending = targetTracks.filter((t) => !isDownloaded(t.videoId));
      if (pending.length === 0) {
        showToast('All tracks already downloaded');
        return;
      }

      batchCancelRef.current = false;
      batchPauseRef.current = false;
      setIsBatchPaused(false);
      setIsBatchDownloading(true);

      const initialMap: Record<string, 'queued' | 'downloading' | 'done' | 'failed'> = {};
      for (const t of targetTracks) {
        initialMap[t.videoId] = isDownloaded(t.videoId) ? 'done' : 'queued';
      }
      setDownloadStatusMap(initialMap);

      let cursor = 0;
      const worker = async () => {
        while (cursor < pending.length) {
          if (batchCancelRef.current) return;
          while (batchPauseRef.current && !batchCancelRef.current) {
            await new Promise((r) => setTimeout(r, 300));
          }
          if (batchCancelRef.current) return;

          const idx = cursor++;
          const pt = pending[idx];
          if (!pt) continue;

          setDownloadStatusMap((prev) => ({ ...prev, [pt.videoId]: 'downloading' }));
          try {
            await downloadTrack(
              {
                videoId: pt.videoId,
                title: pt.title,
                artist: pt.artist,
                artworkUrl: pt.artworkUrl,
                durationSec: pt.durationSec,
              },
              true
            );
            setDownloadStatusMap((prev) => ({ ...prev, [pt.videoId]: 'done' }));
          } catch {
            setDownloadStatusMap((prev) => ({ ...prev, [pt.videoId]: 'failed' }));
          }
        }
      };

      await Promise.all([worker(), worker()]);
      setIsBatchDownloading(false);
      if (!batchCancelRef.current) {
        showToast(`Finished downloading "${editedTitle}"`);
      }
    },
    [downloadTrack, editedTitle, isDownloaded, showToast]
  );

  const handleDownloadPlaylist = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (isBatchDownloading) return;
    runBatchDownload(tracks);
  };

  const handleTogglePauseBatch = () => {
    const next = !isBatchPaused;
    batchPauseRef.current = next;
    setIsBatchPaused(next);
  };

  const handleCancelBatch = () => {
    batchCancelRef.current = true;
    batchPauseRef.current = false;
    setIsBatchPaused(false);
    setIsBatchDownloading(false);
    showToast('Playlist download cancelled');
  };

  const handleRetryFailed = () => {
    const failedTracks = tracks.filter((t) => downloadStatusMap[t.videoId] === 'failed');
    if (failedTracks.length > 0) {
      runBatchDownload(failedTracks);
    }
  };

  const batchEntries = Object.values(downloadStatusMap);
  const batchDoneCount = batchEntries.filter((s) => s === 'done').length;
  const batchFailedCount = batchEntries.filter((s) => s === 'failed').length;
  const showBatchBanner =
    isBatchDownloading || (batchEntries.length > 0 && batchFailedCount > 0);

  const handleShufflePlay = () => {
    if (tracks.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const mapped = [...mapToTrackList(tracks)].sort(() => 0.5 - Math.random());
    playTrack(mapped[0], mapped, 0);
  };

  const handleMoveUp = async (index: number) => {
    if (index <= 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const newTracks = [...tracks];
    const temp = newTracks[index - 1];
    newTracks[index - 1] = newTracks[index];
    newTracks[index] = temp;
    setTracks(newTracks);
    await reorderPlaylistTracks(playlist.id, newTracks.map((t) => t.id));
  };

  const handleMoveDown = async (index: number) => {
    if (index >= tracks.length - 1) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const newTracks = [...tracks];
    const temp = newTracks[index + 1];
    newTracks[index + 1] = newTracks[index];
    newTracks[index] = temp;
    setTracks(newTracks);
    await reorderPlaylistTracks(playlist.id, newTracks.map((t) => t.id));
  };

  const handleTogglePinToHome = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isLikedSongs) {
      const next = !settings.pinLikedToHome;
      await updateSettings('pinLikedToHome', next);
      showToast(next ? 'Pinned Liked Songs to Home' : 'Unpinned Liked Songs from Home');
    } else if (isDownloads) {
      const next = !settings.pinDownloadsToHome;
      await updateSettings('pinDownloadsToHome', next);
      showToast(next ? 'Pinned Downloads to Home' : 'Unpinned Downloads from Home');
    } else {
      const current = settings.pinnedPlaylistIds || [];
      const exists = current.includes(playlist.id);
      const next = exists ? current.filter((id) => id !== playlist.id) : [...current, playlist.id];
      await updateSettings('pinnedPlaylistIds', next);
      showToast(exists ? `Unpinned "${editedTitle}"` : `Pinned "${editedTitle}"`);
    }
  };

  const handleRemoveTrack = async (item: PlaylistTrack) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (isLikedSongs) {
      await toggleLike({
        videoId: item.videoId,
        title: item.title,
        artist: item.artist,
        artworkUrl: item.artworkUrl,
        durationSec: item.durationSec,
      });
      return;
    }
    if (isDownloads) {
      setDownloadRemoveTarget(item);
      return;
    }
    await removeTrackFromPlaylist(item.id);
    setTracks((prev) => prev.filter((t) => t.id !== item.id));
    showToast(`Removed "${item.title}"`);
  };

  const confirmRemoveDownloadedTrack = async () => {
    if (!downloadRemoveTarget) return;
    const target = downloadRemoveTarget;
    setDownloadRemoveTarget(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    await removeDownload(target.videoId);
    showToast(`Removed "${target.title}" from Downloads`);
  };

  const handleDeletePlaylist = () => {
    setIsDeleteConfirmOpen(true);
  };

  const confirmDeletePlaylist = async () => {
    setIsDeleteConfirmOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    await deletePlaylist(playlist.id);
    showToast(`Deleted "${editedTitle}"`);
    onBack();
  };

  const handleSaveTitle = async () => {
    if (!isEditingTitle) return;
    setIsEditingTitle(false);
    if (!editedTitle.trim()) return;
    try {
      await renamePlaylist(playlist.id, editedTitle.trim());
    } catch (e) {
      console.warn('Rename playlist failed', e);
    }
  };

  const handleExportVibe = async () => {
    setIsMenuOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      await exportPlaylistAsVibe(editedTitle, tracks);
      showToast(`Exported "${editedTitle}.vibe"`);
    } catch (e: any) {
      console.warn('Failed to export .vibe playlist', e);
      showToast(toFriendlyErrorMessage(e, 'Could not export playlist'));
    }
  };

  const handleImportVibe = async () => {
    setIsMenuOpen(false);
    setMenuView('main');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const parsed = await pickAndParseVibePlaylist();
      if (!parsed) return;
      if (parsed.tracks.length === 0) {
        showToast('No tracks found in .vibe file');
        return;
      }

      let addedCount = 0;
      for (const track of parsed.tracks) {
        const inserted = await addTrackToPlaylist(playlist.id, track);
        if (inserted) addedCount++;
      }

      await loadTracks();
      if (addedCount === 0) {
        showToast('All tracks from .vibe file are already in this playlist');
      } else {
        showToast(`Imported ${addedCount} tracks into "${editedTitle}"`);
      }
    } catch (e: any) {
      console.warn('Failed to import .vibe playlist', e);
      showToast(toFriendlyErrorMessage(e, 'Import canceled'));
    }
  };

  const handleImportFromLink = async () => {
    if (!importLink.trim() || isImportingLink) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsImportingLink(true);
    try {
      const parsed = await importPlaylistFromUrl(importLink.trim());
      let addedCount = 0;
      for (const track of parsed.tracks) {
        const inserted = await addTrackToPlaylist(playlist.id, track);
        if (inserted) addedCount++;
      }
      await loadTracks();
      setImportLink('');
      setIsLinkModalOpen(false);
      showToast(
        addedCount === 0
          ? `All tracks are already in "${editedTitle}"`
          : `Added ${addedCount} tracks to "${editedTitle}"`
      );
    } catch (e: any) {
      console.warn('Failed to import from link', e);
      showToast(toFriendlyErrorMessage(e, 'Could not import playlist from this link'));
    } finally {
      setIsImportingLink(false);
    }
  };

  const artSize = s(46);
  const rowHeight = artSize + 16;
  const rowPaddingH = s(18);
  const titleFontSize = fs(14.5);
  const artistFontSize = fs(12);

  const keyExtractor = useCallback((item: PlaylistTrack) => item.id, []);

  const getItemLayout = useCallback(
    (_data: ArrayLike<PlaylistTrack> | null | undefined, index: number) => ({
      length: rowHeight,
      offset: headerHeight + rowHeight * index,
      index,
    }),
    [headerHeight, rowHeight]
  );

  const renderTrackItem = useCallback(
    ({ item, index }: { item: PlaylistTrack; index: number }) => (
      <PlaylistTrackRow
        item={item}
        index={index}
        isCurrent={currentVideoId === item.videoId}
        isLiked={isLiked(item.videoId)}
        durationLabel={formatDuration(item.durationSec)}
        artSize={artSize}
        rowHeight={rowHeight}
        rowPaddingH={rowPaddingH}
        titleFontSize={titleFontSize}
        artistFontSize={artistFontSize}
        onPlay={handlePlayFromTrack}
        onToggleLike={handleToggleTrackLike}
        onMore={handleOpenTrackMore}
      />
    ),
    [
      artSize,
      artistFontSize,
      currentVideoId,
      formatDuration,
      handleOpenTrackMore,
      handlePlayFromTrack,
      handleToggleTrackLike,
      isLiked,
      rowHeight,
      rowPaddingH,
      titleFontSize,
    ]
  );

  const heroArtSize = s(166);
  const heroArtworks = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const t of tracks) {
      const u = typeof t.artworkUrl === 'string' ? t.artworkUrl.trim() : '';
      if (u.length > 0 && !u.toLowerCase().includes('mosaic.scdn.co') && !seen.has(u)) {
        seen.add(u);
        out.push(u);
        if (out.length === 4) break;
      }
    }
    return out;
  }, [tracks]);

  return (
    <View style={styles.container}>
      <FlatList
        data={tracks}
        keyExtractor={keyExtractor}
        initialNumToRender={14}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={true}
        getItemLayout={headerHeight > 0 ? getItemLayout : undefined}
        contentContainerStyle={{
          paddingBottom: (insets.bottom > 0 ? insets.bottom : 8) + vs(150),
        }}
        ListHeaderComponent={
          <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          <LinearGradient
            colors={[
              isDownloads ? 'rgba(116, 199, 236, 0.22)' : 'rgba(203, 166, 247, 0.25)',
              'rgba(24, 24, 37, 0.9)',
              Colors.canvas,
            ]}
            locations={[0, 0.65, 1]}
            style={[
              styles.heroGradient,
              {
                paddingHorizontal: s(18),
                paddingTop: embedded ? vs(10) : Math.max(insets.top, 12) + 4,
                paddingBottom: vs(16),
              },
            ]}
          >
            {/* Top Bar */}
            <View style={[styles.topBar, { marginBottom: vs(12) }]}>
              {!embedded ? (
                <TouchableOpacity
                  onPress={onBack}
                  style={[styles.topIconBtn, { width: s(38), height: s(38), borderRadius: s(19) }]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Back"
                >
                  <ArrowLeft size={s(21)} color={Colors.textPrimary} />
                </TouchableOpacity>
              ) : isSpecialCollection ? (
                <TouchableOpacity
                  onPress={handleTogglePinToHome}
                  style={[
                    styles.pinPillBtn,
                    {
                      paddingVertical: vs(6),
                      paddingHorizontal: s(11),
                      borderColor: isPinnedToHome ? Colors.borderAccent : Colors.border,
                      backgroundColor: isPinnedToHome
                        ? 'rgba(203, 166, 247, 0.16)'
                        : 'rgba(17, 17, 27, 0.5)',
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Pin
                    size={s(14)}
                    color={isPinnedToHome ? Colors.mauve : Colors.textSecondary}
                    fill={isPinnedToHome ? Colors.mauve : 'none'}
                  />
                  <Text
                    style={[
                      styles.pinPillText,
                      {
                        fontSize: fs(12),
                        color: isPinnedToHome ? Colors.mauve : Colors.textSecondary,
                      },
                    ]}
                  >
                    {isPinnedToHome ? 'Pinned to Home' : 'Pin to Home'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View />
              )}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: s(8) }}>
                {!embedded && (
                  <TouchableOpacity
                    onPress={handleTogglePinToHome}
                    style={[
                      styles.topIconBtn,
                      {
                        width: s(38),
                        height: s(38),
                        borderRadius: s(19),
                        borderWidth: isPinnedToHome ? 1 : 0,
                        borderColor: Colors.borderAccent,
                      },
                    ]}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    accessibilityLabel={isPinnedToHome ? 'Unpin playlist' : 'Pin playlist'}
                  >
                    <Pin
                      size={s(18)}
                      color={isPinnedToHome ? Colors.mauve : Colors.textPrimary}
                      fill={isPinnedToHome ? Colors.mauve : 'none'}
                    />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setIsMenuOpen(true);
                  }}
                  style={[styles.topIconBtn, { width: s(38), height: s(38), borderRadius: s(19) }]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  accessibilityLabel="Playlist menu"
                >
                  <MoreVertical size={s(21)} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Centered Hero Cover */}
            <View
              style={[
                styles.heroArtContainer,
                {
                  width: heroArtSize,
                  height: heroArtSize,
                  borderRadius: s(16),
                  marginBottom: vs(16),
                },
              ]}
            >
              {isLikedSongs ? (
                <LikedSongsBadge size={heroArtSize} borderRadius={s(16)} iconSize={s(64)} />
              ) : isDownloads ? (
                <DownloadsBadge size={heroArtSize} borderRadius={s(16)} iconSize={s(64)} />
              ) : heroArtworks.length === 0 ? (
                <View style={styles.heroPlaceholder}>
                  <ListMusic size={s(52)} color={Colors.textMuted} />
                </View>
              ) : heroArtworks.some((u) => u.toLowerCase().includes('mosaic.scdn.co')) ||
                heroArtworks.length < 4 ? (
                <Image
                  source={{ uri: heroArtworks[0] }}
                  style={styles.heroSingleCover}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.heroMosaicGrid}>
                  {heroArtworks.map((uri, i) => (
                    <Image
                      key={`${i}_${uri}`}
                      source={{ uri }}
                      style={styles.heroQuarter}
                      resizeMode="cover"
                    />
                  ))}
                </View>
              )}
            </View>

            {/* Title & Actions Row */}
            <View style={[styles.heroInfoRow, { gap: s(12) }]}>
              <View style={styles.heroTextCol}>
                {!isSpecialCollection && isEditingTitle ? (
                  <TextInput
                    style={[styles.editTitleInput, { fontSize: fs(23) }]}
                    value={editedTitle}
                    onChangeText={setEditedTitle}
                    autoFocus
                    onBlur={handleSaveTitle}
                    onSubmitEditing={handleSaveTitle}
                  />
                ) : isSpecialCollection ? (
                  <View style={styles.titleRow}>
                    <Text
                      style={[styles.playlistTitle, { fontSize: fs(23) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      ellipsizeMode="tail"
                    >
                      {isLikedSongs ? 'Liked Songs' : 'Downloads'}
                    </Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={() => setIsEditingTitle(true)}
                    style={styles.titleRow}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[styles.playlistTitle, { fontSize: fs(23) }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                      ellipsizeMode="tail"
                    >
                      {editedTitle}
                    </Text>
                    <Edit2 size={s(15)} color={Colors.textSecondary} style={{ marginLeft: 8, flexShrink: 0 }} />
                  </TouchableOpacity>
                )}

                <Text style={[styles.playlistSubtitle, { fontSize: fs(12.5) }]}>
                  {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} •{' '}
                  {isLikedSongs
                    ? 'Liked collection'
                    : isDownloads
                      ? 'Offline library'
                      : 'Custom playlist'}
                </Text>
              </View>

              <View style={[styles.heroControls, { gap: s(10) }]}>
                {!isDownloads && (
                  <TouchableOpacity
                    onPress={handleDownloadPlaylist}
                    style={[
                      styles.shuffleBtn,
                      { width: s(42), height: s(42), borderRadius: s(21) },
                      (tracks.length === 0 || isBatchDownloading) && styles.btnDisabled,
                    ]}
                    disabled={tracks.length === 0 || isBatchDownloading}
                    activeOpacity={0.8}
                    accessibilityLabel="Download Playlist"
                  >
                    <Download size={s(18)} color={Colors.textPrimary} />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={handleShufflePlay}
                  style={[
                    styles.shuffleBtn,
                    { width: s(42), height: s(42), borderRadius: s(21) },
                    tracks.length === 0 && styles.btnDisabled,
                  ]}
                  disabled={tracks.length === 0}
                  activeOpacity={0.8}
                  accessibilityLabel="Shuffle play"
                >
                  <Shuffle size={s(18)} color={Colors.textPrimary} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handlePlayAll}
                  style={[
                    styles.playHeroBtn,
                    {
                      width: s(50),
                      height: s(50),
                      borderRadius: s(25),
                      backgroundColor: isDownloads ? '#74C7EC' : Colors.mauve,
                    },
                    tracks.length === 0 && styles.btnDisabled,
                  ]}
                  disabled={tracks.length === 0}
                  activeOpacity={0.85}
                  accessibilityLabel="Play all"
                >
                  <Play size={s(21)} color={Colors.canvas} fill={Colors.canvas} style={{ marginLeft: 2 }} />
                </TouchableOpacity>
              </View>
            </View>

            {showBatchBanner && (
              <View style={styles.batchBanner}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.batchBannerTitle}>
                    {isBatchPaused
                      ? 'Download Paused'
                      : isBatchDownloading
                        ? `Downloading Playlist (${batchDoneCount}/${tracks.length})`
                        : `Downloaded ${batchDoneCount}/${tracks.length} • ${batchFailedCount} failed`}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {isBatchDownloading ? (
                    <>
                      <TouchableOpacity onPress={handleTogglePauseBatch} style={styles.batchBtn}>
                        <Text style={styles.batchBtnText}>{isBatchPaused ? 'Resume' : 'Pause'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={handleCancelBatch} style={styles.batchBtn}>
                        <Text style={[styles.batchBtnText, { color: Colors.red }]}>Cancel</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    batchFailedCount > 0 && (
                      <TouchableOpacity onPress={handleRetryFailed} style={styles.batchBtn}>
                        <Text style={styles.batchBtnText}>Retry Failed</Text>
                      </TouchableOpacity>
                    )
                  )}
                </View>
              </View>
            )}
          </LinearGradient>
          </View>
        }
        renderItem={renderTrackItem}
        ListEmptyComponent={
          isLoadingTracks ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator size="large" color={Colors.mauve} />
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              {isLikedSongs ? (
                <Heart size={s(46)} color={Colors.mauve} />
              ) : isDownloads ? (
                <ArrowDownToLine size={s(46)} color="#74C7EC" />
              ) : (
                <ListMusic size={s(46)} color={Colors.textMuted} />
              )}
              <Text style={[styles.emptyText, { fontSize: fs(16) }]}>
                {isLikedSongs
                  ? 'No liked songs yet.'
                  : isDownloads
                    ? 'No offline music yet.'
                    : 'This playlist has no songs yet.'}
              </Text>
              <Text style={[styles.emptySubtext, { fontSize: fs(13.5) }]}>
                {isLikedSongs
                  ? 'Tap the heart icon on any track to save it here.'
                  : isDownloads
                    ? 'Tap download on any track in Now Playing or a playlist to listen offline.'
                    : 'Search for tracks or tap the menu icon above to import a .vibe playlist.'}
              </Text>
            </View>
          )
        }
      />

      {/* Per-Track Bottom Sheet Modal */}
      {trackMenuTarget && (
        <Modal
          visible={!!trackMenuTarget}
          transparent
          animationType="fade"
          onRequestClose={() => setTrackMenuTarget(null)}
        >
          <TouchableWithoutFeedback onPress={() => setTrackMenuTarget(null)}>
            <View style={styles.modalOverlay}>
              <TouchableWithoutFeedback>
                <View style={styles.menuCard}>
                  <View style={styles.menuHeader}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={styles.menuTitle} numberOfLines={1}>
                        {trackMenuTarget.track.title}
                      </Text>
                      <Text style={styles.menuItemSubtitle} numberOfLines={1}>
                        {trackMenuTarget.track.artist}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setTrackMenuTarget(null)}>
                      <X size={20} color={Colors.textMuted} />
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      const t = trackMenuTarget.track;
                      setTrackMenuTarget(null);
                      addToQueue({
                        videoId: t.videoId,
                        title: t.title,
                        artist: t.artist,
                        artworkUrl: t.artworkUrl,
                        durationSec: t.durationSec,
                      });
                      showToast(`Queued "${t.title}"`);
                    }}
                  >
                    <Plus size={18} color={Colors.textSecondary} />
                    <Text style={styles.menuItemTitle}>Add to Up Next</Text>
                  </TouchableOpacity>

                  {!isDownloads && (
                    <TouchableOpacity
                      style={styles.menuItem}
                      onPress={() => {
                        const t = trackMenuTarget.track;
                        setTrackMenuTarget(null);
                        downloadTrack({
                          videoId: t.videoId,
                          title: t.title,
                          artist: t.artist,
                          artworkUrl: t.artworkUrl,
                          durationSec: t.durationSec,
                        });
                      }}
                    >
                      <Download size={18} color={Colors.textSecondary} />
                      <Text style={styles.menuItemTitle}>Download for Offline</Text>
                    </TouchableOpacity>
                  )}

                  {!isLikedSongs && (
                    <TouchableOpacity
                      style={styles.menuItem}
                      onPress={() => {
                        const t = trackMenuTarget.track;
                        setTrackMenuTarget(null);
                        void toggleLike({
                          videoId: t.videoId,
                          title: t.title,
                          artist: t.artist,
                          artworkUrl: t.artworkUrl,
                          durationSec: t.durationSec,
                        });
                      }}
                    >
                      <Heart
                        size={18}
                        color={isLiked(trackMenuTarget.track.videoId) ? Colors.mauve : Colors.textSecondary}
                        fill={isLiked(trackMenuTarget.track.videoId) ? Colors.mauve : 'none'}
                      />
                      <Text style={styles.menuItemTitle}>
                        {isLiked(trackMenuTarget.track.videoId)
                          ? 'Remove from Liked Songs'
                          : 'Add to Liked Songs'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {!isSpecialCollection && tracks.length > 1 && (
                    <View style={styles.menuItem}>
                      <ListMusic size={18} color={Colors.textSecondary} />
                      <Text style={[styles.menuItemTitle, { flex: 1 }]}>Reorder</Text>
                      <View style={styles.reorderPillGroup}>
                        <TouchableOpacity
                          onPress={() => {
                            const idx = trackMenuTarget.index;
                            setTrackMenuTarget(null);
                            handleMoveUp(idx);
                          }}
                          disabled={trackMenuTarget.index <= 0}
                          style={[
                            styles.reorderIconBtn,
                            trackMenuTarget.index <= 0 && styles.btnDisabled,
                          ]}
                          accessibilityLabel="Move track up"
                        >
                          <ChevronUp size={17} color={Colors.textPrimary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            const idx = trackMenuTarget.index;
                            setTrackMenuTarget(null);
                            handleMoveDown(idx);
                          }}
                          disabled={trackMenuTarget.index >= tracks.length - 1}
                          style={[
                            styles.reorderIconBtn,
                            trackMenuTarget.index >= tracks.length - 1 && styles.btnDisabled,
                          ]}
                          accessibilityLabel="Move track down"
                        >
                          <ChevronDown size={17} color={Colors.textPrimary} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      const t = trackMenuTarget.track;
                      setTrackMenuTarget(null);
                      void handleRemoveTrack(t);
                    }}
                  >
                    <Trash2 size={18} color="rgba(243, 139, 168, 0.85)" />
                    <Text style={[styles.menuItemTitle, { color: Colors.red }]}>
                      {isLikedSongs
                        ? 'Remove from Liked Songs'
                        : isDownloads
                          ? 'Remove from Downloads'
                          : 'Remove from Playlist'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
      )}

      {/* Playlist Options Modal (Three Dots -> Load -> Import / Export as .vibe) */}
      <Modal
        visible={isMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setIsMenuOpen(false);
          setMenuView('main');
        }}
      >
        <TouchableWithoutFeedback
          onPress={() => {
            setIsMenuOpen(false);
            setMenuView('main');
          }}
        >
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.menuCard}>
                {menuView === 'main' ? (
                  <>
                    <View style={styles.menuHeader}>
                      <Text style={styles.menuTitle}>
                        {isLikedSongs ? 'Liked Songs Options' : isDownloads ? 'Downloads Options' : 'Playlist Options'}
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setIsMenuOpen(false);
                          setMenuView('main');
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <X size={20} color={Colors.textMuted} />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.menuItem}>
                      <Pin
                        size={18}
                        color={isPinnedToHome ? Colors.mauve : Colors.textSecondary}
                        fill={isPinnedToHome ? Colors.mauve : 'none'}
                      />
                      <View style={styles.menuItemTextGroup}>
                        <Text style={styles.menuItemTitle}>
                          {isSpecialCollection ? 'Pin to Home' : 'Pin Playlist'}
                        </Text>
                        <Text style={styles.menuItemSubtitle}>
                          {isSpecialCollection
                            ? 'Show in Pinned section on Home'
                            : 'Pin to Home and top of Library'}
                        </Text>
                      </View>
                      <Switch
                        value={isPinnedToHome}
                        onValueChange={handleTogglePinToHome}
                        trackColor={{ false: Colors.surfacePill, true: Colors.mauve }}
                        thumbColor="#FFFFFF"
                      />
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        if (isSpecialCollection) {
                          void handleExportVibe();
                        } else {
                          setMenuView('load');
                        }
                      }}
                      style={styles.menuItem}
                      activeOpacity={0.7}
                    >
                      {isSpecialCollection ? (
                        <Share2 size={18} color={Colors.textSecondary} />
                      ) : (
                        <FolderOpen size={18} color={Colors.textSecondary} />
                      )}
                      <View style={styles.menuItemTextGroup}>
                        <Text style={styles.menuItemTitle}>
                          {isSpecialCollection ? 'Export as .vibe' : 'Load'}
                        </Text>
                        <Text style={styles.menuItemSubtitle}>
                          {isSpecialCollection
                            ? `Share ${isLikedSongs ? 'Liked Songs' : 'Downloads'} as .vibe file`
                            : 'Import or export .vibe & public links'}
                        </Text>
                      </View>
                      {!isSpecialCollection && <ChevronRight size={18} color={Colors.textMuted} />}
                    </TouchableOpacity>

                    {!isSpecialCollection && (
                      <TouchableOpacity
                        onPress={() => {
                          setIsMenuOpen(false);
                          setMenuView('main');
                          handleDeletePlaylist();
                        }}
                        style={styles.menuItem}
                        activeOpacity={0.7}
                      >
                        <Trash2 size={18} color="rgba(243, 139, 168, 0.85)" />
                        <View style={styles.menuItemTextGroup}>
                          <Text style={[styles.menuItemTitle, { color: Colors.red }]}>
                            Delete Playlist
                          </Text>
                          <Text style={styles.menuItemSubtitle}>Remove this playlist from your library</Text>
                        </View>
                      </TouchableOpacity>
                    )}
                  </>
                ) : (
                  <>
                    <View style={styles.menuHeader}>
                      <TouchableOpacity
                        onPress={() => setMenuView('main')}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <ArrowLeft size={18} color={Colors.textPrimary} />
                        <Text style={styles.menuTitle}>Load</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setIsMenuOpen(false);
                          setMenuView('main');
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <X size={20} color={Colors.textMuted} />
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity onPress={handleExportVibe} style={styles.menuItem} activeOpacity={0.7}>
                      <Share2 size={18} color={Colors.textSecondary} />
                      <View style={styles.menuItemTextGroup}>
                        <Text style={styles.menuItemTitle}>Export as .vibe</Text>
                        <Text style={styles.menuItemSubtitle}>Share playlist as cross-platform .vibe file</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity onPress={handleImportVibe} style={styles.menuItem} activeOpacity={0.7}>
                      <FileDown size={18} color={Colors.textSecondary} />
                      <View style={styles.menuItemTextGroup}>
                        <Text style={styles.menuItemTitle}>Import .vibe</Text>
                        <Text style={styles.menuItemSubtitle}>Append tracks from a local .vibe file</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        setIsMenuOpen(false);
                        setMenuView('main');
                        setIsLinkModalOpen(true);
                      }}
                      style={styles.menuItem}
                      activeOpacity={0.7}
                    >
                      <Link2 size={18} color={Colors.textSecondary} />
                      <View style={styles.menuItemTextGroup}>
                        <Text style={styles.menuItemTitle}>Import from Link</Text>
                        <Text style={styles.menuItemSubtitle}>Append tracks from a public playlist link</Text>
                      </View>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Import from Link Modal */}
      <Modal
        visible={isLinkModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!isImportingLink) setIsLinkModalOpen(false); }}
      >
        <TouchableWithoutFeedback onPress={() => !isImportingLink && setIsLinkModalOpen(false)}>
          <View style={styles.linkModalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.linkModalBox}>
                <View style={styles.menuHeader}>
                  <Text style={styles.menuTitle}>Import from Link</Text>
                  <TouchableOpacity
                    onPress={() => !isImportingLink && setIsLinkModalOpen(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={styles.linkInput}
                  placeholder="Paste public playlist link..."
                  placeholderTextColor={Colors.textMuted}
                  value={importLink}
                  onChangeText={setImportLink}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                  editable={!isImportingLink}
                />

                <TouchableOpacity
                  onPress={handleImportFromLink}
                  style={[
                    styles.linkImportBtn,
                    (!importLink.trim() || isImportingLink) && styles.btnDisabled,
                  ]}
                  disabled={!importLink.trim() || isImportingLink}
                  activeOpacity={0.85}
                >
                  {isImportingLink ? (
                    <ActivityIndicator size="small" color={Colors.canvas} />
                  ) : (
                    <>
                      <Link2 size={16} color={Colors.canvas} />
                      <Text style={styles.linkImportBtnText}>Append Tracks</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Custom Delete Playlist Confirmation Modal (Catppuccin Mocha Mauve) */}
      <Modal
        visible={isDeleteConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDeleteConfirmOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsDeleteConfirmOpen(false)}>
          <View style={styles.linkModalOverlay}>
            <TouchableWithoutFeedback>
              <View style={[styles.confirmModalBox, { padding: s(20), borderRadius: s(20) }]}>
                <View style={styles.confirmIconWrap}>
                  <Trash2 size={s(20)} color="rgba(243, 139, 168, 0.88)" />
                </View>
                <Text style={[styles.confirmTitle, { fontSize: fs(18) }]}>
                  Delete Playlist?
                </Text>
                <Text style={[styles.confirmDesc, { fontSize: fs(13.5) }]}>
                  Are you sure you want to delete "{editedTitle}"? This removes the playlist from your library.
                </Text>
                <View style={styles.confirmActions}>
                  <TouchableOpacity
                    onPress={() => setIsDeleteConfirmOpen(false)}
                    style={styles.confirmCancelBtn}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.confirmCancelText, { fontSize: fs(14) }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={confirmDeletePlaylist}
                    style={styles.confirmDeleteBtn}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.confirmDeleteText, { fontSize: fs(14) }]}>Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Confirm Remove Downloaded Track Modal */}
      <Modal
        visible={!!downloadRemoveTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setDownloadRemoveTarget(null)}
      >
        <TouchableWithoutFeedback onPress={() => setDownloadRemoveTarget(null)}>
          <View style={styles.linkModalOverlay}>
            <TouchableWithoutFeedback>
              <View style={[styles.confirmModalBox, { padding: s(20), borderRadius: s(20) }]}>
                <View style={styles.confirmIconWrap}>
                  <Trash2 size={s(20)} color="rgba(243, 139, 168, 0.88)" />
                </View>
                <Text style={[styles.confirmTitle, { fontSize: fs(18) }]}>
                  Remove Download?
                </Text>
                <Text style={[styles.confirmDesc, { fontSize: fs(13.5) }]}>
                  Remove "{downloadRemoveTarget?.title}" from offline downloads? You can download it again anytime.
                </Text>
                <View style={styles.confirmActions}>
                  <TouchableOpacity
                    onPress={() => setDownloadRemoveTarget(null)}
                    style={styles.confirmCancelBtn}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.confirmCancelText, { fontSize: fs(14) }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={confirmRemoveDownloadedTrack}
                    style={styles.confirmDeleteBtn}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.confirmDeleteText, { fontSize: fs(14) }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.canvas,
  },
  heroGradient: {
    paddingHorizontal: 18,
    paddingBottom: 18,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  topIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(17, 17, 27, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroArtContainer: {
    alignSelf: 'center',
    width: 172,
    height: 172,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: Colors.surface,
    marginBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 10,
  },
  heroPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroSingleCover: {
    width: '100%',
    height: '100%',
  },
  heroMosaicGrid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  heroQuarter: {
    width: '50%',
    height: '50%',
  },
  heroInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroTextCol: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  playlistTitle: {
    ...Typography.heroTitle,
    fontSize: 24,
    flexShrink: 1,
  },
  editTitleInput: {
    ...Typography.heroTitle,
    fontSize: 24,
    color: Colors.mauve,
    borderBottomColor: Colors.mauve,
    borderBottomWidth: 1.5,
    paddingVertical: 2,
  },
  playlistSubtitle: {
    ...Typography.caption,
    marginTop: 4,
  },
  heroControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  shuffleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  playHeroBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.mauve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.4,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  trackRowActive: {
    backgroundColor: 'rgba(203, 166, 247, 0.08)',
  },
  trackMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  meta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  trackTitle: {
    ...Typography.titleMedium,
    fontSize: 14.5,
  },
  trackArtist: {
    ...Typography.caption,
    marginTop: 2,
  },
  trackMoreBtn: {
    padding: 8,
  },
  batchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    gap: 10,
  },
  batchBannerTitle: {
    color: Colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  batchBtn: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: Colors.surfacePill,
  },
  batchBtnText: {
    color: Colors.mauve,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 48,
    paddingHorizontal: 32,
  },
  emptyText: {
    ...Typography.titleMedium,
    fontSize: 16,
    marginTop: 12,
  },
  emptySubtext: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  menuCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  menuTitle: {
    ...Typography.titleMedium,
    fontSize: 16,
  },
  menuSectionLabel: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    gap: 12,
  },
  reorderPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reorderIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuItemTextGroup: {
    flex: 1,
  },
  menuItemTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '500',
  },
  menuItemSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  linkModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  linkModalBox: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
  linkInput: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  linkImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.mauve,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 14,
  },
  linkImportBtnText: {
    color: Colors.canvas,
    fontSize: 14,
    fontWeight: '700',
  },
  pinPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pinPillText: {
    fontWeight: '700',
  },
  confirmModalBox: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    alignItems: 'center',
  },
  confirmIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  confirmTitle: {
    ...Typography.titleMedium,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  confirmDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  confirmCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  confirmDeleteBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(243, 139, 168, 0.14)',
    borderColor: 'rgba(243, 139, 168, 0.36)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDeleteText: {
    color: Colors.red,
    fontWeight: '700',
  },
});
