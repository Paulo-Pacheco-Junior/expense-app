import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, space } from '@/core/theme/tokens';

const WORDMARK_SIZE = 28;
const MARK_SIZE = 32;
// ~-0.03em do wordmark (28)
const WORDMARK_LETTER_SPACING = -0.84;

export function BrandLockup() {
  return (
    <View accessible accessibilityLabel="expenseapp" style={styles.lockup}>
      <Image
        source={require('../../assets/images/brand-mark.png')}
        style={styles.mark}
      />
      <Text style={styles.wordmark}>
        <Text style={styles.expense}>expense</Text>
        <Text style={styles.app}>app</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space.sm,
  },
  mark: { height: MARK_SIZE, width: MARK_SIZE },
  wordmark: {
    color: colors.ink,
    fontSize: WORDMARK_SIZE,
    letterSpacing: WORDMARK_LETTER_SPACING,
  },
  expense: { fontWeight: '700' },
  app: { fontWeight: '500', opacity: 0.62 },
});
