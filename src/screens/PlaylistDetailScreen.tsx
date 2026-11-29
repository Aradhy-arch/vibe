import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  FileDown,
  FileUp,
  ListMusic,
  MoreVertical,
  Play,
  Share2,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../context/PlayerContext';
import {
  getTracksForPlaylist,
  reorderPlaylistTracks,
} from '../db/database';
import { Colors, Typography } from '../theme/catppuccin';
import { Playlist, PlaylistTrack, Track } from '../types';
import { SongArtwork } from '../components/SongArtwork';
import {
  exportPlaylistAsVibe,
  pickAndParseVibePlaylist,
} from '../services/vibePlaylistService';

interface PlaylistDetailScreenProps {
  playlist: Playlist;
  onBack: () => void;
}

export const PlaylistDetailScreen: React.FC<PlaylistDetailScreenProps> = ({
  playlist,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const {
    playTrack,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deletePlaylist,
    renamePlaylist,
    showToast,
  } = usePlayer();

  const [tracks, setTracks] = useState<PlaylistTrack[]>([]);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState(playlist.name);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const loadTracks = useCallback(async () => {
    try {
      const items = await getTracksForPlaylist(playlist.id);
      setTracks(items);
    } catch (e) {
      console.warn('Error loading playlist tracks', e);
    }
  }, [playlist.id]);

  useEffect(() => {
    loadTracks();
  }, [loadTracks]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const mapToTrackList = (playlistTracks: PlaylistTrack[]): Track[] => {
    return playlistTracks.map((pt) => ({
      videoId: pt.videoId,
      title: pt.title,
      artist: pt.artist,
      artworkUrl: pt.artworkUrl,
      durationSec: pt.durationSec,
    }));
  };

  const handlePlayFromTrack = (index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const mapped = mapToTrackList(tracks);
    if (!mapped[index]) return;
    playTrack(mapped[index], mapped, index);
  };

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const mapped = mapToTrackList(tracks);
    playTrack(mapped[0], mapped, 0);
  };

  const handleShufflePlay = () => {
    if (tracks.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const mapped = mapToTrackList(tracks).sort(() => 0.5 - Math.random());
    playTrack(mapped[0], mapped, 0);
  };

  const handleMoveUp = async (index: number) => {
    if (index <= 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const newTracks = [...tracks];
    const temp = newTracks[index - 1];
    newTracks[index - 1] = newTracks[index];
    newTracks[index] = temp;
    setTracks(newTracks);
    await reorderPlaylistTracks(playlist.id, newTracks.map((t) => t.id));
  };

  const handleMoveDown = async (index: number) => {
    if (index >= tracks.length - 1) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const newTracks = [...tracks];
    const temp = newTracks[index + 1];
    newTracks[index + 1] = newTracks[index];
    newTracks[index] = temp;
    setTracks(newTracks);
    await reorderPlaylistTracks(playlist.id, newTracks.map((t) => t.id));
  };

  const handleRemoveTrack = async (trackId: string, trackTitle: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await removeTrackFromPlaylist(trackId);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    showToast(`Removed "${trackTitle}"`);
  };

  const handleDeletePlaylist = () => {
    Alert.alert(
      'Delete Playlist',
      `Are you sure you want to delete "${playlist.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            await deletePlaylist(playlist.id);
            showToast(`Deleted "${playlist.name}"`);
            onBack();
          },
        },
      ]
    );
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await exportPlaylistAsVibe(editedTitle, tracks);
      showToast(`Exported "${editedTitle}.vibe"`);
    } catch (e: any) {
      console.warn('Failed to export .vibe playlist', e);
      showToast(`Export failed: ${e.message || 'Unknown error'}`);
    }
  };

  const handleImportVibe = async () => {
    setIsMenuOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const parsed = await pickAndParseVibePlaylist();
      if (!parsed || parsed.tracks.length === 0) {
        showToast('No tracks found in .vibe file');
        return;
      }

      for (const track of parsed.tracks) {
        await addTrackToPlaylist(playlist.id, track);
      }

      await loadTracks();
      showToast(`Imported ${parsed.tracks.length} tracks into "${editedTitle}"`);
    } catch (e: any) {
      console.warn('Failed to import .vibe playlist', e);
      showToast(e.message || 'Import canceled');
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Bar with Dynamic Safe-Area Inset */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Back"
        >
          <ArrowLeft size={22} color={Colors.textPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setIsMenuOpen(true);
          }}
          style={styles.menuBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Playlist menu"
        >
          <MoreVertical size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Playlist Header */}
      <View style={styles.header}>
        {isEditingTitle ? (
          <View style={styles.editTitleRow}>
            <TextInput
              style={styles.editTitleInput}
              value={editedTitle}
              onChangeText={setEditedTitle}
              autoFocus
              onBlur={handleSaveTitle}
              onSubmitEditing={handleSaveTitle}
            />
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => setIsEditingTitle(true)}
            style={styles.titleRow}
            activeOpacity={0.7}
          >
            <Text style={styles.playlistTitle}>{editedTitle}</Text>
            <Edit2 size={16} color={Colors.textSecondary} style={{ marginLeft: 8 }} />
          </TouchableOpacity>
        )}

        <Text style={styles.playlistSubtitle}>
          {tracks.length} tracks • Custom playlist
        </Text>

        {/* Action Controls */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            onPress={handlePlayAll}
            style={[styles.primaryActionBtn, tracks.length === 0 && styles.btnDisabled]}
            disabled={tracks.length === 0}
            activeOpacity={0.8}
          >
            <Play size={18} color={Colors.canvas} />
            <Text style={styles.primaryActionText}>Play All</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleShufflePlay}
            style={[styles.secondaryActionBtn, tracks.length === 0 && styles.btnDisabled]}
            disabled={tracks.length === 0}
            activeOpacity={0.8}
          >
            <Shuffle size={18} color={Colors.mauve} />
            <Text style={styles.secondaryActionText}>Shuffle</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Tracks List */}
      <FlatList
        data={tracks}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: (insets.bottom > 0 ? insets.bottom : 8) + 40 },
        ]}
        renderItem={({ item, index }) => (
          <View style={styles.trackRow}>
            <TouchableOpacity
              onPress={() => handlePlayFromTrack(index)}
              style={styles.trackMain}
              activeOpacity={0.7}
            >
              <Text style={styles.indexNum}>{index + 1}</Text>
              <SongArtwork uri={item.artworkUrl} size={42} borderRadius={6} />
              <View style={styles.meta}>
                <Text style={styles.trackTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.trackArtist} numberOfLines={1}>
                  {item.artist}
                </Text>
              </View>
              <Text style={styles.durationText}>{formatDuration(item.durationSec)}</Text>
            </TouchableOpacity>

            {/* Reorder Buttons & Remove */}
            <View style={styles.trackActions}>
              <TouchableOpacity
                onPress={() => handleMoveUp(index)}
                disabled={index === 0}
                style={[styles.orderBtn, index === 0 && styles.orderBtnDisabled]}
              >
                <ChevronUp size={16} color={index === 0 ? Colors.borderSubtle : Colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleMoveDown(index)}
                disabled={index === tracks.length - 1}
                style={[styles.orderBtn, index === tracks.length - 1 && styles.orderBtnDisabled]}
              >
                <ChevronDown size={16} color={index === tracks.length - 1 ? Colors.borderSubtle : Colors.textSecondary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleRemoveTrack(item.id, item.title)}
                style={styles.removeTrackBtn}
              >
                <Trash2 size={16} color={Colors.red} />
              </TouchableOpacity>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <ListMusic size={48} color={Colors.textMuted} />
            <Text style={styles.emptyText}>This playlist has no songs yet.</Text>
            <Text style={styles.emptySubtext}>
              Search for tracks or tap ... to load tracks from a .vibe file.
            </Text>
          </View>
        }
      />

      {/* 3-Dots Playlist Options Modal (Load -> Import / Export as .vibe) */}
      <Modal
        visible={isMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsMenuOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setIsMenuOpen(false)}>
          <View style={styles.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.menuCard}>
                <View style={styles.menuHeader}>
                  <Text style={styles.menuTitle}>Playlist Options</Text>
                  <TouchableOpacity
                    onPress={() => setIsMenuOpen(false)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <X size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>

                {/* LOAD & SHARE SECTION */}
                <Text style={styles.menuSectionLabel}>LOAD & SHARE</Text>

                <TouchableOpacity
                  onPress={handleExportVibe}
                  style={styles.menuItem}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: 'rgba(203, 166, 247, 0.15)' }]}>
                    <Share2 size={18} color={Colors.mauve} />
                  </View>
                  <View style={styles.menuItemTextGroup}>
                    <Text style={styles.menuItemTitle}>Export as .vibe</Text>
                    <Text style={styles.menuItemSubtitle}>Share playlist as cross-platform .vibe text format</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleImportVibe}
                  style={styles.menuItem}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: 'rgba(166, 227, 161, 0.15)' }]}>
                    <FileDown size={18} color={Colors.green} />
                  </View>
                  <View style={styles.menuItemTextGroup}>
                    <Text style={styles.menuItemTitle}>Import .vibe</Text>
                    <Text style={styles.menuItemSubtitle}>Append tracks from a local .vibe file into this playlist</Text>
                  </View>
                </TouchableOpacity>

                {/* DANGER SECTION */}
                <Text style={[styles.menuSectionLabel, { marginTop: 14 }]}>DANGER ZONE</Text>

                <TouchableOpacity
                  onPress={() => {
                    setIsMenuOpen(false);
                    handleDeletePlaylist();
                  }}
                  style={styles.menuItem}
                  activeOpacity={0.7}
                >
                  <View style={[styles.menuIconWrap, { backgroundColor: 'rgba(243, 139, 168, 0.15)' }]}>
                    <Trash2 size={18} color={Colors.red} />
                  </View>
                  <View style={styles.menuItemTextGroup}>
                    <Text style={[styles.menuItemTitle, { color: Colors.red }]}>Delete Playlist</Text>
                    <Text style={styles.menuItemSubtitle}>Permanently remove this playlist</Text>
                  </View>
                </TouchableOpacity>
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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    padding: 6,
  },
  deleteBtn: {
    padding: 6,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  playlistTitle: {
    ...Typography.titleLarge,
    fontSize: 24,
  },
  editTitleRow: {
    marginBottom: 4,
  },
  editTitleInput: {
    ...Typography.titleLarge,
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
  actionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.mauve,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
  },
  primaryActionText: {
    color: Colors.canvas,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  secondaryActionText: {
    color: Colors.textPrimary,
    fontWeight: '600',
    fontSize: 14,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 160,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderColor: Colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    padding: 8,
    marginBottom: 8,
  },
  trackMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  indexNum: {
    ...Typography.timestamp,
    width: 24,
    textAlign: 'center',
    color: Colors.textMuted,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: Colors.surfacePill,
    marginRight: 10,
  },
  fallbackThumb: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  meta: {
    flex: 1,
    marginRight: 8,
  },
  trackTitle: {
    ...Typography.titleMedium,
    fontSize: 14,
  },
  trackArtist: {
    ...Typography.caption,
    marginTop: 2,
  },
  durationText: {
    ...Typography.timestamp,
    marginRight: 8,
  },
  trackActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  orderBtn: {
    padding: 4,
  },
  orderBtnDisabled: {
    opacity: 0.3,
  },
  removeTrackBtn: {
    padding: 6,
    marginLeft: 4,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyText: {
    ...Typography.titleMedium,
    fontSize: 16,
  },
  emptySubtext: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  menuBtn: {
    padding: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
    padding: 16,
  },
  menuCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 10,
    marginBottom: 16,
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  menuTitle: {
    ...Typography.titleMedium,
    fontSize: 18,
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
    paddingVertical: 10,
    gap: 14,
  },
  menuIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuItemTextGroup: {
    flex: 1,
  },
  menuItemTitle: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '600',
  },
  menuItemSubtitle: {
    ...Typography.caption,
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
