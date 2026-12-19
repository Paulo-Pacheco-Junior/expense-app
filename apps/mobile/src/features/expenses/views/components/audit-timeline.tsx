import { StyleSheet, Text, View } from 'react-native';
import type { AuditLogDTO } from '@expenseapp/shared';
import { formatDateTimeFromIso } from '@/core/format/date';
import { colors, radius, space } from '@/core/theme/tokens';
import {
  AUDIT_ACTION_LABEL,
  EXPENSE_STATUS_LABEL,
} from '../../models/expense-labels';

type AuditTimelineProps = {
  logs: ReadonlyArray<AuditLogDTO>;
};

const UNAVAILABLE_ACTOR = 'Usuário indisponível';

function transitionLabel(log: AuditLogDTO): string {
  if (log.fromStatus === null) {
    return EXPENSE_STATUS_LABEL[log.toStatus];
  }
  return `${EXPENSE_STATUS_LABEL[log.fromStatus]} → ${EXPENSE_STATUS_LABEL[log.toStatus]}`;
}

/**
 * Linha do tempo de auditoria. Os logs chegam ordenados por
 * `createdAt asc` e são renderizados na ordem recebida.
 */
export function AuditTimeline({ logs }: AuditTimelineProps) {
  return (
    <View style={styles.timeline}>
      {logs.map((log, index) => (
        <View key={log.id} style={styles.entry} testID={`audit-log-${log.id}`}>
          <View style={styles.dotColumn}>
            <View style={styles.dot} />
            {index < logs.length - 1 ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.entryContent}>
            <Text style={styles.action}>{AUDIT_ACTION_LABEL[log.action]}</Text>
            <Text style={styles.meta}>
              {formatDateTimeFromIso(log.createdAt)} ·{' '}
              {log.actor?.name ?? UNAVAILABLE_ACTOR}
            </Text>
            <Text style={styles.transition}>{transitionLabel(log)}</Text>
            {log.note ? <Text style={styles.note}>{log.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  timeline: { gap: space.xs },
  entry: { flexDirection: 'row', gap: space.md },
  dotColumn: { alignItems: 'center' },
  dot: {
    backgroundColor: colors.approval,
    borderColor: colors.mint,
    borderRadius: radius.pill,
    borderWidth: 2,
    height: 12,
    width: 12,
  },
  line: {
    backgroundColor: colors.line,
    flex: 1,
    marginTop: space.xs,
    width: 2,
  },
  entryContent: {
    flex: 1,
    gap: space.xs,
    paddingBottom: space.md,
  },
  action: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  meta: { color: colors.graphite, fontSize: 12 },
  transition: { color: colors.approvalDark, fontSize: 12, fontWeight: '600' },
  note: {
    backgroundColor: colors.mist,
    borderRadius: radius.control,
    color: colors.graphite,
    fontSize: 13,
    padding: space.sm,
  },
});
