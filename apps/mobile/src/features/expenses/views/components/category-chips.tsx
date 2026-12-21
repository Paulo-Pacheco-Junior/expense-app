import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '@/core/theme/tokens';
import type { ExpenseCategory } from '@expenseapp/shared';
import { EXPENSE_CATEGORY_OPTIONS } from '../../models/expense-labels';

type CategoryChipsProps = {
  selected: string;
  onSelect: (category: ExpenseCategory) => void;
  disabled?: boolean;
};

/** Chips de categoria reutilizando `EXPENSE_CATEGORY_LABEL`. */
export function CategoryChips({
  selected,
  onSelect,
  disabled = false,
}: CategoryChipsProps) {
  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.row}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        testID="category-chips"
      >
        {EXPENSE_CATEGORY_OPTIONS.map((option) => {
          const isSelected = option.value === selected;

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected, disabled }}
              disabled={disabled}
              key={option.value}
              onPress={() => onSelect(option.value)}
              style={[styles.chip, isSelected && styles.chipSelected]}
              testID={`category-chip-${option.value}`}
            >
              <Text
                style={[styles.chipText, isSelected && styles.chipTextSelected]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Mesma ressalva do StatusFilterChips: sem flexGrow/flexShrink o
  // ScrollView horizontal corta os chips dentro da coluna do formulário.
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
