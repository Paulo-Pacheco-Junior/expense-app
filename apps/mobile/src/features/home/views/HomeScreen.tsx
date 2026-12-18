import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandLockup } from '@/components/brand-lockup';
import { colors, radius, space } from '@/core/theme/tokens';
import { useHomeViewModel } from '@/features/home/viewModels/useHomeViewModel';

export function HomeScreen() {
  const viewModel = useHomeViewModel();

  if (!viewModel.user) {
    return null;
  }

  const { user } = viewModel;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <BrandLockup />

        <View style={styles.welcome}>
          <Text style={styles.title}>Olá, {user.name}!</Text>
          <Text style={styles.subtitle}>Que bom ter você por aqui.</Text>
        </View>

        <View style={styles.companyCard}>
          <Text style={styles.cardLabel}>SUA EMPRESA</Text>
          <Text style={styles.companyName}>{user.organization.name}</Text>
          <Text style={styles.cardDescription}>
            Seu acesso está vinculado a esta empresa.
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => void viewModel.signOut()}
          style={({ pressed }) => [
            styles.signOutButton,
            pressed && styles.signOutButtonPressed,
          ]}
        >
          <Text style={styles.signOutText}>Sair da conta</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.mist },
  content: { flex: 1, gap: space.xxl, padding: space.xxl },
  welcome: { gap: space.sm, marginTop: space.xxxl },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  subtitle: { color: colors.graphite, fontSize: 15 },
  companyCard: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.sm,
    padding: space.xl,
  },
  cardLabel: {
    color: colors.approval,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  companyName: { color: colors.ink, fontSize: 20, fontWeight: '600' },
  cardDescription: { color: colors.graphite, fontSize: 15, lineHeight: 21 },
  signOutButton: {
    alignItems: 'center',
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    marginTop: 'auto',
    paddingVertical: space.md,
  },
  signOutButtonPressed: { backgroundColor: colors.mint },
  signOutText: { color: colors.approval, fontSize: 16, fontWeight: '600' },
});
