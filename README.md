# vibe

A pure, offline-first Android music player built with **Expo (React Native + TypeScript)** and a custom local **Kotlin Native Module**, licensed under **GPL-3.0-or-later**.

---

## 📥 Installation

Grab the latest APK from [My Website](https://try-vibe.pages.dev/), F-Droid, or **GitHub Releases**, or track seamless updates via **Obtainium**. F-Droid Fastlane metadata is included in [`fastlane/metadata/android/en-US/`](fastlane/metadata/android/en-US/). Vibe also notifies you cleanly in-app when a newer APK release is available on GitHub (with in-app download & install on supported builds).

> **Samsung Galaxy Users:** One UI enables **Auto Blocker** by default, which blocks APK installs and updates outside the Play Store and Galaxy Store. Before installing **vibe**, open **Settings > Security and privacy > Auto Blocker** and toggle it **Off**.

---

## ✨ Core Philosophy & Features

- **Zero Bloat:** No ads, no mandatory accounts, no telemetry, and zero monetization.
- **Catppuccin Mocha & Seasonal Christmas Theme:** Rich `#11111B` / `#1E1E2E` Catppuccin Mocha palette with `#CBA6F7` mauve accents—plus an optional animated winter-night **Christmas Theme** (toggable in Settings) with pine/cranberry/gold accents, header snowfall, and Santa hat logo.
- **100% Offline Library & Playlist Downloads:** Download individual tracks or entire playlists (with Pause, Cancel, and Retry Failed) using a background Android `dataSync` foreground service—bundling verified `.m4a` audio, cover art, and synced/plain `.json` lyrics locally for zero-network playback.
- **`.vibe` Playlist Sharing & Public Import:** Export playlists as `.vibe` files, open `.vibe` files directly from WhatsApp or Files, or import playlists from public links.
- **Synced Lyrics & Sleep Timer:** Live timestamped LRC lyrics (with offline cache support and smooth edge fades) plus countdown and end-of-track sleep timers.
- **Crate Digging Discovery & Optional Cloud Save:** Swipe-based discovery powered by a local SQLite taste profile, plus optional Google Cloud Save with automatic 48-hour background sync.

---

## ⚡ Native Audio Engine (`modules/vibe-audio`)

- **Instant Stream Resolution & 4h Cache:** Resolves high-bitrate audio-only streams and caches stream URLs in memory + SQLite (4-hour TTL) for fast playback starts.
- **Lookahead Pre-Fetching & Seek Stability:** While Track `N` plays, Track `N + 1` is preloaded in ExoPlayer (`DefaultLoadControl` tuned for fast start, `PARTIAL_WAKE_LOCK`, and software audio path for stutter-free screen-off playback), paired with JS seek-rewind protection.
- **Native Lock-Screen & Background Controls:** Full `MediaSession` integration for lock-screen artwork, system media controls, Bluetooth headsets, and persistent playback.
- **Foreground Download Service (`VibeDownloadService`):** Concurrent background downloads with progress notifications, 3x retry backoff, `Content-Length` verification, and partial file cleanup.

---

## 🗂️ Project Structure

```text
vibe/
├── app.config.ts                    # Expo config & OTA updates
├── App.tsx                          # Root layout, auto cloud sync & APK update check
├── plugins/
│   ├── withVibeAudio.js             # Permissions, MediaSessionService & DownloadService plugin
│   └── withVibeFileHandler.js       # Android .vibe file VIEW & SEND intent filters
├── modules/vibe-audio/              # Local Kotlin Native Module (Media3 + NewPipeExtractor)
│   └── android/src/main/java/app/vibe/audio/
│       ├── NewPipeService.kt        # Music search, stream resolution & verified downloads
│       ├── VibePlaybackService.kt   # ExoPlayer foreground service & pre-fetching
│       ├── VibeDownloadService.kt   # Background dataSync download service with retries
│       └── VibeAudioModule.kt       # Expo native bridge & intent resolver
└── src/
    ├── theme/catppuccin.ts          # Catppuccin Mocha & Christmas color palettes
    ├── db/database.ts               # expo-sqlite local storage (playlists, downloads, cache)
    ├── services/                    # audioService, lyricsService, cloudSyncService, apkUpdateService, vibePlaylistService
    ├── context/PlayerContext.tsx    # Global player state, queue & offline hydration
    ├── components/                  # NowPlayingSheet, MiniPlayerPill, ApkUpdateModal, ChristmasSnowOverlay, etc.
    └── screens/                     # Home, Search, Library, PlaylistDetail, Settings, Onboarding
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
