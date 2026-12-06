# vibe

A pure, native Android music player built with **Expo (React Native + TypeScript)** and a custom local **Kotlin Native Module (`modules/vibe-audio`)** powered by **Media3 ExoPlayer** and **NewPipeExtractor**.

---

## 📥 Installation

Grab the latest APK from **F-Droid** or **GitHub Releases**, or track seamless updates via **Obtainium**.

> **Samsung Galaxy Users:** One UI enables **Auto Blocker** by default, which blocks APK installs and updates outside the Play Store and Galaxy Store. Before installing **vibe**, open **Settings > Security and privacy > Auto Blocker** and toggle it **Off**.

---

## ✨ Core Philosophy

- **Zero Bloat:** No ads, no accounts, no sign-in, no telemetry, and zero monetization.
- **Anti-Spotify Design:** Styled in **Catppuccin Mocha Mauve** (`#1E1E2E` canvas, `#CBA6F7` mauve accents)—no `#121212` pitch-black, no neon green, no podcast clutter, and no promotional carousels.
- **Zero Source Attribution:** Clean, distraction-free UI with zero third-party streaming brand clutter in search bars, toasts, or notifications.
- **Tactile & Fluid:** Spring physics (`react-native-reanimated`), swipe-based Crate Digging gestures, edge-to-edge system bars, and crisp haptic feedback.

---

## ⚡ Native Audio Engine (`modules/vibe-audio`)

- **High-Bitrate Audio Extraction:** Resolves the highest-bitrate M4A/WebM audio-only streams silently under the hood and automatically cleans up artist/track metadata (stripping `" - Topic"`, `"VEVO"`, etc.).
- **Zero-Gap Lookahead Pre-Fetching:** While Track `N` plays, Track `N + 1` is resolved asynchronously in a background coroutine and queued in ExoPlayer for instant transitions.
- **Native Lock-Screen & Background Controls:** Full `MediaSession` integration for lock-screen artwork, system media controls, Bluetooth headsets, and persistent playback even when swiped away from Recent Apps.
- **Offline Caching & `.vibe` Playlists:** Local SQLite persistence for playlists, history, dismissed recommendations, and stream caching.

---

## 🗂️ Project Structure

```text
vibe/
├── app.config.ts                # Expo config & OTA updates
├── App.tsx                      # Root layout & gesture handler
├── plugins/withVibeAudio.js     # Android permissions & MediaSessionService plugin
├── modules/vibe-audio/          # Local Kotlin Native Module (Media3 + NewPipeExtractor)
│   └── android/src/main/java/app/vibe/audio/
│       ├── NewPipeService.kt        # Music search & stream resolution
│       ├── VibePlaybackService.kt   # ExoPlayer foreground service & pre-fetching
│       └── VibeAudioModule.kt       # Expo native bridge
└── src/
    ├── theme/catppuccin.ts      # Catppuccin Mocha color tokens
    ├── db/database.ts           # expo-sqlite local storage
    ├── services/audioService.ts # Stream caching & recommendation engine
    ├── context/PlayerContext.tsx# Global player state & queue
    ├── components/              # TopSearchBar, SwipeableRecommendCard, MiniPlayerPill, NowPlayingSheet
    └── screens/                 # Home, Library, PlaylistDetail, Settings
```

---

## 🛠️ Build & Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Compile native Kotlin module & run on Android
npx expo run:android

# 3. Start Expo dev server
npx expo start
```
