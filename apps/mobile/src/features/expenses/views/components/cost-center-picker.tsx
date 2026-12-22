import type { CostCenterDTO } from '@expenseapp/shared';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';

type CostCenterPickerProps = {
  costCenters: Array<Pick<CostCenterDTO, 'id' | 'name' | 'code'>>;
  selectedId: string;
  isLoading: boolean;
  errorMessage: string | null;
  /** Falha ao revalidar a lista já em cache: mantém os chips visíveis. */
  refreshErrorMessage?: string | null;
  emptyMessage: string;
  onSelect: (costCenterId: string) => void;
  onRetry: () => void;
  disabled?: boolean;
};

/**
 * Estados do seletor de centro de custo: loading, erro com retry,
 * lista vazia e chips `Nome (CÓDIGO)`. Sem HTTP — tudo vem por props.
 * Erro de revalidação não descarta os chips cacheados: mostra apenas um
 * aviso com retry abaixo deles.
 */
export function CostCenterPicker({
  costCenters,
  selectedId,
  isLoading,
  errorMessage,
  refreshErrorMessage = null,
  emptyMessage,
  onSelect,
  onRetry,
  disabled = false,
}: CostCenterPickerProps) {
  const showRefreshWarning =
    !isLoading && !errorMessage && Boolean(refreshErrorMessage);

  return (
    <View style={styles.container}>
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.approval} />
          <Text style={styles.centerText}>Carregando centros de custo...</Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={({ pressed }) => [
              styles.actionButton,
              pressed && styles.actionButtonPressed,
            ]}
            testID="cost-center-retry"
          >
            <Text style={styles.actionButtonText}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : costCenters.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.centerText}>{emptyMessage}</Text>
        </View>
      ) : (
        <View style={styles.chipWrap}>
          {costCenters.map((costCenter) => {
            const isSelected = costCenter.id === selectedId;

            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected, disabled }}
                disabled={disabled}
                key={costCenter.id}
                onPress={() => onSelect(costCenter.id)}
                style={[styles.chip, isSelected && styles.chipSelected]}
                testID={`cost-center-chip-${costCenter.id}`}
              >
                <Text
                  style={[
                    styles.chipText,
                    isSelected && styles.chipTextSelected,
                  ]}
                >
                  {costCenter.name} ({costCenter.code})
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {showRefreshWarning ? (
        <View style={styles.refreshNotice} testID="cost-center-refresh-warning">
          <Text style={styles.errorText}>{refreshErrorMessage}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={({ pressed }) => [
              styles.actionButton,
              pressed && styles.actionButtonPressed,
            ]}
            testID="cost-center-refresh-retry"
          >
            <Text style={styles.actionButtonText}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.sm },
  center: { alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  refreshNotice: {
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.xs,
  },
  centerText: {
    color: colors.graphite,
    fontSize: 14,
    textAlign: 'center',
  },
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
  actionButtonText: {
    color: colors.approvalDark,
    fontSize: 14,
    fontWeight: '600',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    borderColor: colors.line,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { color: colors.graphite, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: colors.paper },
});
