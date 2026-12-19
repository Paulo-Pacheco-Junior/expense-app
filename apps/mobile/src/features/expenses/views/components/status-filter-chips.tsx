import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '@/core/theme/tokens';
import {
  EXPENSE_STATUS_FILTERS,
  type ExpenseStatusFilter,
} from '../../models/expense-labels';

type StatusFilterChipsProps = {
  selected: ExpenseStatusFilter;
  onSelect: (status: ExpenseStatusFilter) => void;
};

export function StatusFilterChips({
  selected,
  onSelect,
}: StatusFilterChipsProps) {
  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.row}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        testID="status-filter-chips"
      >
        {EXPENSE_STATUS_FILTERS.map((filter) => {
          const isSelected = filter.value === selected;

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              key={filter.value}
              onPress={() => onSelect(filter.value)}
              style={[styles.chip, isSelected && styles.chipSelected]}
              testID={`status-filter-${filter.value}`}
            >
              <Text
                style={[styles.chipText, isSelected && styles.chipTextSelected]}
              >
                {filter.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // O ScrollView horizontal nasce com flexGrow/flexShrink 1. Na coluna da
  // lista isso corta a metade de baixo dos chips e, no toque, estica a faixa.
  container: { flexGrow: 0, flexShrink: 0 },
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: {
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.xs,
  },
  chip: {
    alignSelf: 'flex-start',
    borderColor: colors.line,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { color: colors.graphite, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: colors.paper },
});
