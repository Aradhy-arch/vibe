const { withAndroidManifest, withProjectBuildGradle } = require('@expo/config-plugins');

function withJitpackRepository(config) {
  return withProjectBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes('https://jitpack.io')) {
      config.modResults.contents = config.modResults.contents.replace(
        /allprojects\s*\{\s*repositories\s*\{/,
        `allprojects {\n    repositories {\n        maven { url 'https://jitpack.io' }`
      );
    }
    return config;
  });
}

/**
 * Expo Config Plugin for vibe-audio native Android configuration.
 * Injects required permissions and declares VibePlaybackService as a MediaPlayback foreground service.
 */
module.exports = function withVibeAudio(config) {
  config = withJitpackRepository(config);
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

    return config;
  });
};
