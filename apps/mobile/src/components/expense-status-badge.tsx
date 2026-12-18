import { StyleSheet, Text, View } from 'react-native';
import type { ExpenseStatus } from '@expenseapp/shared';
import { radius, space, statusColors } from '@/core/theme/tokens';

type ExpenseStatusBadgeProps = {
  status: ExpenseStatus;
  testID?: string;
};

type StatusMeta = {
  label: string;
  bg: string;
  fg: string;
};

const STATUS_META: Record<ExpenseStatus, StatusMeta> = {
  PENDING: {
    label: 'Pendente',
    bg: statusColors.pending.bg,
    fg: statusColors.pending.fg,
  },
  APPROVED: {
    label: 'Aprovada',
    bg: statusColors.approved.bg,
    fg: statusColors.approved.fg,
  },
  REJECTED: {
    label: 'Rejeitada',
    bg: statusColors.rejected.bg,
    fg: statusColors.rejected.fg,
  },
  PAID: {
    label: 'Paga',
    bg: statusColors.paid.bg,
    fg: statusColors.paid.fg,
  },
};

export function ExpenseStatusBadge({
  status,
  testID,
}: ExpenseStatusBadgeProps) {
  const meta = STATUS_META[status];

  return (
    <View
      accessible
      accessibilityLabel={meta.label}
      accessibilityRole="text"
      style={[styles.pill, { backgroundColor: meta.bg }]}
      testID={testID ?? `expense-status-badge-${status}`}
    >
      <Text style={[styles.label, { color: meta.fg }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
});
