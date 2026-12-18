import type { ExpoConfig } from 'expo/config';

const easProjectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim();

const config: ExpoConfig = {
  name: 'expenseapp',
  slug: 'expenseapp',
  version: '1.0.0',
  orientation: 'portrait',
  scheme: 'expenseapp',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
  },
  android: {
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
    'expo-notifications',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0E2233',
        image: './assets/images/splash-icon.png',
        imageWidth: 144,
      },
    ],
  ],
  extra: easProjectId ? { eas: { projectId: easProjectId } } : undefined,
  experiments: {
    typedRoutes: true,
  },
};

export default config;
