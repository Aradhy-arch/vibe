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
