import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Search as SearchIcon, Settings as SettingsIcon, X as ClearIcon } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useResponsive } from '../hooks/useResponsive';
import { Colors } from '../theme/catppuccin';

interface TopSearchBarProps {
  onSearchChange: (text: string) => void;
  onOpenSettings: () => void;
  isSearching: boolean;
}

export const TopSearchBar: React.FC<TopSearchBarProps> = ({
  onSearchChange,
  onOpenSettings,
  isSearching,
}) => {
  const { s, fs } = useResponsive();
  const [query, setQuery] = useState('');

  // Debounce search query changes by 350ms
  useEffect(() => {
    const timer = setTimeout(() => {
      onSearchChange(query);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, onSearchChange]);

  const handleClear = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setQuery('');
    onSearchChange('');
  };

  const handleSettingsPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onOpenSettings();
  };

  return (
    <View style={[styles.container, { paddingHorizontal: s(16), gap: s(10) }]}>
      <View style={[styles.searchPill, { height: s(42), paddingHorizontal: s(13) }]}>
        <SearchIcon size={s(17)} color={Colors.textSecondary} style={styles.searchIcon} />
        <TextInput
          style={[styles.input, { fontSize: fs(14.5) }]}
          placeholder="Search..."
          placeholderTextColor={Colors.textMuted}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
        {query.length > 0 && (
          <TouchableOpacity
            onPress={handleClear}
            style={styles.clearButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Clear search"
          >
            <ClearIcon size={16} color={Colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity
        onPress={handleSettingsPress}
        style={styles.settingsButton}
        activeOpacity={0.7}
        accessibilityLabel="Settings"
      >
        <SettingsIcon size={20} color={Colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 12,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 24,
    height: 44,
    paddingHorizontal: 14,
  },
  searchIcon: {
    marginRight: 8,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '400',
    paddingVertical: 0,
  },
  clearButton: {
    padding: 4,
    marginLeft: 6,
  },
  settingsButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfacePill,
    borderColor: Colors.border,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
