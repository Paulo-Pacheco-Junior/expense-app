import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import type { ReceiptFile } from '../../models/receipt-upload';

type ReceiptCaptureProps = {
  receipt: ReceiptFile | null;
  errorMessage: string | null;
  canOpenSettings: boolean;
  disabled?: boolean;
  onTakePhoto: () => void;
  onPickFromLibrary: () => void;
  onRemove: () => void;
  onOpenSettings: () => void;
};

/**
 * Captura do comprovante: câmera/galeria, preview local (a `Image` usa
 * o `file://` do asset — nada sai do aparelho antes do submit), troca e
 * remoção. Permissão negada definitivamente oferece "Abrir
 * configurações".
 */
export function ReceiptCapture({
  receipt,
  errorMessage,
  canOpenSettings,
  disabled = false,
  onTakePhoto,
  onPickFromLibrary,
  onRemove,
  onOpenSettings,
}: ReceiptCaptureProps) {
  return (
    <View style={styles.container}>
      {receipt ? (
        <View style={styles.previewWrap}>
          <Image
            accessibilityLabel="Comprovante selecionado"
            resizeMode="cover"
            source={{ uri: receipt.uri }}
            style={styles.previewImage}
            testID="receipt-capture-preview"
          />
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onTakePhoto}
          style={({ pressed }) => [
            styles.sourceButton,
            pressed && styles.sourceButtonPressed,
            disabled && styles.buttonDisabled,
          ]}
          testID="receipt-capture-camera"
        >
          <Text style={styles.sourceButtonText}>
            {receipt ? 'Tirar outra foto' : 'Tirar foto'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPickFromLibrary}
          style={({ pressed }) => [
            styles.sourceButton,
            pressed && styles.sourceButtonPressed,
            disabled && styles.buttonDisabled,
          ]}
          testID="receipt-capture-library"
        >
          <Text style={styles.sourceButtonText}>
            {receipt ? 'Escolher outra imagem' : 'Escolher da galeria'}
          </Text>
        </Pressable>
      </View>

      {receipt ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onRemove}
          style={({ pressed }) => [
            styles.removeButton,
            pressed && styles.removeButtonPressed,
            disabled && styles.buttonDisabled,
          ]}
          testID="receipt-capture-remove"
        >
          <Text style={styles.removeButtonText}>Remover foto</Text>
        </Pressable>
      ) : null}

      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{errorMessage}</Text>
          {canOpenSettings ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSettings}
              style={({ pressed }) => [
                styles.settingsButton,
                pressed && styles.settingsButtonPressed,
              ]}
              testID="receipt-capture-open-settings"
            >
              <Text style={styles.settingsButtonText}>Abrir configurações</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.sm },
  previewWrap: {
    backgroundColor: colors.mist,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  previewImage: { height: 180, width: '100%' },
  actions: { flexDirection: 'row', gap: space.sm },
  sourceButton: {
    alignItems: 'center',
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    flex: 1,
    paddingVertical: space.md,
  },
  sourceButtonPressed: { backgroundColor: colors.mint },
  sourceButtonText: {
    color: colors.approvalDark,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  removeButton: { alignItems: 'center', paddingVertical: space.xs },
  removeButtonPressed: { opacity: 0.7 },
  removeButtonText: {
    color: statusColors.rejected.fg,
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: statusColors.rejected.bg,
    borderColor: statusColors.rejected.indicator,
    borderRadius: radius.control,
    borderWidth: 1,
    gap: space.sm,
    padding: space.md,
  },
  errorText: {
    color: statusColors.rejected.fg,
    fontSize: 13,
    textAlign: 'center',
  },
  settingsButton: {
    alignItems: 'center',
    borderColor: statusColors.rejected.indicator,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingVertical: space.xs,
  },
  settingsButtonPressed: { opacity: 0.7 },
  settingsButtonText: {
    color: statusColors.rejected.fg,
    fontSize: 13,
    fontWeight: '600',
  },
  buttonDisabled: { opacity: 0.6 },
});
