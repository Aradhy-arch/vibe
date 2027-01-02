import React, { useCallback, useMemo, useRef, useState } from 'react';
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
  Download,
  FileDown,
  FolderPlus,
  Heart,
  Link2,
  ListMusic,
  Pin,
  Plus,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useResponsive } from '../hooks/useResponsive';
import { Colors, Typography } from '../theme/catppuccin';
import {
  DOWNLOADS_PLAYLIST_ID,
  LIKED_SONGS_PLAYLIST_ID,
  Playlist,
  PlaylistTrack,
} from '../types';
import { PlaylistTrackRow } from './PlaylistDetailScreen';
import { importPlaylistFromUrl, pickAndParseVibePlaylist } from '../services/vibePlaylistService';
import { toFriendlyErrorMessage } from '../utils/errorMessages';

interface LibraryScreenProps {
  onOpenPlaylist: (playlist: Playlist) => void;
  onOpenSettings?: () => void;
}

type LibraryTab = 'playlists' | 'liked';

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  onOpenPlaylist,
  onOpenSettings,
}) => {
  const {
    playlists,
    likedTracks,
    downloadedTracks,
    playbackState,
    isLiked,
    toggleLike,
    playTrack,
    addToQueue,
    downloadTrack,
    settings,
    createPlaylist,
    addTrackToPlaylist,
    showToast,
  } = usePlayer();
  const { colors, isNewYear } = useAppTheme();
  const { width, s, fs, vs, isCompact } = useResponsive();
  const [activeTab, setActiveTab] = useState<LibraryTab>('playlists');
  const [likedTrackMenuTarget, setLikedTrackMenuTarget] = useState<PlaylistTrack | null>(null);
  const likedTracksRef = useRef(likedTracks);
  likedTracksRef.current = likedTracks;
  const tabHorizontalPad = width < 380 ? s(8) : s(10);
  const tabFontSize = fs(12.5);
  const tabGap = isCompact ? s(6) : s(8);

  const userPlaylists = useMemo(
    () =>
      playlists.filter(
        (pl) => pl.id !== LIKED_SONGS_PLAYLIST_ID && pl.id !== DOWNLOADS_PLAYLIST_ID
      ),
    [playlists]
  );

  const pinnedIdSet = useMemo(
    () =>
      new Set(
        (settings.pinnedPlaylistIds || []).filter(
          (id) => id !== LIKED_SONGS_PLAYLIST_ID && id !== DOWNLOADS_PLAYLIST_ID
        )
      ),
    [settings.pinnedPlaylistIds]
  );
  const orderedPlaylists = useMemo(() => {
    const pinned = userPlaylists.filter((pl) => pinnedIdSet.has(pl.id));
    const unpinned = userPlaylists.filter((pl) => !pinnedIdSet.has(pl.id));
    return [...pinned, ...unpinned];
  }, [userPlaylists, pinnedIdSet]);

  const downloadsPlaylist = useMemo<Playlist>(
    () => ({
      id: DOWNLOADS_PLAYLIST_ID,
      name: 'Downloads',
      createdAt: 0,
      trackCount: downloadedTracks.length,
      totalDurationSec: downloadedTracks.reduce(
        (sum, t) => sum + (Number.isFinite(t.durationSec) ? t.durationSec : 0),
        0
      ),
    }),
    [downloadedTracks]
  );

  const likedPlaylistTracks = useMemo<PlaylistTrack[]>(
    () =>
      likedTracks.map((t, idx) => ({
        id: `liked_${t.videoId}`,
        playlistId: LIKED_SONGS_PLAYLIST_ID,
        videoId: t.videoId,
        title: t.title,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
        durationSec: t.durationSec,
        position: idx,
      })),
    [likedTracks]
  );

  const artSize = s(46);
  const rowHeight = artSize + 16;
  const rowPaddingH = s(18);
  const titleFontSize = fs(14.5);
  const artistFontSize = fs(12);
  const currentVideoId = playbackState.currentTrack?.videoId;

  const formatTrackDuration = useCallback((sec: number) => {
    const safeSec = Number.isFinite(sec) && sec > 0 ? sec : 0;
    const m = Math.floor(safeSec / 60);
    const sVal = Math.floor(safeSec % 60);
    return `${m}:${sVal < 10 ? '0' : ''}${sVal}`;
  }, []);

  const handlePlayLikedTrack = useCallback(
    (index: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const list = likedTracksRef.current;
      if (!list[index]) return;
      playTrack(list[index], list, index);
    },
    [playTrack]
  );

  const handleToggleLikedTrack = useCallback(
    (track: PlaylistTrack) => {
      void toggleLike({
        videoId: track.videoId,
        title: track.title,
        artist: track.artist,
        artworkUrl: track.artworkUrl,
        durationSec: track.durationSec,
      });
    },
    [toggleLike]
  );

  const handleOpenLikedTrackMore = useCallback((track: PlaylistTrack) => {
    setLikedTrackMenuTarget(track);
  }, []);

  const likedKeyExtractor = useCallback((item: PlaylistTrack) => item.id, []);

  const getLikedItemLayout = useCallback(
    (_data: ArrayLike<PlaylistTrack> | null | undefined, index: number) => ({
      length: rowHeight,
      offset: rowHeight * index,
      index,
    }),
    [rowHeight]
  );

  const renderLikedTrackItem = useCallback(
    ({ item, index }: { item: PlaylistTrack; index: number }) => (
      <PlaylistTrackRow
        item={item}
        index={index}
        isCurrent={currentVideoId === item.videoId}
        isLiked={isLiked(item.videoId)}
        durationLabel={formatTrackDuration(item.durationSec)}
        artSize={artSize}
        rowHeight={rowHeight}
        rowPaddingH={rowPaddingH}
        titleFontSize={titleFontSize}
        artistFontSize={artistFontSize}
        onPlay={handlePlayLikedTrack}
        onToggleLike={handleToggleLikedTrack}
        onMore={handleOpenLikedTrackMore}
      />
    ),
    [
      artSize,
      artistFontSize,
      currentVideoId,
      formatTrackDuration,
      handleOpenLikedTrackMore,
      handlePlayLikedTrack,
      handleToggleLikedTrack,
      isLiked,
      rowHeight,
      rowPaddingH,
      titleFontSize,
    ]
  );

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
          <ListMusic size={s(32)} color={Colors.textMuted} />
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
        style={[
          styles.topGradient,
          { paddingHorizontal: s(18), paddingTop: vs(12), paddingBottom: vs(10) },
        ]}
      >
        <View style={styles.headerRow}>
          <Text
            style={[styles.headerTitle, { color: colors.textPrimary, fontSize: fs(25) }]}
            numberOfLines={1}
          >
            Your Library
          </Text>
          <View style={[styles.headerActions, { gap: s(7) }]}>
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsImportModalOpen(true);
              }}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  paddingVertical: vs(7),
                  paddingHorizontal: s(11),
                },
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Import playlist"
            >
              <FileDown size={s(14)} color={colors.mauve} />
              <Text style={[styles.pillBtnText, { color: colors.mauve, fontSize: fs(12) }]}>
                Import
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setIsCreateModalOpen(true);
              }}
              style={[
                styles.iconCircle,
                {
                  width: s(36),
                  height: s(36),
                  borderRadius: s(18),
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              activeOpacity={0.8}
              accessibilityLabel="Create new playlist"
            >
              <Plus size={s(18)} color={colors.textPrimary} />
            </TouchableOpacity>

            {onOpenSettings && (
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  onOpenSettings();
                }}
                style={[
                  styles.iconCircle,
                  {
                    width: s(36),
                    height: s(36),
                    borderRadius: s(18),
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                activeOpacity={0.8}
                accessibilityLabel="Settings"
              >
                <SettingsIcon size={s(17)} color={colors.textPrimary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Segmented Tabs: Playlists | Liked | Downloaded */}
        <View style={[styles.tabBar, { marginTop: vs(12), gap: tabGap }]}>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setActiveTab('playlists');
            }}
            style={[
              styles.tabButton,
              {
                paddingVertical: vs(7.5),
                paddingHorizontal: tabHorizontalPad,
                backgroundColor: activeTab === 'playlists' ? colors.mauve : colors.surfaceElevated,
                borderColor: activeTab === 'playlists' ? colors.mauve : colors.borderSubtle,
              },
            ]}
            activeOpacity={0.8}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              style={[
                styles.tabButtonText,
                {
                  color: activeTab === 'playlists' ? colors.canvas : colors.textSecondary,
                  fontSize: tabFontSize,
                  fontWeight: activeTab === 'playlists' ? '700' : '600',
                },
              ]}
            >
              Playlists ({userPlaylists.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setActiveTab('liked');
            }}
            style={[
              styles.tabButton,
              {
                paddingVertical: vs(7.5),
                paddingHorizontal: tabHorizontalPad,
                backgroundColor: activeTab === 'liked' ? colors.mauve : colors.surfaceElevated,
                borderColor: activeTab === 'liked' ? colors.mauve : colors.borderSubtle,
              },
            ]}
            activeOpacity={0.8}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              style={[
                styles.tabButtonText,
                {
                  color: activeTab === 'liked' ? colors.canvas : colors.textSecondary,
                  fontSize: tabFontSize,
                  fontWeight: activeTab === 'liked' ? '700' : '600',
                },
              ]}
            >
              Liked ({likedTracks.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenPlaylist(downloadsPlaylist);
            }}
            style={[
              styles.tabButton,
              {
                paddingVertical: vs(7.5),
                paddingHorizontal: tabHorizontalPad,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderSubtle,
              },
            ]}
            activeOpacity={0.8}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              style={[
                styles.tabButtonText,
                { color: colors.textSecondary, fontSize: tabFontSize },
              ]}
            >
              Downloaded ({downloadedTracks.length})
            </Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {activeTab === 'playlists' ? (
      <FlatList
        key="library-playlists-grid"
        data={orderedPlaylists}
        keyExtractor={(item) => item.id}
        numColumns={2}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={[
          styles.listContent,
          { paddingHorizontal: s(18), paddingBottom: vs(190), paddingTop: vs(8) },
        ]}
        ListHeaderComponent={
          orderedPlaylists.length > 0 ? (
            <View style={{ marginBottom: vs(10) }}>
              <Text style={[styles.sectionLabel, { color: colors.textSecondary, fontSize: fs(12), marginBottom: vs(2) }]}>
                Your Playlists
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const isPinned = pinnedIdSet.has(item.id);
          return (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onOpenPlaylist(item);
              }}
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: isPinned ? colors.borderAccent : colors.borderSubtle,
                  padding: s(10),
                  borderRadius: s(14),
                },
              ]}
              activeOpacity={0.82}
            >
              <View style={[styles.coverWrapper, { borderRadius: s(10), marginBottom: vs(9) }]} pointerEvents="none">
                {renderCoverMosaic(item.artworkPreviews)}
                {isPinned && (
                  <View
                    style={[
                      styles.pinBadge,
                      {
                        top: s(6),
                        right: s(6),
                        backgroundColor: colors.surfaceOverlay,
                        borderColor: colors.borderAccent,
                        borderRadius: s(999),
                        padding: s(5),
                      },
                    ]}
                  >
                    <Pin size={s(11)} color={colors.mauve} fill={colors.mauve} />
                  </View>
                )}
              </View>
              <Text
                style={[styles.playlistName, { color: colors.textPrimary, fontSize: fs(14) }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                ellipsizeMode="tail"
              >
                {item.name}
              </Text>
              <Text style={[styles.playlistMeta, { color: colors.textSecondary, fontSize: fs(11.5) }]}>
                {item.trackCount || 0} {(item.trackCount || 0) === 1 ? 'track' : 'tracks'}
                {(item.totalDurationSec || 0) > 0
                  ? ` • ${formatTotalDuration(item.totalDurationSec || 0)}`
                  : ''}
              </Text>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          userPlaylists.length === 0 ? (
            <View style={styles.emptyContainer}>
              <FolderPlus size={s(46)} color={Colors.textMuted} />
              <Text style={[styles.emptyTitle, { fontSize: fs(18) }]}>No Playlists Yet</Text>
              <Text style={[styles.emptySubtitle, { fontSize: fs(13.5) }]}>
                Create your first playlist and start curating your own music library.
              </Text>
              <TouchableOpacity
                onPress={() => setIsCreateModalOpen(true)}
                style={styles.emptyActionBtn}
                activeOpacity={0.8}
              >
                <Text style={[styles.emptyActionText, { fontSize: fs(14) }]}>Create Playlist</Text>
              </TouchableOpacity>
            </View>
          ) : undefined
        }
      />
      ) : (
        <FlatList
          key="library-liked-tracks"
          data={likedPlaylistTracks}
          keyExtractor={likedKeyExtractor}
          initialNumToRender={14}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews={true}
          getItemLayout={getLikedItemLayout}
          contentContainerStyle={{ paddingBottom: vs(190), paddingTop: vs(4) }}
          renderItem={renderLikedTrackItem}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Heart size={s(46)} color={colors.mauve} />
              <Text style={[styles.emptyTitle, { fontSize: fs(16) }]}>
                No liked songs yet.
              </Text>
              <Text style={[styles.emptySubtitle, { fontSize: fs(13.5) }]}>
                Tap the heart icon on any track to save it here.
              </Text>
            </View>
          }
        />
      )}

      {likedTrackMenuTarget && (
        <Modal
          visible={!!likedTrackMenuTarget}
          transparent
          animationType="fade"
          onRequestClose={() => setLikedTrackMenuTarget(null)}
        >
          <TouchableWithoutFeedback onPress={() => setLikedTrackMenuTarget(null)}>
            <View style={styles.trackMenuOverlay}>
              <TouchableWithoutFeedback>
                <View style={styles.trackMenuCard}>
                  <View style={styles.trackMenuHeader}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={styles.trackMenuTitle} numberOfLines={1}>
                        {likedTrackMenuTarget.title}
                      </Text>
                      <Text style={styles.trackMenuSubtitle} numberOfLines={1}>
                        {likedTrackMenuTarget.artist}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => setLikedTrackMenuTarget(null)}>
                      <X size={20} color={Colors.textMuted} />
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={styles.trackMenuItem}
                    onPress={() => {
                      const t = likedTrackMenuTarget;
                      setLikedTrackMenuTarget(null);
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
                    <Text style={styles.trackMenuItemText}>Add to Up Next</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.trackMenuItem}
                    onPress={() => {
                      const t = likedTrackMenuTarget;
                      setLikedTrackMenuTarget(null);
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
                    <Text style={styles.trackMenuItemText}>Download for Offline</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.trackMenuItem}
                    onPress={() => {
                      const t = likedTrackMenuTarget;
                      setLikedTrackMenuTarget(null);
                      void toggleLike({
                        videoId: t.videoId,
                        title: t.title,
                        artist: t.artist,
                        artworkUrl: t.artworkUrl,
                        durationSec: t.durationSec,
                      });
                    }}
                  >
                    <Trash2 size={18} color="rgba(243, 139, 168, 0.85)" />
                    <Text style={[styles.trackMenuItemText, { color: Colors.red }]}>
                      Remove from Liked Songs
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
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
              <View style={[styles.modalBox, { padding: s(20), borderRadius: s(20) }]}>
                <View style={styles.modalHeaderRow}>
                  <Text style={[styles.modalTitle, { fontSize: fs(18), marginBottom: 0 }]}>
                    Import Playlist
                  </Text>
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
              <View style={[styles.modalBox, { padding: s(20), borderRadius: s(20) }]}>
                <Text style={[styles.modalTitle, { fontSize: fs(18) }]}>New Playlist</Text>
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
    gap: 8,
  },
  headerTitle: {
    ...Typography.heroTitle,
    flexShrink: 1,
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
  },
  pillBtnText: {
    color: Colors.mauve,
    fontWeight: '700',
  },
  iconCircle: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    overflow: 'hidden',
  },
  tabButton: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tabButtonText: {
    fontWeight: '600',
    color: Colors.textSecondary,
    textAlign: 'center',
    flexShrink: 1,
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
    overflow: 'hidden',
  },
  sectionLabel: {
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  pinBadge: {
    position: 'absolute',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverWrapper: {
    position: 'relative',
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceElevated,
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
    flexShrink: 1,
  },
  playlistMeta: {
    ...Typography.caption,
    marginTop: 3,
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
    maxWidth: 400,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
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
    marginBottom: 12,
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
  trackMenuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  trackMenuCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  trackMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  trackMenuTitle: {
    ...Typography.titleMedium,
    fontSize: 16,
  },
  trackMenuSubtitle: {
    ...Typography.caption,
    marginTop: 2,
  },
  trackMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  trackMenuItemText: {
    ...Typography.body,
    fontSize: 14.5,
  },
});
