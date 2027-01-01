import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import { getNativeAppVersion } from '../../modules/vibe-audio';
import { getDatabase } from '../db/database';

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/Aradhy-arch/vibe/releases/latest';
const GITHUB_RELEASES_PAGE_URL =
  'https://github.com/Aradhy-arch/vibe/releases/latest';
const DEFAULT_FALLBACK_APK_URL = 'https://try-vibe.pages.dev';
const DISMISSED_APK_KEY = 'dismissed_apk_update_version';
const APK_CACHE_PREFIX = 'vibe-update';

function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function getInstalledAppVersion(): string {
  const nativeVersion = getNativeAppVersion();
  if (nativeVersion) {
    return normalizeVersion(nativeVersion) || '1.1.1';
  }
  const manifest2Version = (
    Constants as unknown as {
      manifest2?: { extra?: { expoClient?: { version?: string } } };
    }
  ).manifest2?.extra?.expoClient?.version;
  const raw = Constants.expoConfig?.version || manifest2Version || '1.1.1';
  return normalizeVersion(raw) || '1.1.1';
}

export async function cleanupCachedApks(): Promise<void> {
  const dirs = [FileSystem.cacheDirectory, FileSystem.documentDirectory].filter(
    (d): d is string => Boolean(d)
  );
  for (const dir of dirs) {
    try {
      const entries = await FileSystem.readDirectoryAsync(dir);
      for (const entry of entries) {
        if (entry.startsWith(APK_CACHE_PREFIX) && entry.toLowerCase().endsWith('.apk')) {
          await FileSystem.deleteAsync(`${dir}${entry}`, { idempotent: true }).catch(() => {});
        }
      }
    } catch {
      // Ignore directory read errors
    }
  }
}

export interface ApkUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  changelogBullets: string[];
  apkUrl: string;
  releaseUrl: string;
  hasDirectApk: boolean;
  apkSizeBytes?: number;
  forceUpdate: boolean;
}

export interface ApkDownloadProgress {
  writtenBytes: number;
  totalBytes: number;
  progress: number;
}

function parseSemver(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

export function isNewerVersion(remote: string, local: string): boolean {
  const r = parseSemver(remote);
  const l = parseSemver(local);
  const len = Math.max(r.length, l.length, 3);
  for (let i = 0; i < len; i++) {
    const rv = r[i] || 0;
    const lv = l[i] || 0;
    if (rv > lv) return true;
    if (rv < lv) return false;
  }
  return false;
}

function extractBullets(body: string): string[] {
  if (!body) {
    return ['Performance improvements and bug fixes.'];
  }
  const lines = body
    .split('\n')
    .map((l) => l.trim().replace(/^[-*•]\s*/, ''))
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('http'));
  return lines.slice(0, 4).length > 0
    ? lines.slice(0, 4)
    : ['Performance improvements and bug fixes.'];
}

export async function getDismissedApkVersion(): Promise<string | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      [DISMISSED_APK_KEY]
    );
    return row?.value ? normalizeVersion(row.value) : null;
  } catch {
    return null;
  }
}

export async function dismissApkVersion(version: string): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      DISMISSED_APK_KEY,
      normalizeVersion(version),
    ]);
  } catch {}
}

export async function checkForApkUpdate(): Promise<ApkUpdateInfo | null> {
  try {
    const currentVersion = getInstalledAppVersion();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch(`${GITHUB_LATEST_RELEASE_URL}?t=${Date.now()}`, {
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'VibeMusic/1.0',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      draft?: boolean;
      prerelease?: boolean;
      assets?: Array<{
        name?: string;
        size?: number;
        browser_download_url?: string;
      }>;
    };

    if (data.draft || data.prerelease) {
      return null;
    }

    const latestVersion = (data.tag_name || '').trim().replace(/^v/i, '');
    if (!latestVersion || !isNewerVersion(latestVersion, currentVersion)) {
      return null;
    }

    const dismissed = await getDismissedApkVersion();
    if (dismissed && dismissed === latestVersion) {
      return null;
    }

    const apkAsset = (data.assets || []).find(
      (a) =>
        typeof a?.browser_download_url === 'string' &&
        (a.name?.toLowerCase().endsWith('.apk') ||
          a.browser_download_url.split('?')[0].toLowerCase().endsWith('.apk'))
    );

    // Only prompt for an APK update when an actual .apk binary is attached to the release
    if (!apkAsset?.browser_download_url) {
      return null;
    }

    const releaseUrl = data.html_url || GITHUB_RELEASES_PAGE_URL;
    const apkUrl = apkAsset.browser_download_url || DEFAULT_FALLBACK_APK_URL;
    const changelogBullets = extractBullets(data.body || '');

    return {
      currentVersion,
      latestVersion,
      changelogBullets,
      apkUrl,
      releaseUrl,
      hasDirectApk: true,
      apkSizeBytes: typeof apkAsset.size === 'number' ? apkAsset.size : undefined,
      forceUpdate: false,
    };
  } catch {
    return null;
  }
}

export function createApkDownloadTask(
  apkUrl: string,
  expectedSizeBytes: number | undefined,
  onProgress: (progress: ApkDownloadProgress) => void,
  version?: string
) {
  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  const safeVer = (version ? normalizeVersion(version) : 'latest').replace(/[^a-zA-Z0-9._-]/g, '_');
  const destUri = `${baseDir}${APK_CACHE_PREFIX}-${safeVer}.apk`;

  const downloadResumable = FileSystem.createDownloadResumable(
    apkUrl,
    destUri,
    {
      headers: {
        'User-Agent': 'VibeMusic/1.0',
      },
    },
    (event) => {
      const total =
        event.totalBytesExpectedToWrite > 0
          ? event.totalBytesExpectedToWrite
          : expectedSizeBytes || 0;
      const written = event.totalBytesWritten || 0;
      const ratio = total > 0 ? Math.max(0, Math.min(written / total, 1)) : 0;
      onProgress({
        writtenBytes: written,
        totalBytes: total,
        progress: ratio,
      });
    }
  );

  return {
    destUri,
    start: async (): Promise<string> => {
      await cleanupCachedApks().catch(() => {});
      try {
        await FileSystem.deleteAsync(destUri, { idempotent: true });
      } catch {}

      const result = await downloadResumable.downloadAsync();
      if (!result || !result.uri) {
        throw new Error('Download was cancelled or returned no file.');
      }
      if (result.status && (result.status < 200 || result.status >= 300)) {
        await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
        throw new Error(`GitHub returned HTTP ${result.status}`);
      }

      const info = await FileSystem.getInfoAsync(result.uri);
      const fileSize = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
      if (!info.exists || fileSize < 1_000_000) {
        await FileSystem.deleteAsync(destUri, { idempotent: true }).catch(() => {});
        throw new Error('Downloaded APK file looks incomplete.');
      }

      return result.uri;
    },
    cancel: async () => {
      try {
        await downloadResumable.pauseAsync();
      } catch {}
      try {
        await FileSystem.deleteAsync(destUri, { idempotent: true });
      } catch {}
    },
  };
}