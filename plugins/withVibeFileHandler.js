const { withAndroidManifest } = require('@expo/config-plugins');

const VIBE_PATH_PATTERNS = [
  '.*\\.vibe',
  '.*\\..*\\.vibe',
  '.*\\..*\\..*\\.vibe',
  '.*\\..*\\..*\\..*\\.vibe',
  '.*\\..*\\..*\\..*\\..*\\.vibe',
];

function buildViewDataEntries(includeMimeType) {
  const entries = [];
  for (const scheme of ['content', 'file']) {
    for (const pattern of VIBE_PATH_PATTERNS) {
      const attrs = {
        'android:scheme': scheme,
        'android:host': '*',
        'android:pathPattern': pattern,
      };
      if (includeMimeType) {
        attrs['android:mimeType'] = '*/*';
      }
      entries.push({ $: attrs });
    }
  }
  return entries;
}

/**
 * Expo Config Plugin injecting Android VIEW & SEND intent filters for .vibe playlist files.
 */
module.exports = function withVibeFileHandler(config) {
  return withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults.manifest;
    const app = androidManifest.application?.[0];
    if (!app || !Array.isArray(app.activity)) {
      return config;
    }

    const mainActivity = app.activity.find(
      (a) =>
        a.$ &&
        (a.$['android:name'] === '.MainActivity' || a.$['android:name'] === 'MainActivity')
    );

    if (!mainActivity) {
      return config;
    }

    if (!Array.isArray(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'] = [];
    }

    // 1. Path-based VIEW filter (with */* MIME) for File Managers, Browsers, Telegram
    const hasViewWithMime = mainActivity['intent-filter'].some(
      (f) =>
        f.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.VIEW') &&
        f.data?.some(
          (d) => d.$?.['android:pathPattern'] === '.*\\.vibe' && d.$?.['android:mimeType'] === '*/*'
        )
    );

    if (!hasViewWithMime) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
        ],
        data: buildViewDataEntries(true),
      });
    }

    // 2. Path-based VIEW filter (without MIME) when Android file managers omit MIME type
    const hasViewWithoutMime = mainActivity['intent-filter'].some(
      (f) =>
        f.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.VIEW') &&
        f.data?.some(
          (d) => d.$?.['android:pathPattern'] === '.*\\.vibe' && !d.$?.['android:mimeType']
        )
    );

    if (!hasViewWithoutMime) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
        ],
        data: buildViewDataEntries(false),
      });
    }

    // 3. Path-free VIEW filter for WhatsApp/Telegram/cloud providers whose content:// URIs use opaque IDs without ".vibe" in the URI path
    const hasOpaqueContentView = mainActivity['intent-filter'].some(
      (f) =>
        f.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.VIEW') &&
        f.data?.some(
          (d) =>
            d.$?.['android:scheme'] === 'content' &&
            d.$?.['android:mimeType'] === 'application/octet-stream' &&
            !d.$?.['android:pathPattern']
        )
    );

    if (!hasOpaqueContentView) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [
          { $: { 'android:name': 'android.intent.category.DEFAULT' } },
          { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
        ],
        data: [
          { $: { 'android:scheme': 'content', 'android:mimeType': 'application/octet-stream' } },
          { $: { 'android:scheme': 'content', 'android:mimeType': 'text/plain' } },
          { $: { 'android:scheme': 'content', 'android:mimeType': 'application/vibe' } },
          { $: { 'android:scheme': 'content', 'android:mimeType': 'application/x-vibe' } },
          { $: { 'android:scheme': 'file', 'android:mimeType': 'application/octet-stream' } },
          { $: { 'android:scheme': 'file', 'android:mimeType': 'text/plain' } },
        ],
      });
    }

    // 4. SEND filter for "Share -> Vibe" fallback
    const hasSendFilter = mainActivity['intent-filter'].some(
      (f) =>
        f.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.SEND') &&
        f.data?.some((d) => d.$?.['android:mimeType'] === 'application/octet-stream')
    );

    if (!hasSendFilter) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [
          { $: { 'android:mimeType': 'application/octet-stream' } },
          { $: { 'android:mimeType': 'text/plain' } },
        ],
      });
    }

    return config;
  });
};
