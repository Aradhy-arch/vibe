import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'vibe',
  slug: 'vibe',
  scheme: 'vibe',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#1E1E2E',
  androidStatusBar: {
    backgroundColor: '#1E1E2E',
    barStyle: 'light-content',
    translucent: true,
  },
  android: {
    package: 'app.vibe.player',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#333743',
    },
    permissions: [
      'android.permission.INTERNET',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.REQUEST_INSTALL_PACKAGES',
    ],
  },
  plugins: [
    'expo-asset',
    'expo-sqlite',
    'expo-updates',
    'expo-sharing',
    'expo-web-browser',
    [
      'expo-splash-screen',
      {
        image: './assets/splash.png',
        imageWidth: 220,
        resizeMode: 'contain',
        backgroundColor: '#1E1E2E',
      },
    ],
    './plugins/withVibeAudio.js',
    './plugins/withVibeFileHandler.js',
  ],
  updates: {
    url: 'https://u.expo.dev/4c079f9a-d7f4-43cc-9117-44c64f16f454',
    fallbackToCacheTimeout: 5000,
  },
  extra: {
    eas: {
      projectId: '4c079f9a-d7f4-43cc-9117-44c64f16f454',
    },
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL || '',
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '',
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
});
