import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';
import { colors, radius, space } from '@/core/theme/tokens';
import type { ReceiptImageSource } from '../../models/receipt';

type ReceiptSectionProps = {
  source: ReceiptImageSource | null;
  expenseTitle: string;
};

const UNAVAILABLE_MESSAGE = 'Comprovante indisponível.';

/**
 * Preview do comprovante + modal em tela cheia. A imagem sai sempre do
 * endpoint autenticado (`buildReceiptSource`); qualquer falha de
 * carregamento marca o comprovante como indisponível.
 */
export function ReceiptSection({ source, expenseTitle }: ReceiptSectionProps) {
  const [failed, setFailed] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [source]);

  if (!source || failed) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Comprovante</Text>
        <Text style={styles.unavailable} testID="receipt-unavailable">
          {UNAVAILABLE_MESSAGE}
        </Text>
      </View>
    );
  }

  const handleImageError = () => {
    setFailed(true);
    setModalOpen(false);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Comprovante</Text>
      <Pressable
        accessibilityLabel={`Comprovante da despesa ${expenseTitle}`}
        accessibilityRole="button"
        onPress={() => setModalOpen(true)}
        style={({ pressed }) => [
          styles.previewWrapper,
          pressed && styles.previewPressed,
        ]}
        testID="receipt-preview-pressable"
      >
        <Image
          accessibilityLabel={`Comprovante da despesa ${expenseTitle}`}
          onError={handleImageError}
          resizeMode="cover"
          source={source}
          style={styles.previewImage}
          testID="receipt-image"
        />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => setModalOpen(true)}
        style={({ pressed }) => [
          styles.fullscreenButton,
          pressed && styles.fullscreenButtonPressed,
        ]}
      >
        <Text style={styles.fullscreenButtonText}>
          Abrir comprovante em tela cheia
        </Text>
      </Pressable>
      {isModalOpen ? (
        <Modal
          animationType="fade"
          onRequestClose={() => setModalOpen(false)}
          testID="receipt-modal"
          visible
        >
          <View style={styles.modalBackdrop}>
            <Image
              onError={handleImageError}
              resizeMode="contain"
              source={source}
              style={styles.modalImage}
              testID="receipt-modal-image"
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => setModalOpen(false)}
              style={({ pressed }) => [
                styles.modalCloseButton,
                pressed && styles.modalCloseButtonPressed,
              ]}
              testID="receipt-modal-close"
            >
              <Text style={styles.modalCloseText}>Fechar comprovante</Text>
            </Pressable>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  unavailable: { color: colors.graphite, fontSize: 14 },
  previewWrapper: {
    backgroundColor: colors.mist,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  previewPressed: { opacity: 0.85 },
  previewImage: { height: 200, width: '100%' },
  fullscreenButton: {
    alignItems: 'center',
    borderColor: colors.approval,
    borderRadius: radius.control,
    borderWidth: 1,
    paddingVertical: space.md,
  },
  fullscreenButtonPressed: { backgroundColor: colors.mint },
  fullscreenButtonText: {
    color: colors.approvalDark,
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    backgroundColor: colors.ink,
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  modalImage: { flex: 1, width: '100%' },
  modalCloseButton: {
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderRadius: radius.control,
    marginTop: space.lg,
    paddingVertical: space.md,
  },
  modalCloseButtonPressed: { backgroundColor: colors.mist },
  modalCloseText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
});
