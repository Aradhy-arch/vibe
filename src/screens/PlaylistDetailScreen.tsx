import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Edit2,
  ListMusic,
  Play,
  Shuffle,
  Trash2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import {
  getTracksForPlaylist,
  reorderPlaylistTracks,
} from '../db/database';
import { Colors, Typography } from '../theme/catppuccin';
import { Playlist, PlaylistTrack, Track } from '../types';

interface PlaylistDetailScreenProps {
  playlist: Playlist;
  onBack: () => void;
}

export const PlaylistDetailScreen: React.FC<PlaylistDetailScreenProps> = ({
  playlist,
  onBack,
}) => {
  const {
    playTrack,
    removeTrackFromPlaylist,
    deletePlaylist,
    renamePlaylist,
    showToast,
  } = usePlayer();

  const [tracks, setTracks] = useState<PlaylistTrack[]>([]);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState(playlist.name);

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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const mapped = mapToTrackList(tracks);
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
    if (!editedTitle.trim()) return;
    await renamePlaylist(playlist.id, editedTitle.trim());
    setIsEditingTitle(false);
  };

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={onBack}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <ArrowLeft size={22} color={Colors.textPrimary} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleDeletePlaylist}
          style={styles.deleteBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Trash2 size={20} color={Colors.red} />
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
        contentContainerStyle={styles.listContent}
        renderItem={({ item, index }) => (
          <View style={styles.trackRow}>
            <TouchableOpacity
              onPress={() => handlePlayFromTrack(index)}
              style={styles.trackMain}
              activeOpacity={0.7}
            >
              <Text style={styles.indexNum}>{index + 1}</Text>
              {item.artworkUrl ? (
                <Image source={{ uri: item.artworkUrl }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, styles.fallbackThumb]}>
                  <ListMusic size={16} color={Colors.textMuted} />
                </View>
              )}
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
            <Text style={styles.emptyText}>This playlist has no songs yet.</Text>
            <Text style={styles.emptySubtext}>
              Search for tracks or swipe right in Crate Digging to add music!
            </Text>
          </View>
        }
      />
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
});
