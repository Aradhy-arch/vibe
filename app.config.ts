import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'vibe',
  slug: 'vibe',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  splash: {
    backgroundColor: '#1E1E2E',
    resizeMode: 'contain',
  },
  backgroundColor: '#1E1E2E',
  androidStatusBar: {
    backgroundColor: '#1E1E2E',
    barStyle: 'light-content',
    translucent: true,
  },
  androidNavigationBar: {
    backgroundColor: '#1E1E2E',
    barStyle: 'light-content',
  },
  android: {
    package: 'app.vibe.player',
    adaptiveIcon: {
      backgroundColor: '#1E1E2E',
    },
    permissions: [
      'android.permission.INTERNET',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.WAKE_LOCK',
    ],
  },
  plugins: [
    'expo-sqlite',
    'expo-updates',
    './plugins/withVibeAudio.js',
  ],
  updates: {
    url: 'https://u.expo.dev/00000000-0000-0000-0000-000000000000',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
});
