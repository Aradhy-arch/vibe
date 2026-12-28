# Vibe Web (`web-vibe.pages.dev`)

Standalone web player matching the **Vibe** Android app (`Catppuccin Mocha Mauve` + `Christmas` themes, Supabase Cloud Save, `.vibe` import/export, Spotify playlist import, Crate Digging swipe deck, LRCLIB synced lyrics, and iOS Safari PWA install prompt).

## Development & Build

```bash
npm install
npm run dev     # runs Vite + local /api/search and /api/stream middleware
npm run build   # outputs static Cloudflare Pages bundle to dist/
```

## Built-in Audio Backend (`functions/api/`)

Vibe Web includes Cloudflare Pages Functions out of the box (default `STREAM_API_URL = /api`):

- `GET /api/search?q=<query>` — queries multiple Piped & Invidious instances with automatic fallback.
- `GET /api/stream?id=<videoId>&q=<artist - title>` — resolves best `m4a`/`opus` audio stream (`{ url, mimeType, duration, videoId }`) with CORS headers and `Cache-Control`.
- `GET /api/stream?id=<videoId>&proxy=1` — proxies upstream audio bytes with `Range` header forwarding (`206 Partial Content`) so browser seeking works reliably even on CORS/IP-locked streams.

Optional: override `VITE_STREAM_API_URL` in `.env` or **Settings** to point to a custom Worker or Piped instance.

## Supabase Sync

Uses the shared Vibe Supabase project (`user_backups` table) with Google OAuth (`redirectTo: window.location.origin`).
