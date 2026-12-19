import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import { AuditTimeline } from './components/audit-timeline';
import { ExpenseDetailContent } from './components/expense-detail-content';
import { ReceiptSection } from './components/receipt-preview';
import { useExpenseDetailViewModel } from '../viewModels/useExpenseDetailViewModel';

type ExpenseDetailScreenProps = {
  expenseId: string | undefined;
};

export function ExpenseDetailScreen({ expenseId }: ExpenseDetailScreenProps) {
  const viewModel = useExpenseDetailViewModel(expenseId);
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // Deep link sem histórico: volta para a lista.
      router.replace('/');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          accessibilityRole="button"
          onPress={goBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.backButtonPressed,
          ]}
        >
          <Text style={styles.backText}>Voltar</Text>
        </Pressable>

        {viewModel.status === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.approval} size="large" />
            <Text style={styles.centerText}>Carregando despesa...</Text>
          </View>
        ) : null}

        {viewModel.status === 'invalid' ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>Despesa inválida.</Text>
          </View>
        ) : null}

        {viewModel.status === 'not-found' ? (
          <View style={styles.center}>
            <Text style={styles.centerText}>{viewModel.errorMessage}</Text>
          </View>
        ) : null}

        {viewModel.status === 'error' ? (
          // Durante o retry o status volta a loading, então esta
          // branch é substituída pelo carregamento — sem botão morto.
          <View style={styles.center}>
            <Text style={styles.errorText}>{viewModel.errorMessage}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void viewModel.retry()}
              style={({ pressed }) => [
                styles.actionButton,
                pressed && styles.actionButtonPressed,
              ]}
            >
              <Text style={styles.actionButtonText}>Tentar novamente</Text>
            </Pressable>
          </View>
        ) : null}

        {viewModel.status === 'success' && viewModel.detail ? (
          <View style={styles.sections}>
            <ExpenseDetailContent detail={viewModel.detail} />

            <View style={styles.sectionCard}>
              <ReceiptSection
                expenseTitle={viewModel.detail.title}
                source={viewModel.receiptSource}
              />
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Histórico de auditoria</Text>
              <AuditTimeline logs={viewModel.detail.auditLogs} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.mist, flex: 1 },
  content: { gap: space.lg, padding: space.lg },
  backButton: { alignSelf: 'flex-start', paddingVertical: space.xs },
  backButtonPressed: { opacity: 0.7 },
  backText: { color: colors.approvalDark, fontSize: 15, fontWeight: '600' },
  center: {
    alignItems: 'center',
    gap: space.md,
    minHeight: 240,
    justifyContent: 'center',
  },
  centerText: { color: colors.graphite, fontSize: 15, textAlign: 'center' },
  errorText: {
    color: statusColors.rejected.fg,
    fontSize: 15,
    textAlign: 'center',
  },
  actionButton: {
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  actionButtonPressed: { backgroundColor: colors.mint },
  actionButtonText: {
    color: colors.approvalDark,
    fontSize: 14,
    fontWeight: '600',
  },
  sections: { gap: space.lg },
  sectionCard: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.md,
    padding: space.lg,
  },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
});
