# vibe

A pure, production-ready native Android music player built with **Expo (React Native + TypeScript)**, a custom local **Expo Native Module (`modules/vibe-audio`) in Kotlin**, and **EAS Update (`expo-updates`)** for over-the-air updates.

---

## 1. Core Philosophy & Brand Identity

- **Independent & Pure:** Built "by the people, for the people"—zero ads, zero accounts or sign-in, zero telemetry or tracking, and zero monetization.
- **Anti-Spotify Design:** No pitch-black `#121212`, no neon green accents, no bottom multi-tab clutter, no podcasts, and no promotional carousels.
- **Zero Source Attribution in UI:** Never mentions any third-party streaming brand anywhere in the UI, placeholders, search inputs, toasts, notifications, or settings. Audio streams and song metadata are extracted silently via NewPipeExtractor under the hood.
- **Tactile Modern Mobile Experience:** Spring animations (`react-native-reanimated`), gesture handling (`react-native-gesture-handler`), edge-to-edge system bars, and haptic feedback (`expo-haptics`).

---

## 2. Visual System & Color Palette (Catppuccin Mocha Evolved)

| Token | Hex | Role |
| :--- | :--- | :--- |
| **Canvas Background** | `#1E1E2E` | Deep Velvet Slate base surface |
| **Card Surface** | `#2A2B3C` | Elevated card surfaces |
| **Pill Surface** | `#313244` | Floating pill elements & inputs |
| **Hairline Border** | `#45475A` | Crisp 1px borders instead of drop shadows |
| **Primary Accent** | `#CBA6F7` | Mauve: active playback, scrubbers, toggles |
| **Warm Accent** | `#FAB387` | Peach: highlights & undo toasts |
| **Metadata Accent** | `#89B4FA` | Sapphire: badges & tags |
| **Success / Active** | `#A6E3A1` | Green: confirmations & active checks |
| **Destructive** | `#F38BA8` | Red: dismiss & delete actions |
| **Primary Text** | `#CDD6F4` | High-contrast geometric headings & body |
| **Secondary Text** | `#A6ADC8` | Subtitles, artist names |
| **Muted Text** | `#6C7086` | Placeholders, hairline dividers |

> **Typography Note:** All timestamps and duration counters enforce `fontVariant: ['tabular-nums']` (`01:10 / 02:44`) to eliminate digit jitter during playback.

---

## 3. Architecture & Project Layout

```
vibe/
├── app.config.ts                  # Expo dynamic configuration & OTA updates
├── eas.json                       # EAS Build profiles (development, preview, production)
├── tsconfig.json                  # TypeScript path aliases & strict checks
├── package.json                   # Dependencies & build scripts
├── index.js                       # Native entry point
├── App.tsx                        # Root layout, gesture root & primary view switcher
├── plugins/
│   └── withVibeAudio.js           # Expo config plugin (Permissions & MediaSessionService)
├── modules/
│   └── vibe-audio/                # Local Native Android Kotlin Module
│       ├── expo-module.config.json
│       ├── build.gradle           # Media3 & NewPipeExtractor via JitPack
│       ├── index.ts               # TypeScript bridge & event listeners
│       └── android/src/main/
│           ├── AndroidManifest.xml
│           └── java/app/vibe/audio/
│               ├── OkHttpDownloader.kt      # Browser User-Agent HTTP Downloader
│               ├── NewPipeService.kt        # Music extraction & stream resolution
│               ├── VibePlaybackService.kt   # Media3 ExoPlayer Foreground Service
│               ├── VibeAudioModule.kt       # Expo Module bridge & event emitter
│               └── VibeAudioData.kt         # Data models & map serializers
├── src/
│   ├── theme/
│   │   └── catppuccin.ts          # Color tokens, typography, and card styles
│   ├── types/
│   │   └── index.ts               # TypeScript interfaces
│   ├── db/
│   │   └── database.ts            # expo-sqlite schemas, migrations & CRUD
│   ├── services/
│   │   └── audioService.ts        # Stream caching & recommendation engine
│   ├── context/
│   │   └── PlayerContext.tsx      # Global audio state, queue, & settings provider
│   ├── components/
│   │   ├── TopSearchBar.tsx       # Pill search ("Search...") & Settings button
│   │   ├── SwipeableRecommendCard.tsx # Tinder-style Crate Digging cards
│   │   ├── MiniPlayerPill.tsx     # Floating frosted pill with progress line
│   │   ├── NowPlayingSheet.tsx    # Expandable sheet with ambient glow & scrubber
│   │   ├── AddToPlaylistModal.tsx # Native playlist selector & inline creation
│   │   └── Toast.tsx              # Tactile toast with undo action support
│   └── screens/
│       ├── HomeScreen.tsx         # Quick Resume strip & Crate Digging feed
│       ├── LibraryScreen.tsx      # 2x2 cover mosaic grid & "+ New Playlist"
│       ├── PlaylistDetailScreen.tsx # Reordering, track deletion, play from index
│       └── SettingsScreen.tsx     # Keep Playing On Close, Seek Step, Smart Match
└── assets/
    ├── icon.png
    ├── adaptive-icon.png
    └── splash.png
```

