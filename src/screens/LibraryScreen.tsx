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
import { FolderPlus, ListMusic, Music, Plus } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { usePlayer } from '../context/PlayerContext';
import { Colors, Typography } from '../theme/catppuccin';
import { Playlist } from '../types';

interface LibraryScreenProps {
  onOpenPlaylist: (playlist: Playlist) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({ onOpenPlaylist }) => {
  const { playlists, createPlaylist, showToast } = usePlayer();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const formatTotalDuration = (sec: number) => {
    if (!sec || sec <= 0) return '0 min';
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins} min`;
  };

  const handleCreate = async () => {
    if (!newPlaylistName.trim()) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const pl = await createPlaylist(newPlaylistName.trim());
    setNewPlaylistName('');
    setIsCreateModalOpen(false);
    showToast(`Created playlist "${pl.name}"`);
  };

  const renderCoverMosaic = (previews: string[] = []) => {
    if (previews.length === 0) {
      return (
        <View style={styles.mosaicPlaceholder}>
          <ListMusic size={32} color={Colors.textMuted} />
        </View>
      );
    }

    if (previews.length < 4) {
      return (
        <Image source={{ uri: previews[0] }} style={styles.singleCover} resizeMode="cover" />
      );
    }

    // 2x2 cover mosaic
    return (
      <View style={styles.mosaicGrid}>
        {previews.slice(0, 4).map((url, i) => (
          <Image key={i} source={{ uri: url }} style={styles.mosaicQuarter} resizeMode="cover" />
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header with "+ New Playlist" action button */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Your Library</Text>
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setIsCreateModalOpen(true);
          }}
          style={styles.newPlaylistPill}
          activeOpacity={0.8}
        >
          <Plus size={16} color={Colors.mauve} />
          <Text style={styles.newPlaylistText}>New Playlist</Text>
        </TouchableOpacity>
      </View>

      {/* Playlists Grid */}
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
    paddingBottom: 12,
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
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 160,
    paddingTop: 8,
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
