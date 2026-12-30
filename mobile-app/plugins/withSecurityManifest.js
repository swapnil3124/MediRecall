const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Security hardening for AndroidManifest.xml:
 * - Disables automatic cloud backup of sensitive local scan history and quarantine logs (allowBackup=false)
 * - Removes SYSTEM_ALERT_WINDOW if injected by debug templates unless explicitly needed
 */
module.exports = function withSecurityManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const app = manifest.manifest.application?.[0];
    if (app && app.$) {
      app.$['android:allowBackup'] = 'false';
    }

    if (Array.isArray(manifest.manifest['uses-permission'])) {
      manifest.manifest['uses-permission'] = manifest.manifest['uses-permission'].filter(
        (perm) => perm?.$?.['android:name'] !== 'android.permission.SYSTEM_ALERT_WINDOW'
      );
    }

    return cfg;
  });
};
