const {
  withAndroidManifest,
  withProjectBuildGradle,
  withAppBuildGradle,
  withGradleProperties,
} = require('@expo/config-plugins');

function withApkSizeOptimizations(config) {
  return withGradleProperties(config, (config) => {
    const props = {
      reactNativeArchitectures: 'arm64-v8a,armeabi-v7a',
      'expo.useLegacyPackaging': 'true',
      'android.enableShrinkResourcesInReleaseBuilds': 'true',
      'android.enableBundleCompression': 'true',
      'expo.gif.enabled': 'false',
      'expo.webp.enabled': 'false',
      'expo.webp.animated': 'false',
    };

    for (const [key, value] of Object.entries(props)) {
      const existing = config.modResults.find(
        (item) => item.type === 'property' && item.key === key
      );
      if (existing) {
        existing.value = value;
      } else {
        config.modResults.push({ type: 'property', key, value });
      }
    }
    return config;
  });
}

function withJitpackRepository(config) {
  return withProjectBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes('jitpack.io')) {
      config.modResults.contents = config.modResults.contents.replace(
        /allprojects\s*\{\s*repositories\s*\{/,
        `allprojects {\n    repositories {\n        maven { url 'https://www.jitpack.io' }`
      );
    }
    return config;
  });
}

function withCoreLibraryDesugaring(config) {
  return withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;

    if (!contents.includes('coreLibraryDesugaringEnabled')) {
      if (/compileOptions\s*\{/.test(contents)) {
        contents = contents.replace(
          /compileOptions\s*\{/,
          `compileOptions {\n        coreLibraryDesugaringEnabled true`
        );
      } else {
        contents = contents.replace(
          /android\s*\{/,
          `android {\n    compileOptions {\n        sourceCompatibility JavaVersion.VERSION_17\n        targetCompatibility JavaVersion.VERSION_17\n        coreLibraryDesugaringEnabled true\n    }`
        );
      }
    }

    if (!contents.includes('desugar_jdk_libs')) {
      contents = contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs_nio:2.1.4'`
      );
    }

    config.modResults.contents = contents;
    return config;
  });
}

/**
 * Expo Config Plugin for vibe-audio native Android configuration.
 * Injects required permissions, JitPack repo, core library desugaring, and VibePlaybackService declaration.
 */
module.exports = function withVibeAudio(config) {
  config = withApkSizeOptimizations(config);
  config = withJitpackRepository(config);
  config = withCoreLibraryDesugaring(config);
  return withAndroidManifest(config, (config) => {
    const androidManifest = config.modResults.manifest;

    // Ensure permissions array exists
    if (!androidManifest['uses-permission']) {
      androidManifest['uses-permission'] = [];
    }

    const requiredPermissions = [
      'android.permission.INTERNET',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
    ];

    requiredPermissions.forEach((permissionName) => {
      const exists = androidManifest['uses-permission'].some(
        (p) => p.$['android:name'] === permissionName
      );
      if (!exists) {
        androidManifest['uses-permission'].push({
          $: { 'android:name': permissionName },
        });
      }
    });

    // Ensure application object exists
    if (!androidManifest.application || !androidManifest.application[0]) {
      androidManifest.application = [{}];
    }
    const app = androidManifest.application[0];

    if (!app.service) {
      app.service = [];
    }

    const serviceName = 'app.vibe.audio.VibePlaybackService';
    const serviceExists = app.service.some(
      (s) => s.$ && s.$['android:name'] === serviceName
    );

    if (!serviceExists) {
      app.service.push({
        $: {
          'android:name': serviceName,
          'android:exported': 'true',
          'android:foregroundServiceType': 'mediaPlayback',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'androidx.media3.session.MediaSessionService' } },
              { $: { 'android:name': 'android.media.browse.MediaBrowserService' } },
            ],
          },
        ],
      });
    }

    // Add .vibe file association intent-filters on MainActivity
    if (Array.isArray(app.activity)) {
      const mainActivity = app.activity.find(
        (a) => a.$ && (a.$['android:name'] === '.MainActivity' || a.$['android:name'] === 'MainActivity')
      );
      if (mainActivity) {
        if (!Array.isArray(mainActivity['intent-filter'])) {
          mainActivity['intent-filter'] = [];
        }
        const hasVibeFilter = mainActivity['intent-filter'].some(
          (f) =>
            Array.isArray(f.data) &&
            f.data.some((d) => d.$ && d.$['android:pathPattern'] === '.*\\.vibe')
        );
        if (!hasVibeFilter) {
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
            category: [
              { $: { 'android:name': 'android.intent.category.DEFAULT' } },
              { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
            ],
            data: [
              { $: { 'android:scheme': 'content', 'android:host': '*', 'android:mimeType': '*/*', 'android:pathPattern': '.*\\.vibe' } },
              { $: { 'android:scheme': 'content', 'android:host': '*', 'android:mimeType': '*/*', 'android:pathPattern': '.*\\..*\\.vibe' } },
              { $: { 'android:scheme': 'file', 'android:host': '*', 'android:mimeType': '*/*', 'android:pathPattern': '.*\\.vibe' } },
              { $: { 'android:scheme': 'file', 'android:host': '*', 'android:mimeType': '*/*', 'android:pathPattern': '.*\\..*\\.vibe' } },
            ],
          });
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [
              { $: { 'android:mimeType': 'text/plain' } },
              { $: { 'android:mimeType': 'application/octet-stream' } },
            ],
          });
        }
      }
    }

    return config;
  });
};
