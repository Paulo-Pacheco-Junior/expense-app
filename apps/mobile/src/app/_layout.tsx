import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useExpensePushBridge } from '@/core/notifications/useExpensePushBridge';
import { colors } from '@/core/theme/tokens';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';

const queryClient = new QueryClient();

function PushBridge() {
  useExpensePushBridge();
  return null;
}

function RootRoutes() {
  const { status } = useAuth();

  if (status === 'hydrating') {
    return (
      <View style={styles.splash}>
        <ActivityIndicator color={colors.approval} size="large" />
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PushBridge />
        <RootRoutes />
        <StatusBar style="dark" />
      </AuthProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    alignItems: 'center',
    backgroundColor: colors.mist,
    flex: 1,
    justifyContent: 'center',
  },
});
