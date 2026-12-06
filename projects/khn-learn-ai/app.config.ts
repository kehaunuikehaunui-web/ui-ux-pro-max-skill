import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Expo app config (Continuous Native Generation: ios/ and android/ are generated).
 * Public runtime values only: anything read here ships inside the app binary.
 * Never reference a secret (service-role key, AI provider key) in this file.
 */
const IS_DEV = process.env.APP_VARIANT === 'development';
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID;

const BRAND = '#4F46E5';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_DEV ? 'KHN Learn AI (dev)' : 'KHN LEARN AI',
  slug: 'khn-learn-ai',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'khnlearnai',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: IS_DEV ? 'com.khn.learnai.dev' : 'com.khn.learnai',
    supportsTablet: true,
    icon: './assets/images/icon.png',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      CFBundleAllowMixedLocalizations: true,
    },
  },
  android: {
    package: IS_DEV ? 'com.khn.learnai.dev' : 'com.khn.learnai',
    adaptiveIcon: {
      backgroundColor: BRAND,
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  locales: {
    fr: './locales/fr.json',
    en: './locales/en.json',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F5F6FB',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
        dark: { backgroundColor: '#0B1120', image: './assets/images/splash-icon.png' },
      },
    ],
    'expo-sqlite',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-localization',
    [
      'expo-image-picker',
      {
        photosPermission:
          'KHN LEARN AI accède à vos photos uniquement quand vous choisissez une image à faire analyser par un assistant.',
        cameraPermission:
          'KHN LEARN AI utilise l’appareil photo pour photographier un exercice ou un document à expliquer.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: BRAND,
        enableRemoteNotifications: false,
      },
    ],
    [
      'expo-speech-recognition',
      {
        microphonePermission:
          'KHN LEARN AI utilise le micro pour vous permettre de parler à l’assistant vocal.',
        speechRecognitionPermission:
          'KHN LEARN AI transcrit votre voix pour la conversation avec l’assistant vocal.',
        androidSpeechServicePackages: ['com.google.android.googlequicksearchbox'],
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  runtimeVersion: { policy: 'appVersion' },
  ...(EAS_PROJECT_ID
    ? {
        extra: { eas: { projectId: EAS_PROJECT_ID } },
        updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
      }
    : {}),
});
