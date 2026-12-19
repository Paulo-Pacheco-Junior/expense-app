import { useLocalSearchParams } from 'expo-router';
import { ExpenseDetailScreen } from '@/features/expenses/views/ExpenseDetailScreen';

export default function ExpenseDetailRoute() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const rawId = params.id;
  const expenseId = Array.isArray(rawId) ? rawId[0] : rawId;

  return <ExpenseDetailScreen expenseId={expenseId} />;
}
