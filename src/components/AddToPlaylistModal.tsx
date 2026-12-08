import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Check, Plus, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { getPlaylistsContainingTrack } from '../db/database';
import { Colors, Typography } from '../theme/catppuccin';
import { Track } from '../types';

interface AddToPlaylistModalProps {
  visible: boolean;
  onClose: () => void;
  track: Track | null;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  visible,
  onClose,
  track,
}) => {
  const { playlists, createPlaylist, addTrackToPlaylist, showToast } = usePlayer();
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    if (visible && track?.videoId) {
      getPlaylistsContainingTrack(track.videoId)
        .then((ids) => {
          if (!cancelled) setAddedIds(new Set(ids));
        })
        .catch(() => {});
    } else if (!visible) {
      setAddedIds(new Set());
      setIsCreatingNew(false);
    }
    return () => {
      cancelled = true;
    };
  }, [visible, track?.videoId]);

  if (!track) return null;

  const handleSelectPlaylist = async (playlistId: string, playlistName: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (addedIds.has(playlistId)) {
      showToast(`Already in ${playlistName}`);
      return;
    }
    const inserted = await addTrackToPlaylist(playlistId, track);
    setAddedIds((prev) => new Set(prev).add(playlistId));
    if (!inserted) {
      showToast(`Already in ${playlistName}`);
      return;
    }
    showToast(`Added to "${playlistName}"`);
    setTimeout(() => {
      onClose();
    }, 400);
  };

  const handleCreateAndAdd = async () => {
    if (!newPlaylistName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const newPl = await createPlaylist(newPlaylistName.trim());
    await addTrackToPlaylist(newPl.id, track);
    setNewPlaylistName('');
    setIsCreatingNew(false);
    showToast(`Created & added to "${newPl.name}"`);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop}>
          <TouchableWithoutFeedback>
            <View style={styles.modalContent}>
              <View style={styles.header}>
                <Text style={styles.headerTitle}>Add to Playlist</Text>
                <TouchableOpacity
                  onPress={onClose}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <X size={20} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.trackInfo} numberOfLines={1}>
                {track.title} • {track.artist}
              </Text>

              {isCreatingNew ? (
                <View style={styles.createBox}>
                  <TextInput
                    style={styles.newPlaylistInput}
                    placeholder="Playlist name..."
                    placeholderTextColor={Colors.textMuted}
                    value={newPlaylistName}
                    onChangeText={setNewPlaylistName}
                    autoFocus
                  />
                  <View style={styles.createActions}>
                    <TouchableOpacity
                      onPress={() => setIsCreatingNew(false)}
                      style={styles.cancelButton}
                    >
                      <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleCreateAndAdd}
                      style={[
                        styles.createButton,
                        !newPlaylistName.trim() && styles.buttonDisabled,
                      ]}
                      disabled={!newPlaylistName.trim()}
                    >
                      <Text style={styles.createText}>Create & Add</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => setIsCreatingNew(true)}
                  style={styles.newPlaylistRow}
                  activeOpacity={0.7}
                >
                  <View style={styles.newIconBox}>
                    <Plus size={18} color={Colors.mauve} />
                  </View>
                  <Text style={styles.newPlaylistLabel}>New Playlist</Text>
                </TouchableOpacity>
              )}

              <FlatList
                data={playlists}
                keyExtractor={(item) => item.id}
                style={styles.list}
                contentContainerStyle={{ paddingVertical: 8 }}
                renderItem={({ item }) => {
                  const isAdded = addedIds.has(item.id);
                  return (
                    <TouchableOpacity
                      onPress={() => handleSelectPlaylist(item.id, item.name)}
                      style={styles.playlistRow}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.playlistName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.playlistMeta}>
                          {item.trackCount || 0} tracks
                        </Text>
                      </View>
                      {isAdded && (
                        <View style={styles.checkBadge}>
                          <Check size={16} color={Colors.mauve} />
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                }}
                ListEmptyComponent={
                  !isCreatingNew ? (
                    <Text style={styles.emptyText}>No playlists yet. Create one!</Text>
                  ) : undefined
                }
              />
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    maxHeight: '75%',
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    ...Typography.titleMedium,
  },
  trackInfo: {
    color: Colors.mauve,
    fontSize: 13,
    fontWeight: '500',
    marginTop: 4,
    marginBottom: 16,
  },
  list: {
    maxHeight: 260,
  },
  newPlaylistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    gap: 12,
  },
  newIconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(203, 166, 247, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  newPlaylistLabel: {
    color: Colors.mauve,
    fontSize: 15,
    fontWeight: '600',
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderSubtle,
  },
  playlistName: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  playlistMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  createBox: {
    marginBottom: 12,
    padding: 12,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 12,
  },
  newPlaylistInput: {
    color: Colors.textPrimary,
    fontSize: 15,
    paddingVertical: 8,
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
  },
  createActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 10,
  },
  cancelButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  cancelText: {
    color: Colors.textMuted,
    fontSize: 13,
  },
  createButton: {
    backgroundColor: Colors.mauve,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  createText: {
    color: Colors.canvas,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyText: {
    color: Colors.textMuted,
    textAlign: 'center',
    paddingVertical: 20,
    fontSize: 13,
  },
  checkBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(203, 166, 247, 0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
