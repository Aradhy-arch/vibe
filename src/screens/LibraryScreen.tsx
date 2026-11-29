import React, { useState } from 'react';
import {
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
import {
  ArrowDownToLine,
  Check,
  FileDown,
  FolderPlus,
  ListMusic,
  Plus,
  Trash2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { SongArtwork } from '../components/SongArtwork';
import { usePlayer } from '../context/PlayerContext';
import { Colors, Typography } from '../theme/catppuccin';
import { DownloadedTrack, Playlist, Track } from '../types';
import { pickAndParseVibePlaylist } from '../services/vibePlaylistService';

interface LibraryScreenProps {
  onOpenPlaylist: (playlist: Playlist) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ onOpenPlaylist }) => {
  const {
    playlists,
    downloadedTracks,
    createPlaylist,
    addTrackToPlaylist,
    playTrack,
    removeDownload,
    showToast,
  } = usePlayer();

  const [activeTab, setActiveTab] = useState<'playlists' | 'downloaded'>('playlists');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const handleImportVibeToLibrary = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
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
      showToast(`Imported playlist "${pl.name}" (${parsed.tracks.length} tracks)`);
    } catch (e: any) {
      console.warn('Import vibe error', e);
      showToast(e.message || 'Import canceled');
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
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const pl = await createPlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
    setIsCreateModalOpen(false);
    showToast(`Created playlist "${pl.name}"`);
  };

  const handlePlayDownloaded = (track: DownloadedTrack, index: number) => {
    if (!track) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const asTracks: Track[] = (downloadedTracks || [])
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

    if (asTracks.length === 0) return;
    const safeIndex = Math.max(0, Math.min(index, asTracks.length - 1));
    playTrack(asTracks[safeIndex], asTracks, safeIndex);
  };

  const handleDeleteDownloaded = async (track: DownloadedTrack) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await removeDownload(track.videoId);
  };

  const renderCoverMosaic = (previews: string[] = []) => {
    const validPreviews = (Array.isArray(previews) ? previews : []).filter(
      (url) => typeof url === 'string' && url.trim().length > 0
    );

    if (validPreviews.length === 0) {
      return (
        <View style={styles.mosaicPlaceholder}>
          <ListMusic size={32} color={Colors.textMuted} />
        </View>
      );
    }

    if (validPreviews.length < 4) {
      return (
        <Image source={{ uri: validPreviews[0] }} style={styles.singleCover} resizeMode="cover" />
      );
    }

    // 2x2 cover mosaic
    return (
      <View style={styles.mosaicGrid}>
        {validPreviews.slice(0, 4).map((url, i) => (
          <Image key={`${i}_${url}`} source={{ uri: url }} style={styles.mosaicQuarter} resizeMode="cover" />
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header with Title and Playlist Actions */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Your Library</Text>
        {activeTab === 'playlists' && (
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TouchableOpacity
              onPress={handleImportVibeToLibrary}
              style={styles.newPlaylistPill}
              activeOpacity={0.8}
              accessibilityLabel="Import .vibe playlist"
            >
              <FileDown size={15} color={Colors.mauve} />
              <Text style={styles.newPlaylistText}>Import .vibe</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setIsCreateModalOpen(true);
              }}
              style={styles.newPlaylistPill}
              activeOpacity={0.8}
              accessibilityLabel="Create new playlist"
            >
              <Plus size={16} color={Colors.mauve} />
              <Text style={styles.newPlaylistText}>New</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Tabs: Playlists | Downloaded */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setActiveTab('playlists');
          }}
          style={[styles.tabButton, activeTab === 'playlists' && styles.tabButtonActive]}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabButtonText, activeTab === 'playlists' && styles.tabButtonTextActive]}
          >
            Playlists ({playlists.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setActiveTab('downloaded');
          }}
          style={[styles.tabButton, activeTab === 'downloaded' && styles.tabButtonActive]}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabButtonText, activeTab === 'downloaded' && styles.tabButtonTextActive]}
          >
            Downloaded ({downloadedTracks.length})
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'playlists' ? (
        /* Playlists Grid */
        <FlatList
          data={playlists}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onOpenPlaylist(item);
              }}
              style={styles.card}
              activeOpacity={0.8}
            >
              <View style={styles.coverWrapper}>{renderCoverMosaic(item.artworkPreviews)}</View>
              <Text style={styles.playlistName} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.playlistMeta}>
                {item.trackCount || 0} tracks • {formatTotalDuration(item.totalDurationSec || 0)}
              </Text>
            </TouchableOpacity>
          )}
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
      ) : (
        /* Downloaded Tracks List (Internal Offline Storage) */
        <FlatList
          data={downloadedTracks || []}
          keyExtractor={(item, index) => item?.videoId || `dl_${index}`}
          contentContainerStyle={styles.listContent}
          renderItem={({ item, index }) => {
            if (!item) return null;
            const title = item.title ?? 'Unknown Track';
            const artist = item.artist ?? 'Unknown Artist';
            const durationSec = item.durationSec ?? 0;
            const artworkUri = item.localArtworkUri || item.artworkUrl || '';

            return (
              <View style={styles.downloadRow}>
                <TouchableOpacity
                  style={styles.downloadRowMain}
                  onPress={() => handlePlayDownloaded(item, index)}
                  activeOpacity={0.7}
                >
                  <SongArtwork
                    uri={artworkUri}
                    size={48}
                    borderRadius={8}
                  />
                  <View style={styles.downloadRowMeta}>
                    <Text style={styles.downloadRowTitle} numberOfLines={1}>
                      {title}
                    </Text>
                    <View style={styles.downloadRowSub}>
                      <View style={styles.offlineBadge}>
                        <Check size={11} color={Colors.mauve} />
                        <Text style={styles.offlineBadgeText}>Offline</Text>
                      </View>
                      <Text style={styles.downloadRowArtist} numberOfLines={1}>
                        {artist}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                <View style={styles.downloadRowRight}>
                  <Text style={styles.durationText}>
                    {formatTrackDuration(durationSec)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleDeleteDownloaded(item)}
                    style={styles.deleteDownloadBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Remove offline download"
                  >
                    <Trash2 size={18} color={Colors.textMuted} />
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
                Tap the download button on any song in Now Playing to listen internally without internet (Spotify-style).
              </Text>
            </View>
          }
        />
      )}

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
                    style={[
                      styles.confirmBtn,
                      !newPlaylistName.trim() && styles.buttonDisabled,
                    ]}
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerTitle: {
    ...Typography.titleLarge,
  },
  newPlaylistPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  newPlaylistText: {
    color: Colors.mauve,
    fontSize: 13,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 10,
  },
  tabButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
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
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 160,
    paddingTop: 6,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  card: {
    width: '48%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  coverWrapper: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: Colors.surfacePill,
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
    fontSize: 15,
  },
  playlistMeta: {
    ...Typography.caption,
    marginTop: 4,
  },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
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
    marginTop: 2,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
    paddingVertical: 1,
    paddingHorizontal: 5,
    borderRadius: 6,
  },
  offlineBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.mauve,
  },
  downloadRowArtist: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textSecondary,
    flex: 1,
  },
  downloadRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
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
    paddingTop: 60,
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
    paddingVertical: 10,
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
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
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
    backgroundColor: Colors.surfacePill,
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
});
