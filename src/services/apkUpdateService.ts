import Constants from 'expo-constants';
import { getDatabase } from '../db/database';

const GITHUB_LATEST_RELEASE_URL =
  'https://api.github.com/repos/Aradhy-arch/vibe/releases/latest';
const DEFAULT_FALLBACK_APK_URL = 'https://try-vibe.pages.dev';
const DISMISSED_APK_KEY = 'dismissed_apk_update_version';

export interface ApkUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  changelogBullets: string[];
  apkUrl: string;
  forceUpdate: boolean;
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
    return row?.value || null;
  } catch {
    return null;
  }
}

export async function dismissApkVersion(version: string): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [
      DISMISSED_APK_KEY,
      version,
    ]);
  } catch {}
}

export async function checkForApkUpdate(): Promise<ApkUpdateInfo | null> {
  try {
    const currentVersion = Constants.expoConfig?.version || '1.0.0';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch(GITHUB_LATEST_RELEASE_URL, {
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'VibeMusic/1.0',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) return null;
    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const latestVersion = (data.tag_name || '').trim();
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
          a.browser_download_url.toLowerCase().endsWith('.apk'))
    );

    const apkUrl = apkAsset?.browser_download_url || DEFAULT_FALLBACK_APK_URL;
    const changelogBullets = extractBullets(data.body || '');

    return {
      currentVersion: currentVersion.replace(/^v/i, ''),
      latestVersion: latestVersion.replace(/^v/i, ''),
      changelogBullets,
      apkUrl,
      forceUpdate: false,
    };
  } catch {
    return null;
  }
}
