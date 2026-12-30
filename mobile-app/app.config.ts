import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'MediRecall',
  slug: 'medirecall',
  scheme: 'medirecall',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: process.env.EXPO_PUBLIC_IOS_BUNDLE_ID || 'com.teamhelios.medirecall',
    infoPlist: {
      NSCameraUsageDescription:
        'MediRecall uses your camera to scan medicine packaging labels for offline batch verification.',
      NSPhotoLibraryUsageDescription:
        'MediRecall accesses your photo library when you choose a saved medicine package image for offline verification.',
    },
  },
  android: {
    package: process.env.EXPO_PUBLIC_ANDROID_PACKAGE || 'com.teamhelios.medirecall',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundColor: '#087F5B',
    },
    permissions: ['android.permission.CAMERA', 'android.permission.INTERNET'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    './plugins/withShortCxxStaging',
    './plugins/withSecurityManifest',
    'expo-router',
    [
      'expo-camera',
      {
        cameraPermission:
          'Allow MediRecall to use your camera to scan medicine packaging batch numbers offline.',
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Allow MediRecall to access your photos to select medicine packaging images for offline batch checking.',
      },
    ],
    [
      'expo-sqlite',
      {
        enableFTS: true,
      },
    ],
    [
      'expo-asset',
      {
        assets: ['./assets/db/medirecall_seed.db'],
      },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        resizeMode: 'contain',
        backgroundColor: '#087F5B',
      },
    ],
    'expo-sharing',
    'expo-background-task',
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    // Only populate an API URL in production/preview builds when explicitly configured via EXPO_PUBLIC_API_URL (HTTPS)
    apiBaseUrl: process.env.EXPO_PUBLIC_API_URL || null,
    team: 'Team Helios',
    event: 'INCURSION 2027',
  },
});
