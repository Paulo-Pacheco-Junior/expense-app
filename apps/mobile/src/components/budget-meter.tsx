import { StyleSheet, Text, View } from 'react-native';
import { formatBrlFromCents } from '@/core/format/money';
import { colors, radius, space, statusColors } from '@/core/theme/tokens';

type BudgetMeterProps = {
  spentCents: number;
  monthlyBudgetCents: number | null;
};

export function BudgetMeter({
  spentCents,
  monthlyBudgetCents,
}: BudgetMeterProps) {
  const spent = formatBrlFromCents(spentCents);

  if (monthlyBudgetCents === null) {
    return (
      <View style={styles.container}>
        <Text
          style={styles.summary}
        >{`${spent} no mês · Sem orçamento mensal`}</Text>
      </View>
    );
  }

  if (monthlyBudgetCents <= 0) {
    return (
      <View style={styles.container}>
        <Text style={styles.summary}>{`${spent} no mês`}</Text>
      </View>
    );
  }

  const budget = formatBrlFromCents(monthlyBudgetCents);
  const percent = Math.round((spentCents / monthlyBudgetCents) * 100);
  const width = Math.min(percent, 100);
  const over = spentCents > monthlyBudgetCents;
  const summary = `${spent} de ${budget} (${percent}%)`;
  const fillColor = over ? statusColors.rejected.indicator : colors.approval;

  return (
    <View style={styles.container}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: width, text: summary }}
        style={styles.track}
      >
        <View
          style={[
            styles.fill,
            { backgroundColor: fillColor, width: `${width}%` },
          ]}
          testID="budget-meter-fill"
        />
      </View>
      <Text style={styles.summary}>{summary}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: space.sm,
  },
  summary: {
    color: colors.graphite,
    fontVariant: ['tabular-nums'],
  },
  track: {
    backgroundColor: colors.mist,
    borderRadius: radius.pill,
    height: space.sm,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
});
