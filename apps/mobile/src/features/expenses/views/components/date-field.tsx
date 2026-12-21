import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  civilDateToPickerDate,
  formatCivilDatePtBr,
  isValidCivilDate,
  pickerDateToCivilDate,
} from '@/core/format/date';
import { colors, radius, space } from '@/core/theme/tokens';

type DateFieldProps = {
  /** Dia civil `YYYY-MM-DD` vindo do formulário. */
  value: string;
  onChange: (civilDate: string) => void;
  /** Limite de datas futuras em dia civil, se houver. */
  maximumCivilDate?: string;
  disabled?: boolean;
};

/**
 * Campo de data com picker nativo: diálogo no Android; no iOS, spinner
 * em um modal com botões "Confirmar"/"Cancelar" (backdrop também fecha).
 * As conversões civil ↔ picker ficam em helpers puros de
 * `core/format/date` — nada de `toISOString()` em datas locais.
 */
export function DateField({
  value,
  onChange,
  maximumCivilDate,
  disabled = false,
}: DateFieldProps) {
  const [isPickerOpen, setPickerOpen] = useState(false);
  // No iOS o valor só é commitado no "Confirmar".
  const [stagedDate, setStagedDate] = useState<Date | null>(null);

  const openPicker = () => {
    setStagedDate(civilDateToPickerDate(value));
    setPickerOpen(true);
  };

  const closePicker = () => {
    setPickerOpen(false);
    setStagedDate(null);
  };

  const commitDate = (date: Date) => {
    onChange(pickerDateToCivilDate(date));
    closePicker();
  };

  const maximumDate = maximumCivilDate
    ? civilDateToPickerDate(maximumCivilDate)
    : undefined;

  const label = isValidCivilDate(value)
    ? formatCivilDatePtBr(value)
    : 'Selecionar data';

  return (
    <View>
      <Pressable
        accessibilityLabel="Data da despesa"
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled || !isValidCivilDate(value)}
        onPress={openPicker}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.buttonPressed,
          disabled && styles.buttonDisabled,
        ]}
        testID="date-field-button"
      >
        <Text style={styles.buttonText}>{label}</Text>
      </Pressable>

      {isPickerOpen && Platform.OS === 'ios' ? (
        <Modal
          animationType="slide"
          onRequestClose={closePicker}
          transparent
          visible
        >
          <View style={styles.modalBackdrop}>
            <Pressable
              accessibilityLabel="Fechar seletor de data"
              onPress={closePicker}
              style={styles.backdropPressable}
              testID="date-field-backdrop"
            />
            <View style={styles.modalCard}>
              <DateTimePicker
                display="spinner"
                maximumDate={maximumDate}
                mode="date"
                onChange={(_event, date) => {
                  if (date) {
                    setStagedDate(date);
                  }
                }}
                value={stagedDate ?? civilDateToPickerDate(value)}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => stagedDate && commitDate(stagedDate)}
                style={({ pressed }) => [
                  styles.confirmButton,
                  pressed && styles.confirmButtonPressed,
                ]}
                testID="date-field-confirm"
              >
                <Text style={styles.confirmButtonText}>Confirmar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={closePicker}
                style={({ pressed }) => [
                  styles.cancelButton,
                  pressed && styles.cancelButtonPressed,
                ]}
                testID="date-field-cancel"
              >
                <Text style={styles.cancelButtonText}>Cancelar</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}

      {isPickerOpen && Platform.OS === 'android' ? (
        <DateTimePicker
          maximumDate={maximumDate}
          mode="date"
          onChange={(_event, date) => {
            if (date) {
              commitDate(date);
            } else {
              closePicker();
            }
          }}
          value={civilDateToPickerDate(value)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  buttonPressed: { backgroundColor: colors.mist },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: colors.ink, fontSize: 16 },
  modalBackdrop: {
    backgroundColor: 'rgba(14, 34, 51, 0.45)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropPressable: {
    ...StyleSheet.absoluteFill,
  },
  modalCard: {
    backgroundColor: colors.paper,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    gap: space.md,
    padding: space.xl,
  },
  confirmButton: {
    alignItems: 'center',
    backgroundColor: colors.approval,
    borderRadius: radius.control,
    paddingVertical: space.md,
  },
  confirmButtonPressed: { backgroundColor: colors.approvalDark },
  confirmButtonText: {
    color: colors.paper,
    fontSize: 15,
    fontWeight: '700',
  },
  cancelButton: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingVertical: space.md,
  },
  cancelButtonPressed: { backgroundColor: colors.mist },
  cancelButtonText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '600',
  },
});