---

## 4. Native Android Module Highlights (`modules/vibe-audio`)

1. **NewPipeExtractor Engine (`NewPipeService.kt`):**
   - Injected with `OkHttpDownloader` using a standard modern browser User-Agent.
   - Searches filtered to `music_songs` for pure track results.
   - Automatically sanitizes artist names (stripping `" - Topic"`, `"VEVO"`, etc.) and titles.
   - Resolves highest-bitrate M4A/WebM audio-only streams (`audioStreams.maxByOrNull { it.averageBitrate }`).

2. **Media3 ExoPlayer Foreground Service (`VibePlaybackService.kt`):**
   - Built on `androidx.media3:media3-exoplayer` and `androidx.media3:media3-session`.
   - **Lookahead Pre-Fetching:** While Track `N` is playing, asynchronously resolves Track `N + 1`'s audio URL in a background coroutine and queues it in ExoPlayer for **zero-gap transitions**.
   - **Lock-Screen & Notification System:** Populates `MediaMetadata` (title, artist, artwork URI) so system media controls and Bluetooth headsets control playback natively.
   - **Task Removal Handling:** Overrides `onTaskRemoved()`. When `Keep Playing When Closed` is ON (default), playback continues seamlessly even if the app is swiped away from Android's Recent Apps.

---

## 5. Local Database Schema (`expo-sqlite`)

Automatic table creation and migrations in `src/db/database.ts`:
- `playlists`: `id`, `name`, `created_at`
- `playlist_tracks`: `id`, `playlist_id`, `video_id`, `title`, `artist`, `artwork_url`, `duration_sec`, `position`
- `recent_tracks`: `video_id`, `title`, `artist`, `artwork_url`, `duration_sec`, `played_at` (max 50 tracks)
- `dismissed_tracks`: `video_id`, `dismissed_at` (persists left-swipes from Crate Digging)
- `stream_cache`: `video_id`, `stream_url`, `expires_at` (2-hour TTL cache)
- `settings`: Key-value store (`keep_playing_on_close`, `seek_step`, `smart_audio_match`, `loop_enabled`)

---

## 6. Over-The-Air Updates (EAS Update)

Configured via `app.config.ts` and `eas.json` with `runtimeVersion: { policy: "appVersion" }`:
```bash
# Publish OTA updates to preview channel
eas update --branch preview --message "Refined Now Playing gesture animations"

# Publish OTA updates to production channel
eas update --branch production --message "Production UI update"
```

---

## 7. Development & Running

```bash
# 1. Install dependencies
npm install

# 2. Run on Android device or emulator with native module compiled
npx expo run:android

# 3. Start development server
npx expo start
```
