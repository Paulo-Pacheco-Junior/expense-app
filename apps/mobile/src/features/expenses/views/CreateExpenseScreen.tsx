import { Controller } from 'react-hook-form';
import { usePreventRemove, useRouter } from 'expo-router';
import { useEffect } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import type { ExpenseCategory } from '@expenseapp/shared';
import {
  EXPENSE_AMOUNT_FIELD_LABEL,
  EXPENSE_CATEGORY_FIELD_LABEL,
  EXPENSE_COST_CENTER_FIELD_LABEL,
  EXPENSE_DATE_FIELD_LABEL,
  EXPENSE_DESCRIPTION_FIELD_LABEL,
  EXPENSE_RECEIPT_FIELD_LABEL,
  EXPENSE_TITLE_FIELD_LABEL,
} from '../models/create-expense-form';
import { useCreateExpenseViewModel } from '../viewModels/useCreateExpenseViewModel';
import { CategoryChips } from './components/category-chips';
import { CostCenterPicker } from './components/cost-center-picker';
import { DateField } from './components/date-field';
import { ReceiptCapture } from './components/receipt-capture';

function submitButtonLabel(
  stage: 'idle' | 'uploading' | 'saving' | 'queueing',
  isSubmitting: boolean,
): string {
  if (isSubmitting && stage === 'uploading') {
    return 'Enviando comprovante...';
  }
  if (isSubmitting && stage === 'saving') {
    return 'Salvando despesa...';
  }
  if (isSubmitting && stage === 'queueing') {
    return 'Salvando offline...';
  }
  return 'Salvar despesa';
}

/**
 * Tela declarativa de nova despesa: todo estado e regra vêm da
 * ViewModel; a view só renderiza campos, seletores e navega no sucesso.
 */
