import { StyleSheet, Text, View } from 'react-native';
import type { ExpenseDetailDTO } from '@expenseapp/shared';
import { ExpenseStatusBadge } from '@/components/expense-status-badge';
import { formatDateFromIso, formatDateTimeFromIso } from '@/core/format/date';
import { formatBrlFromCents } from '@/core/format/money';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';
import { EXPENSE_CATEGORY_LABEL } from '../../models/expense-labels';

type ExpenseDetailContentProps = {
  detail: ExpenseDetailDTO;
};

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

/** Conteúdo somente leitura do detalhe: cabeçalho, motivo e campos. */
export function ExpenseDetailContent({ detail }: ExpenseDetailContentProps) {
  const description = detail.description?.trim() || null;

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{detail.title}</Text>
          <Text style={styles.amount}>
            {formatBrlFromCents(detail.amountCents)}
          </Text>
        </View>
        <ExpenseStatusBadge status={detail.status} />
      </View>

      {detail.status === 'REJECTED' && detail.rejectionReason ? (
        <View
          style={[
            styles.rejectionCard,
            { backgroundColor: statusColors.rejected.bg },
          ]}
          testID="rejection-reason-card"
        >
          <Text
            style={[styles.rejectionTitle, { color: statusColors.rejected.fg }]}
          >
            Motivo da rejeição
          </Text>
          <Text
            style={[styles.rejectionText, { color: statusColors.rejected.fg }]}
          >
            {detail.rejectionReason}
          </Text>
        </View>
      ) : null}

      <DetailField
        label="Categoria"
        value={EXPENSE_CATEGORY_LABEL[detail.category]}
      />
      <DetailField
        label="Data da despesa"
        value={formatDateFromIso(detail.expenseDate)}
      />
      <DetailField
        label="Centro de custo"
        value={`${detail.costCenter.name} (${detail.costCenter.code})`}
      />
      <DetailField
        label="Colaborador"
        value={`${detail.user.name} · ${detail.user.email}`}
      />
      <DetailField
        label="Lançada em"
        value={formatDateTimeFromIso(detail.createdAt)}
      />
      {description ? (
        <DetailField label="Descrição" value={description} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg },
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space.md,
    justifyContent: 'space-between',
  },
  headerText: { flex: 1, gap: space.xs },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  amount: {
    color: colors.ink,
    fontSize: 26,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  rejectionCard: {
    borderRadius: radius.card,
    gap: space.sm,
    padding: space.lg,
  },
  rejectionTitle: { fontSize: 14, fontWeight: '700' },
  rejectionText: { fontSize: 15, lineHeight: 21 },
  field: { gap: space.xs },
  fieldLabel: { color: colors.graphite, fontSize: 12, fontWeight: '600' },
  fieldValue: { color: colors.ink, fontSize: 15 },
});
