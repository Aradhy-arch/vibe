import React, { useMemo, useState } from 'react';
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
  FileDown,
  FolderPlus,
  Link2,
  ListMusic,
  Plus,
  Settings as SettingsIcon,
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
} from '../types';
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
    createPlaylist,
    addTrackToPlaylist,
    showToast,
  } = usePlayer();
  const { colors, isNewYear } = useAppTheme();
  const { width, s, fs, vs, isCompact } = useResponsive();
  const tabHorizontalPad = width < 380 ? s(6) : s(10);
  const tabFontSize = width < 380 ? fs(11.5) : fs(12.5);
  const tabGap = isCompact ? s(5) : s(6);

  const likedSongsPlaylist = useMemo<Playlist>(
    () => ({
      id: LIKED_SONGS_PLAYLIST_ID,
      name: 'Liked Songs',
      createdAt: 0,
      trackCount: likedTracks.length,
      totalDurationSec: likedTracks.reduce(
        (sum, t) => sum + (Number.isFinite(t.durationSec) ? t.durationSec : 0),
        0
      ),
    }),
    [likedTracks]
  );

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
    <View style={styles.container}>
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
          <Text
            style={[styles.headerTitle, { color: colors.textPrimary, fontSize: fs(25) }]}
            numberOfLines={1}
          >
            Your Library
          </Text>
          <View style={styles.headerActions}>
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

        {/* Segmented Tabs: Playlists | Downloaded (Liked removed) */}
        <View style={styles.tabBar}>
          <View
            style={[
              styles.tabButton,
              {
                paddingVertical: vs(6.5),
                paddingHorizontal: tabHorizontalPad,
                backgroundColor: colors.mauve,
                borderColor: colors.mauve,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              style={[
                styles.tabButtonText,
                { color: colors.canvas, fontSize: tabFontSize, fontWeight: '700' },
              ]}
            >
              Playlists ({playlists.length})
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenPlaylist(downloadsPlaylist);
            }}
            style={[
              styles.tabButton,
              {
                paddingVertical: vs(6.5),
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
              minimumFontScale={0.65}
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

      {/* Playlists Grid */}
      <FlatList
        key="library-playlists-grid"
        data={playlists}
        keyExtractor={(item) => item.id}
        numColumns={2}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        contentContainerStyle={[
          styles.listContent,
          { paddingHorizontal: s(18), paddingBottom: vs(190), paddingTop: vs(8) },
        ]}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onOpenPlaylist(item);
            }}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderSubtle,
                padding: s(10),
                borderRadius: s(14),
              },
            ]}
            activeOpacity={0.82}
          >
            <View style={[styles.coverWrapper, { borderRadius: s(10), marginBottom: vs(9) }]} pointerEvents="none">
              {renderCoverMosaic(item.artworkPreviews)}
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
                ? ` â€¢ ${formatTotalDuration(item.totalDurationSec || 0)}`
                : ''}
            </Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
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
        }
      />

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
                <View style={styles.modalBody}>
                  <Text style={[styles.modalSubTitle, { fontSize: fs(14), marginBottom: 12 }]}>
                    Import from
                  </Text>
                  <TouchableOpacity
                    onPress={() => setIsImportModalOpen(false)}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                  >
                    <Text style={[styles.modalBodyText, { color: Colors.muted }]}>Vibe link</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setIsImportModalOpen(false)}
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                  >
                    <Text style={[styles.modalBodyText, { color: Colors.muted }]}>.vibe file</Text>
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
  },
  topGradient: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderSubtle,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: Typography.fonts.bold,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillBtn: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    elevation: 1,
  },
  pillBtnText: {
    fontFamily: Typography.fonts.semibold,
    fontSize: 12,
  },
  iconCircle: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabButton: {
    flex: 1,
  },
  tabButtonText: {
    fontFamily: Typography.fonts.medium,
    textAlign: 'center',
  },
  mosaicPlaceholder: {
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: Colors.surface,
  },
  singleCover: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  mosaicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  mosaicQuarter: {
    width: '48%',
    aspectRatio: 1,
    borderRadius: 12,
    margin: 2,
  },
  listContent: {
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontFamily: Typography.fonts.bold,
    fontSize: 18,
    marginBottom: 10,
  },
  emptySubtitle: {
    fontFamily: Typography.fonts.regular,
    fontSize: 13.5,
    textAlign: 'center',
    marginTop: 10,
  },
  emptyActionBtn: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 20,
    backgroundColor: Colors.mauve,
  },
  emptyActionText: {
    fontFamily: Typography.fonts.medium,
    fontSize: 14,
    color: Colors.canvas,
  },
  modalBox: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 20,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontFamily: Typography.fonts.bold,
    fontSize: 18,
  },
  modalBody: {
    flex: 1,
  },
  modalSubTitle: {
    fontFamily: Typography.fonts.medium,
    fontSize: 14,
    marginBottom: 12,
  },
  modalBodyText: {
    fontFamily: Typography.fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
  },
});
