import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowDownToLine,
  Check,
  FileDown,
  FolderPlus,
  Heart,
  Link2,
  ListMusic,
  Play,
  Plus,
  Settings as SettingsIcon,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { LikedSongsBadge } from '../components/LikedSongsBadge';
import { SongArtwork } from '../components/SongArtwork';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { Colors, Typography } from '../theme/catppuccin';
import { DownloadedTrack, LIKED_SONGS_PLAYLIST_ID, Playlist, Track } from '../types';
import { importPlaylistFromUrl, pickAndParseVibePlaylist } from '../services/vibePlaylistService';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

interface LibraryScreenProps {
  onOpenPlaylist: (playlist: Playlist) => void;
  onOpenSettings?: () => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  onOpenPlaylist,
  onOpenSettings,
}) => {
  const {
    playlists,
    likedTracks,
    downloadedTracks,
    playbackState,
    createPlaylist,
    addTrackToPlaylist,
    playTrack,
    toggleLike,
    removeDownload,
    showToast,
  } = usePlayer();
  const { colors, isNewYear } = useAppTheme();

  const likedTotalDurationSec = likedTracks.reduce(
    (sum, t) => sum + (Number.isFinite(t.durationSec) ? t.durationSec : 0),
    0
  );
  const likedSongsPlaylist: Playlist = {
    id: LIKED_SONGS_PLAYLIST_ID,
    name: 'Liked Songs',
    createdAt: 0,
    trackCount: likedTracks.length,
    totalDurationSec: likedTotalDurationSec,
  };
  const playlistsWithLiked: Playlist[] = [likedSongsPlaylist, ...playlists];

  const [activeTab, setActiveTab] = useState<'playlists' | 'liked' | 'downloaded'>('playlists');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importLink, setImportLink] = useState('');
  const [isImportingLink, setIsImportingLink] = useState(false);

  const handleImportVibeToLibrary = async () => {
    setIsImportModalOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const parsed = await pickAndParseVibePlaylist();
      if (!parsed || parsed.tracks.length === 0) {
        showToast('No tracks found in .vibe file');
        return;
      }
      const title = parsed.title || 'Imported Playlist';
      const pl = await createPlaylist(title);
      for (const track of parsed.tracks) {
        await addTrackToPlaylist(pl.id, track);
      }
      showToast(`Imported "${pl.name}" (${parsed.tracks.length} tracks)`);
    } catch (e: any) {
      console.warn('Import vibe error', e);
      showToast(toFriendlyErrorMessage(e, 'Import canceled'));
    }
  };

  const handleImportFromLink = async () => {
    if (!importLink.trim() || isImportingLink) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsImportingLink(true);
    try {
      const parsed = await importPlaylistFromUrl(importLink.trim());
      const title = parsed.title || 'Imported Playlist';
      const pl = await createPlaylist(title);
      for (const track of parsed.tracks) {
        await addTrackToPlaylist(pl.id, track);
      }
      setImportLink('');
      setIsImportModalOpen(false);
      showToast(`Imported "${pl.name}" (${parsed.tracks.length} tracks)`);
    } catch (e: any) {
      console.warn('Import link error', e);
      showToast(toFriendlyErrorMessage(e, 'Could not import playlist from this link'));
    } finally {
      setIsImportingLink(false);
    }
  };

  const formatTotalDuration = (sec: number) => {
    if (!sec || sec <= 0) return '0 min';
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins} min`;
  };

  const formatTrackDuration = (sec: number) => {
    const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    const m = Math.floor(safeSec / 60);
    const s = Math.floor(safeSec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const pl = await createPlaylist(newPlaylistName.trim());
      setNewPlaylistName('');
      setIsCreateModalOpen(false);
      showToast(`Created playlist "${pl.name}"`);
    } catch (e) {
      showToast(toFriendlyErrorMessage(e, 'Could not create playlist'));
    }
  };

  const mapDownloadedToTracks = (): Track[] =>
    (downloadedTracks || [])
      .filter((d) => Boolean(d && d.videoId))
      .map((d) => ({
        videoId: d.videoId,
        title: d.title ?? 'Unknown Track',
        artist: d.artist ?? 'Unknown Artist',
        artworkUrl: d.localArtworkUri || d.artworkUrl || '',
        durationSec: d.durationSec ?? 0,
        streamUrl: d.localUri,
        localUri: d.localUri,
      }));

  const handlePlayDownloaded = (index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const asTracks = mapDownloadedToTracks();
    if (asTracks.length === 0) return;
    const safeIndex = Math.max(0, Math.min(index, asTracks.length - 1));
    playTrack(asTracks[safeIndex], asTracks, safeIndex);
  };

  const handleShuffleDownloaded = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const asTracks = mapDownloadedToTracks();
    if (asTracks.length === 0) return;
    const shuffled = [...asTracks].sort(() => 0.5 - Math.random());
    playTrack(shuffled[0], shuffled, 0);
  };

  const handleDeleteDownloaded = async (track: DownloadedTrack) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    await removeDownload(track.videoId);
  };

  const renderCoverMosaic = (previews: string[] = []) => {
    const distinctPreviews = Array.from(
      new Set(
        (Array.isArray(previews) ? previews : [])
          .map((url) => (typeof url === 'string' ? url.trim() : ''))
          .filter((url) => url.length > 0)
      )
    );

    if (distinctPreviews.length === 0) {
      return (
        <View style={styles.mosaicPlaceholder}>
          <ListMusic size={34} color={Colors.textMuted} />
        </View>
      );
    }

    const hasMosaicUrl = distinctPreviews.some((url) =>
      url.toLowerCase().includes('mosaic.scdn.co')
    );

    if (hasMosaicUrl || distinctPreviews.length < 4) {
      return (
        <Image source={{ uri: distinctPreviews[0] }} style={styles.singleCover} resizeMode="cover" />
      );
    }

    return (
      <View style={styles.mosaicGrid}>
        {distinctPreviews.slice(0, 4).map((url, i) => (
          <Image key={`${i}_${url}`} source={{ uri: url }} style={styles.mosaicQuarter} resizeMode="cover" />
        ))}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.canvas }]}>
      {/* Top Gradient Header */}
      <LinearGradient
        colors={
          isNewYear
            ? ['rgba(180, 190, 254, 0.18)', colors.canvas]
            : ['rgba(137, 180, 250, 0.16)', colors.canvas]
        }
        style={styles.topGradient}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Your Library</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsImportModalOpen(true);
              }}
              style={[
                styles.pillBtn,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Import playlist"
            >
              <FileDown size={15} color={colors.mauve} />
              <Text style={[styles.pillBtnText, { color: colors.mauve }]}>Import</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsCreateModalOpen(true);
              }}
              style={[
                styles.iconCircle,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Create new playlist"
            >
              <Plus size={19} color={colors.textPrimary} />
            </TouchableOpacity>

            {onOpenSettings && (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onOpenSettings();
                }}
                style={[
                  styles.iconCircle,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
                accessibilityLabel="Settings"
              >
                <SettingsIcon size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Tabs: Playlists | Offline */}
        <View
          style={[
            styles.tabBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setActiveTab('playlists');
            }}
            style={[
              styles.tabButton,
              activeTab === 'playlists' && { backgroundColor: colors.mauve },
            ]}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tabButtonText,
                { color: colors.textSecondary },
                activeTab === 'playlists' && { color: colors.canvas, fontWeight: '700' },
              ]}
            >
              Playlists ({playlists.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setActiveTab('liked');
            }}
            style={[
              styles.tabButton,
              activeTab === 'liked' && { backgroundColor: colors.mauve },
            ]}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tabButtonText,
                { color: colors.textSecondary },
                activeTab === 'liked' && { color: colors.canvas, fontWeight: '700' },
              ]}
            >
              Liked ({likedTracks.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setActiveTab('downloaded');
            }}
            style={[
              styles.tabButton,
              activeTab === 'downloaded' && { backgroundColor: colors.mauve },
            ]}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.tabButtonText,
                { color: colors.textSecondary },
                activeTab === 'downloaded' && { color: colors.canvas, fontWeight: '700' },
              ]}
            >
              Downloaded ({downloadedTracks.length})
            </Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* IMPORTANT: Distinct key props prevent React Native FlatList numColumns invariant crash */}
      {activeTab === 'playlists' ? (
        <FlatList
          key="library-playlists-grid"
          data={playlistsWithLiked}
          keyExtractor={(item) => item.id}
          numColumns={2}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isLikedEntry = item.id === LIKED_SONGS_PLAYLIST_ID;
            return (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onOpenPlaylist(item);
                }}
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
                activeOpacity={0.82}
              >
                <View style={styles.coverWrapper} pointerEvents="none">
                  {isLikedEntry ? (
                    <LikedSongsBadge size={160} borderRadius={10} iconSize={52} />
                  ) : activeTab === 'liked' ? (
        <FlatList
          key="library-liked-list"
          data={likedTracks || []}
          keyExtractor={(item, index) => item?.videoId || `liked_${index}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            likedTracks.length > 0 ? (
              <LinearGradient
                colors={[colors.surfaceElevated, colors.surface]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.offlineHero}
              >
                <View>
                  <Text style={[styles.offlineHeroTitle, { color: colors.textPrimary }]}>
                    Liked Songs
                  </Text>
                  <Text style={[styles.offlineHeroSub, { color: colors.textSecondary }]}>
                    {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'} saved
                  </Text>
                </View>

                <View style={styles.offlineHeroActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      const shuffled = [...likedTracks].sort(() => 0.5 - Math.random());
                      playTrack(shuffled[0], shuffled, 0);
                    }}
                    style={[
                      styles.offlineShuffleBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                    activeOpacity={0.8}
                    accessibilityLabel="Shuffle liked songs"
                  >
                    <Shuffle size={17} color={colors.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      playTrack(likedTracks[0], likedTracks, 0);
                    }}
                    style={[styles.offlinePlayBtn, { backgroundColor: colors.mauve }]}
                    activeOpacity={0.85}
                    accessibilityLabel="Play liked songs"
                  >
                    <Play size={18} color={colors.canvas} fill={colors.canvas} style={{ marginLeft: 2 }} />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            if (!item) return null;
            const isCurrent = playbackState.currentTrack?.videoId === item.videoId;
            return (
              <View
                style={[
                  styles.downloadRow,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                  isCurrent && styles.downloadRowActive,
                ]}
              >
                <TouchableOpacity
                  style={styles.downloadRowMain}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    playTrack(item, likedTracks, index);
                  }}
                  activeOpacity={0.75}
                >
                  <SongArtwork uri={item.artworkUrl} size={48} borderRadius={8} />
                  <View style={styles.downloadRowMeta}>
                    <Text
                      style={[
                        styles.downloadRowTitle,
                        { color: colors.textPrimary },
                        isCurrent && { color: colors.mauve },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.downloadRowArtist, { color: colors.textSecondary, marginTop: 3 }]}
                      numberOfLines={1}
                    >
                      {item.artist}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.downloadRowRight}>
                  <Text style={styles.durationText}>{formatTrackDuration(item.durationSec)}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      void toggleLike(item);
                    }}
                    style={styles.deleteDownloadBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Remove from Liked Songs"
                  >
                    <Heart size={18} color={colors.mauve} fill={colors.mauve} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Heart size={48} color={colors.mauve} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No Liked Songs Yet
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Tap the heart icon on any track in Home, Search, or Now Playing to save it here.
              </Text>
            </View>
          }
        />
      ) : (
                    renderCoverMosaic(item.artworkPreviews)
                  )}
                </View>
                <Text style={[styles.playlistName, { color: colors.textPrimary }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.playlistMeta, { color: colors.textSecondary }]}>
                  {item.trackCount || 0} {(item.trackCount || 0) === 1 ? 'track' : 'tracks'}
                  {(item.totalDurationSec || 0) > 0
                    ? ` • ${formatTotalDuration(item.totalDurationSec || 0)}`
                    : ''}
                </Text>
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <FolderPlus size={48} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>No Playlists Yet</Text>
              <Text style={styles.emptySubtitle}>
                Create your first playlist and start curating your own music library.
              </Text>
              <TouchableOpacity
                onPress={() => setIsCreateModalOpen(true)}
                style={styles.emptyActionBtn}
                activeOpacity={0.8}
              >
                <Text style={styles.emptyActionText}>Create Playlist</Text>
              </TouchableOpacity>
            </View>
          }
        />
      ) : activeTab === 'liked' ? (
        <FlatList
          key="library-liked-list"
          data={likedTracks || []}
          keyExtractor={(item, index) => item?.videoId || `liked_${index}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            likedTracks.length > 0 ? (
              <LinearGradient
                colors={[colors.surfaceElevated, colors.surface]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.offlineHero}
              >
                <View>
                  <Text style={[styles.offlineHeroTitle, { color: colors.textPrimary }]}>
                    Liked Songs
                  </Text>
                  <Text style={[styles.offlineHeroSub, { color: colors.textSecondary }]}>
                    {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'} saved
                  </Text>
                </View>

                <View style={styles.offlineHeroActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      const shuffled = [...likedTracks].sort(() => 0.5 - Math.random());
                      playTrack(shuffled[0], shuffled, 0);
                    }}
                    style={[
                      styles.offlineShuffleBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                    activeOpacity={0.8}
                    accessibilityLabel="Shuffle liked songs"
                  >
                    <Shuffle size={17} color={colors.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      playTrack(likedTracks[0], likedTracks, 0);
                    }}
                    style={[styles.offlinePlayBtn, { backgroundColor: colors.mauve }]}
                    activeOpacity={0.85}
                    accessibilityLabel="Play liked songs"
                  >
                    <Play size={18} color={colors.canvas} fill={colors.canvas} style={{ marginLeft: 2 }} />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            if (!item) return null;
            const isCurrent = playbackState.currentTrack?.videoId === item.videoId;
            return (
              <View
                style={[
                  styles.downloadRow,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                  isCurrent && styles.downloadRowActive,
                ]}
              >
                <TouchableOpacity
                  style={styles.downloadRowMain}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    playTrack(item, likedTracks, index);
                  }}
                  activeOpacity={0.75}
                >
                  <SongArtwork uri={item.artworkUrl} size={48} borderRadius={8} />
                  <View style={styles.downloadRowMeta}>
                    <Text
                      style={[
                        styles.downloadRowTitle,
                        { color: colors.textPrimary },
                        isCurrent && { color: colors.mauve },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.downloadRowArtist, { color: colors.textSecondary, marginTop: 3 }]}
                      numberOfLines={1}
                    >
                      {item.artist}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.downloadRowRight}>
                  <Text style={styles.durationText}>{formatTrackDuration(item.durationSec)}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      void toggleLike(item);
                    }}
                    style={styles.deleteDownloadBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Remove from Liked Songs"
                  >
                    <Heart size={18} color={colors.mauve} fill={colors.mauve} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Heart size={48} color={colors.mauve} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No Liked Songs Yet
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Tap the heart icon on any track in Home, Search, or Now Playing to save it here.
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          key="library-downloaded-list"
          data={downloadedTracks || []}
          keyExtractor={(item, index) => item?.videoId || `dl_${index}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            downloadedTracks.length > 0 ? (
              <LinearGradient
                colors={[Colors.surfaceElevated, Colors.surface]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.offlineHero}
              >
                <View>
                  <Text style={styles.offlineHeroTitle}>Offline Library</Text>
                  <Text style={styles.offlineHeroSub}>
                    {downloadedTracks.length} {downloadedTracks.length === 1 ? 'track' : 'tracks'} ready without internet
                  </Text>
                </View>

                <View style={styles.offlineHeroActions}>
                  <TouchableOpacity
                    onPress={handleShuffleDownloaded}
                    style={styles.offlineShuffleBtn}
                    activeOpacity={0.8}
                  >
                    <Shuffle size={17} color={Colors.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handlePlayDownloaded(0)}
                    style={styles.offlinePlayBtn}
                    activeOpacity={0.85}
                  >
                    <Play size={18} color={Colors.canvas} fill={Colors.canvas} style={{ marginLeft: 2 }} />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            if (!item) return null;
            const title = item.title ?? 'Unknown Track';
            const artist = item.artist ?? 'Unknown Artist';
            const durationSec = item.durationSec ?? 0;
            const artworkUri = item.localArtworkUri || item.artworkUrl || '';
            const isCurrent = playbackState.currentTrack?.videoId === item.videoId;

            return (
              <View style={[styles.downloadRow, isCurrent && styles.downloadRowActive]}>
                <TouchableOpacity
                  style={styles.downloadRowMain}
                  onPress={() => handlePlayDownloaded(index)}
                  activeOpacity={0.75}
                >
                  <SongArtwork uri={artworkUri} size={48} borderRadius={8} />
                  <View style={styles.downloadRowMeta}>
                    <Text
                      style={[styles.downloadRowTitle, isCurrent && { color: Colors.mauve }]}
                      numberOfLines={1}
                    >
                      {title}
                    </Text>
                    <View style={styles.downloadRowSub}>
                      <View style={styles.offlineBadge}>
                        <Check size={10} color={Colors.green} strokeWidth={3} />
                        <Text style={styles.offlineBadgeText}>Offline</Text>
                      </View>
                      <Text style={styles.downloadRowArtist} numberOfLines={1}>
                        {artist}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                <View style={styles.downloadRowRight}>
                  <Text style={styles.durationText}>{formatTrackDuration(durationSec)}</Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteDownloaded(item)}
                    style={styles.deleteDownloadBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Remove offline download"
                  >
                    <Trash2 size={17} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <ArrowDownToLine size={48} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>No Offline Music Yet</Text>
              <Text style={styles.emptySubtitle}>
                Tap the download button on any track in Now Playing to save it locally for offline listening.
              </Text>
            </View>
          }
        />
      )}

      {/* Import Playlist Modal (Link or .vibe File) */}
      <Modal
        visible={isImportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!isImportingLink) setIsImportModalOpen(false); }}
      >
        <TouchableWithoutFeedback onPress={() => !isImportingLink && setIsImportModalOpen(false)}>
          <View style={styles.backdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.modalBox}>
                <View style={styles.modalHeaderRow}>
                  <Text style={styles.modalTitle}>Import Playlist</Text>
                  <TouchableOpacity
                    onPress={() => !isImportingLink && setIsImportModalOpen(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.importLabel}>From Public Link</Text>
                <TextInput
                  style={styles.nameInput}
                  placeholder="Paste public playlist link..."
                  placeholderTextColor={Colors.textMuted}
                  value={importLink}
                  onChangeText={setImportLink}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!isImportingLink}
                />

                <TouchableOpacity
                  onPress={handleImportFromLink}
                  style={[
                    styles.importPrimaryBtn,
                    (!importLink.trim() || isImportingLink) && styles.buttonDisabled,
                  ]}
                  disabled={!importLink.trim() || isImportingLink}
                  activeOpacity={0.85}
                >
                  {isImportingLink ? (
                    <ActivityIndicator size="small" color={Colors.canvas} />
                  ) : activeTab === 'liked' ? (
        <FlatList
          key="library-liked-list"
          data={likedTracks || []}
          keyExtractor={(item, index) => item?.videoId || `liked_${index}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            likedTracks.length > 0 ? (
              <LinearGradient
                colors={[colors.surfaceElevated, colors.surface]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.offlineHero}
              >
                <View>
                  <Text style={[styles.offlineHeroTitle, { color: colors.textPrimary }]}>
                    Liked Songs
                  </Text>
                  <Text style={[styles.offlineHeroSub, { color: colors.textSecondary }]}>
                    {likedTracks.length} {likedTracks.length === 1 ? 'track' : 'tracks'} saved
                  </Text>
                </View>

                <View style={styles.offlineHeroActions}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      const shuffled = [...likedTracks].sort(() => 0.5 - Math.random());
                      playTrack(shuffled[0], shuffled, 0);
                    }}
                    style={[
                      styles.offlineShuffleBtn,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                    activeOpacity={0.8}
                    accessibilityLabel="Shuffle liked songs"
                  >
                    <Shuffle size={17} color={colors.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      playTrack(likedTracks[0], likedTracks, 0);
                    }}
                    style={[styles.offlinePlayBtn, { backgroundColor: colors.mauve }]}
                    activeOpacity={0.85}
                    accessibilityLabel="Play liked songs"
                  >
                    <Play size={18} color={colors.canvas} fill={colors.canvas} style={{ marginLeft: 2 }} />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            ) : undefined
          }
          renderItem={({ item, index }) => {
            if (!item) return null;
            const isCurrent = playbackState.currentTrack?.videoId === item.videoId;
            return (
              <View
                style={[
                  styles.downloadRow,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                  isCurrent && styles.downloadRowActive,
                ]}
              >
                <TouchableOpacity
                  style={styles.downloadRowMain}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    playTrack(item, likedTracks, index);
                  }}
                  activeOpacity={0.75}
                >
                  <SongArtwork uri={item.artworkUrl} size={48} borderRadius={8} />
                  <View style={styles.downloadRowMeta}>
                    <Text
                      style={[
                        styles.downloadRowTitle,
                        { color: colors.textPrimary },
                        isCurrent && { color: colors.mauve },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text
                      style={[styles.downloadRowArtist, { color: colors.textSecondary, marginTop: 3 }]}
                      numberOfLines={1}
                    >
                      {item.artist}
                    </Text>
                  </View>
                </TouchableOpacity>

                <View style={styles.downloadRowRight}>
                  <Text style={styles.durationText}>{formatTrackDuration(item.durationSec)}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      void toggleLike(item);
                    }}
                    style={styles.deleteDownloadBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Remove from Liked Songs"
                  >
                    <Heart size={18} color={colors.mauve} fill={colors.mauve} />
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Heart size={48} color={colors.mauve} />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                No Liked Songs Yet
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Tap the heart icon on any track in Home, Search, or Now Playing to save it here.
              </Text>
            </View>
          }
        />
      ) : (
                    <>
                      <Link2 size={16} color={Colors.canvas} />
                      <Text style={styles.confirmText}>Import from Link</Text>
                    </>
                  )}
                </TouchableOpacity>

                <View style={styles.importDividerRow}>
                  <View style={styles.importDividerLine} />
                  <Text style={styles.importDividerText}>OR</Text>
                  <View style={styles.importDividerLine} />
                </View>

                <TouchableOpacity
                  onPress={handleImportVibeToLibrary}
                  style={styles.importFileBtn}
                  disabled={isImportingLink}
                  activeOpacity={0.8}
                >
                  <FileDown size={17} color={Colors.mauve} />
                  <Text style={styles.importFileBtnText}>Choose .vibe File</Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Create Playlist Modal */}
      <Modal
        visible={isCreateModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsCreateModalOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsCreateModalOpen(false)}>
          <View style={styles.backdrop}>
            <TouchableWithoutFeedback>
              <View style={styles.modalBox}>
                <Text style={styles.modalTitle}>New Playlist</Text>
                <TextInput
                  style={styles.nameInput}
                  placeholder="Give your playlist a name..."
                  placeholderTextColor={Colors.textMuted}
                  value={newPlaylistName}
                  onChangeText={setNewPlaylistName}
                  autoFocus
                />
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    onPress={() => setIsCreateModalOpen(false)}
                    style={styles.cancelBtn}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={handleCreate}
                    style={[styles.confirmBtn, !newPlaylistName.trim() && styles.buttonDisabled]}
                    disabled={!newPlaylistName.trim()}
                  >
                    <Text style={styles.confirmText}>Create</Text>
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
  topGradient: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    ...Typography.heroTitle,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  pillBtnText: {
    color: Colors.mauve,
    fontSize: 12.5,
    fontWeight: '700',
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    marginTop: 14,
    gap: 6,
  },
  tabButton: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
  },
  tabButtonActive: {
    backgroundColor: Colors.mauve,
    borderColor: Colors.mauve,
  },
  tabButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  tabButtonTextActive: {
    color: Colors.canvas,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 190,
    paddingTop: 8,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  card: {
    width: '48.2%',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
  },
  coverWrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceElevated,
    marginBottom: 10,
  },
  mosaicPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  singleCover: {
    width: '100%',
    height: '100%',
  },
  mosaicGrid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  mosaicQuarter: {
    width: '50%',
    height: '50%',
  },
  playlistName: {
    ...Typography.titleMedium,
    fontSize: 14.5,
  },
  playlistMeta: {
    ...Typography.caption,
    marginTop: 3,
    fontSize: 11.5,
  },
  offlineHero: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  offlineHeroTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  offlineHeroSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 3,
  },
  offlineHeroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  offlineShuffleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  offlinePlayBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.mauve,
    justifyContent: 'center',
    alignItems: 'center',
  },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 9,
    marginBottom: 8,
  },
  downloadRowActive: {
    borderColor: Colors.borderAccent,
    backgroundColor: 'rgba(203, 166, 247, 0.08)',
  },
  downloadRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  downloadRowMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  downloadRowTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  downloadRowSub: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(166, 227, 161, 0.14)',
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  offlineBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.green,
  },
  downloadRowArtist: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Colors.textSecondary,
    flex: 1,
  },
  downloadRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  durationText: {
    ...Typography.timestamp,
    fontSize: 12,
    color: Colors.textMuted,
  },
  deleteDownloadBtn: {
    padding: 6,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 64,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    ...Typography.titleMedium,
    marginTop: 16,
  },
  emptySubtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  emptyActionBtn: {
    marginTop: 20,
    backgroundColor: Colors.mauve,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: 22,
  },
  emptyActionText: {
    color: Colors.canvas,
    fontWeight: '700',
    fontSize: 14,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalBox: {
    width: '100%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: {
    ...Typography.titleMedium,
    marginBottom: 16,
  },
  nameInput: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  cancelText: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  confirmBtn: {
    backgroundColor: Colors.mauve,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  confirmText: {
    color: Colors.canvas,
    fontWeight: '700',
    fontSize: 14,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  importLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontWeight: '600',
    marginBottom: 8,
  },
  importPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.mauve,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 12,
  },
  importDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 14,
  },
  importDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.borderSubtle,
  },
  importDividerText: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textMuted,
    fontWeight: '700',
  },
  importFileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.border,
    borderWidth: 1,
    paddingVertical: 11,
    borderRadius: 12,
  },
  importFileBtnText: {
    color: Colors.mauve,
    fontSize: 14,
    fontWeight: '600',
  },
});
