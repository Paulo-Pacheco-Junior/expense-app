import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ExpenseListItemDTO } from '@expenseapp/shared';
import { ExpenseStatusBadge } from '@/components/expense-status-badge';
import { formatDateFromIso } from '@/core/format/date';
import { formatBrlFromCents } from '@/core/format/money';
import { colors, radius, space } from '@/core/theme/tokens';
import { EXPENSE_STATUS_LABEL } from '../../models/expense-labels';

type ExpenseCardProps = {
  expense: ExpenseListItemDTO;
  onPress: () => void;
};

export function ExpenseCard({ expense, onPress }: ExpenseCardProps) {
  return (
    <Pressable
      accessibilityLabel={`${expense.title}, ${formatBrlFromCents(expense.amountCents)}, ${EXPENSE_STATUS_LABEL[expense.status]}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      testID={`expense-card-${expense.id}`}
    >
      <View style={styles.cardTop}>
        <Text numberOfLines={2} style={styles.title}>
          {expense.title}
        </Text>
        <ExpenseStatusBadge status={expense.status} />
      </View>
      <Text style={styles.amount}>
        {formatBrlFromCents(expense.amountCents)}
      </Text>
      <Text numberOfLines={1} style={styles.meta}>
        {expense.costCenter.name} · {formatDateFromIso(expense.expenseDate)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radius.card,
    borderWidth: 1,
    gap: space.sm,
    marginBottom: space.md,
    padding: space.lg,
  },
  cardPressed: { backgroundColor: colors.mintSoft },
  cardTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'space-between',
  },
  title: {
    color: colors.ink,
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  amount: {
    color: colors.ink,
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  meta: { color: colors.graphite, fontSize: 13 },
});
