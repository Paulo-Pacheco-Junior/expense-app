import type { ExpoConfig } from 'expo/config';
import { resolveGoogleServicesFile } from './googleServicesFile.ts';

const easProjectId =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() ||
  '55c2b0ee-66fc-4f97-8126-66cd87fd3080';

const googleServicesFile = resolveGoogleServicesFile();

const config: ExpoConfig = {
  name: 'expenseapp',
  slug: 'expenseapp',
  version: '1.0.0',
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    url: 'https://u.expo.dev/55c2b0ee-66fc-4f97-8126-66cd87fd3080',
  },
  orientation: 'portrait',
  scheme: 'expenseapp',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.expenseapp.mobile',
  },
  android: {
    package: 'com.expenseapp.mobile',
    ...(googleServicesFile ? { googleServicesFile } : {}),
    adaptiveIcon: {
      backgroundColor: '#EEF7F5',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-notifications',
      {
        defaultChannel: 'default',
      },
    ],
    '@react-native-community/datetimepicker',
    [
      'expo-image-picker',
      {
        photosPermission:
          'Permita que o expenseapp acesse suas fotos para anexar o comprovante.',
        cameraPermission:
          'Permita que o expenseapp use a câmera para fotografar o comprovante.',
        // Sem microfone: evita a permissão RECORD_AUDIO no Android.
        microphonePermission: false,
      },
    ],
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0E2233',
        image: './assets/images/splash-icon.png',
        imageWidth: 144,
      },
    ],
  ],
  extra: {
    eas: {
      projectId: easProjectId,
    },
  },
  experiments: {
    typedRoutes: true,
  },
};

export default config;