export function CreateExpenseScreen() {
  const viewModel = useCreateExpenseViewModel();
  const router = useRouter();
  const { control, errors, isSubmitting } = viewModel;
  const createdExpenseId = viewModel.createdExpenseId;
  const queuedOffline = viewModel.queuedOffline;

  // Durante o envio a rota não pode ser removida por hardware back
  // (Android), gesto (iOS) ou navegação — a ViewModel continuaria
  // executando desmontada e o retry idempotente se perderia. A exceção
  // para `createdExpenseId`/`queuedOffline` libera o `replace` de
  // sucesso mesmo se o render ainda chegar com `isSubmitting` true;
  // sem callback, o Expo Router apenas cancela a remoção.
  usePreventRemove(isSubmitting && !createdExpenseId && !queuedOffline);

  useEffect(() => {
    if (!createdExpenseId) {
      return;
    }
    // `replace` impede voltar ao formulário já preenchido; "Voltar" do
    // detalhe devolve à lista.
    router.replace({
      pathname: '/expenses/[id]',
      params: { id: createdExpenseId },
    });
  }, [createdExpenseId, router]);

  useEffect(() => {
    if (!queuedOffline) {
      return;
    }
    // Não há id remoto: a lista mostra o banner até a sincronização.
    router.replace('/');
  }, [queuedOffline, router]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.screenTitle}>Nova despesa</Text>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_TITLE_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="title"
              render={({ field: { onBlur, onChange, value } }) => (
                <TextInput
                  accessibilityLabel={EXPENSE_TITLE_FIELD_LABEL}
                  editable={!isSubmitting}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Ex.: Almoço com cliente"
                  placeholderTextColor={colors.graphite}
                  style={styles.input}
                  testID="expense-title-input"
                  value={value}
                />
              )}
            />
            {errors.title ? (
              <Text style={styles.fieldError}>{errors.title.message}</Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_DESCRIPTION_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="description"
              render={({ field: { onBlur, onChange, value } }) => (
                <TextInput
                  accessibilityLabel="Descrição"
                  editable={!isSubmitting}
                  multiline
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Detalhes sobre a despesa"
                  placeholderTextColor={colors.graphite}
                  style={[styles.input, styles.multilineInput]}
                  testID="expense-description-input"
                  value={value}
                />
              )}
            />
            {errors.description ? (
              <Text style={styles.fieldError}>
                {errors.description.message}
              </Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_AMOUNT_FIELD_LABEL}</Text>
            <View style={styles.amountRow}>
              <Text style={styles.amountPrefix}>R$</Text>
              <Controller
                control={control}
                name="amountText"
                render={({ field: { onBlur, onChange, value } }) => (
                  <TextInput
                    accessibilityLabel={EXPENSE_AMOUNT_FIELD_LABEL}
                    editable={!isSubmitting}
                    keyboardType="decimal-pad"
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="85,50"
                    placeholderTextColor={colors.graphite}
                    style={[styles.input, styles.amountInput]}
                    testID="expense-amount-input"
                    value={value}
                  />
                )}
              />
            </View>
            {errors.amountText ? (
              <Text style={styles.fieldError}>{errors.amountText.message}</Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_CATEGORY_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="category"
              render={({ field: { value } }) => (
                <CategoryChips
                  disabled={isSubmitting}
                  onSelect={(category: ExpenseCategory) =>
                    viewModel.selectCategory(category)
                  }
                  selected={value}
                />
              )}
            />
            {errors.category ? (
              <Text style={styles.fieldError}>{errors.category.message}</Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_COST_CENTER_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="costCenterId"
              render={({ field: { value } }) => (
                <CostCenterPicker
                  costCenters={viewModel.costCenters}
                  disabled={isSubmitting}
                  emptyMessage={viewModel.costCenterEmptyMessage}
                  errorMessage={viewModel.costCenterError}
                  isLoading={viewModel.isCostCenterLoading}
                  onRetry={() => void viewModel.retryCostCenters()}
                  onSelect={viewModel.selectCostCenter}
                  refreshErrorMessage={viewModel.costCenterRefreshError}
                  selectedId={value}
                />
              )}
            />
            {errors.costCenterId ? (
              <Text style={styles.fieldError}>
                {errors.costCenterId.message}
              </Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_DATE_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="expenseDate"
              render={({ field: { value } }) => (
                <DateField
                  disabled={isSubmitting}
                  maximumCivilDate={viewModel.todayCivilDate}
                  onChange={viewModel.selectExpenseDate}
                  value={value}
                />
              )}
            />
            {errors.expenseDate ? (
              <Text style={styles.fieldError}>
                {errors.expenseDate.message}
              </Text>
            ) : null}
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{EXPENSE_RECEIPT_FIELD_LABEL}</Text>
            <Controller
              control={control}
              name="receiptUri"
              render={() => (
                <ReceiptCapture
                  canOpenSettings={viewModel.canOpenReceiptSettings}
                  disabled={isSubmitting}
                  errorMessage={viewModel.receiptActionError}
                  onOpenSettings={viewModel.openReceiptSettings}
                  onPickFromLibrary={() => void viewModel.pickFromLibrary()}
                  onRemove={viewModel.removeReceipt}
                  onTakePhoto={() => void viewModel.takePhoto()}
                  receipt={viewModel.selectedReceipt}
                />
              )}
            />
            {errors.receiptUri ? (
              <Text style={styles.fieldError}>{errors.receiptUri.message}</Text>
            ) : null}
          </View>

          {viewModel.submitError ? (
            <Text style={styles.errorBanner} testID="submit-error-banner">
              {viewModel.submitError}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
            disabled={isSubmitting}
            onPress={() => viewModel.submit()}
            style={({ pressed }) => [
              styles.saveButton,
              pressed && !isSubmitting && styles.saveButtonPressed,
              isSubmitting && styles.buttonDisabled,
            ]}
            testID="save-expense-button"
          >
            <Text style={styles.saveButtonText}>
              {submitButtonLabel(viewModel.submitStage, isSubmitting)}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isSubmitting }}
            disabled={isSubmitting}
            onPress={goBack}
            style={({ pressed }) => [
              styles.cancelButton,
              pressed && styles.cancelButtonPressed,
              isSubmitting && styles.buttonDisabled,
            ]}
            testID="cancel-expense-button"
          >
            <Text style={styles.cancelButtonText}>Cancelar</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { backgroundColor: colors.mist, flex: 1 },
  content: {
    gap: space.lg,
    padding: space.lg,
    paddingBottom: space.xxxl,
  },
  screenTitle: { color: colors.ink, fontSize: 24, fontWeight: '700' },
  field: { gap: space.sm },
  label: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radius.control,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  multilineInput: { minHeight: 80, textAlignVertical: 'top' },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  amountPrefix: { color: colors.graphite, fontSize: 16, fontWeight: '600' },
  amountInput: { flex: 1 },
  fieldError: { color: statusColors.rejected.fg, fontSize: 12 },
  errorBanner: {
    backgroundColor: statusColors.rejected.bg,
    borderRadius: radius.control,
    color: statusColors.rejected.fg,
    fontSize: 13,
    padding: space.md,
    textAlign: 'center',
  },
  saveButton: {
    alignItems: 'center',
    backgroundColor: colors.approval,
    borderRadius: radius.control,
    justifyContent: 'center',
    minHeight: 48,
    paddingVertical: space.md,
  },
  saveButtonPressed: { backgroundColor: colors.approvalDark },
  saveButtonText: { color: colors.paper, fontSize: 16, fontWeight: '700' },
  cancelButton: {
    alignItems: 'center',
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingVertical: space.md,
  },
  cancelButtonPressed: { backgroundColor: colors.mint },
  cancelButtonText: {
    color: colors.approvalDark,
    fontSize: 15,
    fontWeight: '600',
  },
  buttonDisabled: { opacity: 0.6 },
});
