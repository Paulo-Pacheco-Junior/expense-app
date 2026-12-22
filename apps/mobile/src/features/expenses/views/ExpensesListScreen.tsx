import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import { ExpenseCard } from './components/expense-card';
import { StatusFilterChips } from './components/status-filter-chips';
import { useExpensesListViewModel } from '../viewModels/useExpensesListViewModel';

export function ExpensesListScreen() {
  const viewModel = useExpensesListViewModel();
  const router = useRouter();

  // Mesmo padrão da antiga home: sem usuário, o layout redireciona.
  if (!viewModel.user) {
    return null;
  }

  const openDetail = (id: string) => {
    router.push({ pathname: '/expenses/[id]', params: { id } });
  };

  const openNewExpense = () => {
    router.push({ pathname: '/expenses/new' });
  };

  const emptyMessage =
    viewModel.statusFilter === 'ALL'
      ? 'Você ainda não tem despesas registradas.'
      : 'Nenhuma despesa encontrada para este filtro.';

  const footer = viewModel.isFetchingNextPage ? (
    <View style={styles.footer}>
      <ActivityIndicator color={colors.approval} />
      <Text style={styles.centerText}>Carregando mais...</Text>
    </View>
  ) : viewModel.nextPageError ? (
    <View style={styles.footer}>
      <Text style={styles.errorText}>{viewModel.nextPageError}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => viewModel.loadMore()}
        style={({ pressed }) => [
          styles.actionButton,
          pressed && styles.actionButtonPressed,
        ]}
      >
        <Text style={styles.actionButtonText}>Tentar novamente</Text>
      </Pressable>
    </View>
  ) : undefined;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.greeting}>Olá, {viewModel.user.name}!</Text>
            <Text style={styles.screenTitle}>Despesas</Text>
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

        <StatusFilterChips
          onSelect={viewModel.selectStatus}
          selected={viewModel.statusFilter}
        />

        <Pressable
          accessibilityRole="button"
          onPress={openNewExpense}
          style={({ pressed }) => [
            styles.newExpenseButton,
            pressed && styles.newExpenseButtonPressed,
          ]}
          testID="new-expense-button"
        >
          <Text style={styles.newExpenseButtonText}>Nova despesa</Text>
        </Pressable>

        {viewModel.offlineInfoMessage ? (
          <View style={styles.offlineInfoBanner} testID="offline-sync-banner">
            <Text style={styles.offlineInfoText}>
              {viewModel.offlineInfoMessage}
            </Text>
            {viewModel.canSyncOfflinePending ? (
              <Pressable
                accessibilityLabel="Tentar sincronizar despesas pendentes"
                accessibilityRole="button"
                onPress={() => viewModel.syncOfflinePending()}
                style={({ pressed }) => [
                  styles.syncPendingButton,
                  pressed && styles.actionButtonPressed,
                ]}
                testID="offline-sync-pending-button"
              >
                <Text style={styles.actionButtonText}>Sincronizar agora</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {viewModel.offlineErrorMessage ? (
          <View
            style={styles.offlineErrorBanner}
            testID="offline-sync-error-banner"
          >
            {viewModel.offlineFailures.length === 0 ? (
              <Text style={styles.errorText}>
                {viewModel.offlineErrorMessage}
              </Text>
            ) : (
              viewModel.offlineFailures.map((item) => (
                <View key={item.id} style={styles.offlineFailure}>
                  <Text style={styles.errorText}>
                    {item.lastError ?? viewModel.offlineErrorMessage}
                  </Text>
                  <View style={styles.offlineFailureActions}>
                    {/* 409 de idempotência não tem retry: a mesma chave
                        só repetiria o conflito. Restam descartar e criar
                        a despesa de novo. */}
                    {item.idempotencyConflict ? null : (
                      <Pressable
                        accessibilityLabel="Tentar sincronizar novamente"
                        accessibilityRole="button"
                        onPress={() => viewModel.retryOfflineItem(item.id)}
                        style={({ pressed }) => [
                          styles.actionButton,
                          pressed && styles.actionButtonPressed,
                        ]}
                        testID={`offline-sync-retry-${item.id}`}
                      >
                        <Text style={styles.actionButtonText}>
                          Tentar novamente
                        </Text>
                      </Pressable>
                    )}
                    <Pressable
                      accessibilityLabel="Descartar despesa offline"
                      accessibilityRole="button"
                      onPress={() => viewModel.discardOfflineItem(item.id)}
                      style={({ pressed }) => [
                        styles.actionButton,
                        pressed && styles.actionButtonPressed,
                      ]}
                      testID={`offline-sync-discard-${item.id}`}
                    >
                      <Text style={styles.actionButtonText}>Descartar</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {viewModel.isInitialLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.approval} size="large" />
            <Text style={styles.centerText}>Carregando despesas...</Text>
          </View>
        ) : viewModel.isInitialError ? (
          // Durante o retry o status volta a pending, então esta
          // branch é substituída pelo loading acima — sem botão morto.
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
        ) : (
          <>
            {viewModel.refreshError ? (
              <View
                style={styles.refreshErrorBanner}
                testID="refresh-error-banner"
              >
                <Text style={styles.errorText}>{viewModel.refreshError}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: viewModel.isRefreshing }}
                  disabled={viewModel.isRefreshing}
                  onPress={() => void viewModel.refresh()}
                  style={({ pressed }) => [
                    styles.actionButton,
                    pressed && styles.actionButtonPressed,
                    viewModel.isRefreshing && styles.actionButtonDisabled,
                  ]}
                >
                  <Text style={styles.actionButtonText}>Tentar novamente</Text>
                </Pressable>
              </View>
            ) : null}
            <FlatList
              contentContainerStyle={styles.listContent}
              data={viewModel.expenses}
              style={styles.list}
              keyExtractor={(item) => item.id}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.centerText}>{emptyMessage}</Text>
                </View>
              }
              ListFooterComponent={footer}
              onEndReached={() => viewModel.loadMore()}
              onEndReachedThreshold={0.4}
              onRefresh={() => void viewModel.refresh()}
              refreshing={viewModel.isRefreshing}
              renderItem={({ item }) => (
                <ExpenseCard
                  expense={item}
                  onPress={() => openDetail(item.id)}
                />
              )}
              testID="expenses-list"
            />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.mist, flex: 1 },
  content: { flex: 1, gap: space.md, padding: space.lg },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.md,
    justifyContent: 'space-between',
  },
  headerText: { flex: 1, gap: space.xs },
  greeting: { color: colors.graphite, fontSize: 14 },
  screenTitle: { color: colors.ink, fontSize: 24, fontWeight: '700' },
  signOutButton: {
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  signOutButtonPressed: { backgroundColor: colors.mint },
  signOutText: { color: colors.approvalDark, fontSize: 13, fontWeight: '600' },
  center: {
    alignItems: 'center',
    flex: 1,
    gap: space.md,
    justifyContent: 'center',
    padding: space.xl,
  },
  centerText: { color: colors.graphite, fontSize: 14, textAlign: 'center' },
  errorText: {
    color: statusColors.rejected.fg,
    fontSize: 14,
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
  actionButtonDisabled: { opacity: 0.6 },
  refreshErrorBanner: {
    backgroundColor: statusColors.rejected.bg,
    borderColor: statusColors.rejected.indicator,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.md,
    padding: space.lg,
  },
  offlineInfoBanner: {
    alignItems: 'center',
    backgroundColor: statusColors.info.bg,
    borderColor: statusColors.info.indicator,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.sm,
    padding: space.md,
  },
  syncPendingButton: {
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  offlineInfoText: {
    color: statusColors.info.fg,
    fontSize: 14,
    textAlign: 'center',
  },
  offlineErrorBanner: {
    backgroundColor: statusColors.rejected.bg,
    borderColor: statusColors.rejected.indicator,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.md,
    padding: space.md,
  },
  offlineFailure: { gap: space.sm },
  offlineFailureActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    justifyContent: 'center',
  },
  actionButtonText: {
    color: colors.approvalDark,
    fontSize: 14,
    fontWeight: '600',
  },
  list: { flex: 1 },
  listContent: { paddingVertical: space.sm },
  newExpenseButton: {
    alignItems: 'center',
    backgroundColor: colors.approval,
    borderRadius: radius.control,
    paddingVertical: space.md,
  },
  newExpenseButtonPressed: { backgroundColor: colors.approvalDark },
  newExpenseButtonText: {
    color: colors.paper,
    fontSize: 15,
    fontWeight: '700',
  },
  footer: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.lg,
  },
});
