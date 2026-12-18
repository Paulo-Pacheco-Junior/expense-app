import { render } from '@testing-library/react-native';
import type { ExpenseStatus } from '@expenseapp/shared';
import { ExpenseStatusBadge } from './expense-status-badge';
import { statusColors } from '@/core/theme/tokens';

type BadgeCase = {
  status: ExpenseStatus;
  label: string;
  bg: string;
  fg: string;
};

const CASES: BadgeCase[] = [
  {
    status: 'PENDING',
    label: 'Pendente',
    bg: statusColors.pending.bg,
    fg: statusColors.pending.fg,
  },
  {
    status: 'APPROVED',
    label: 'Aprovada',
    bg: statusColors.approved.bg,
    fg: statusColors.approved.fg,
  },
  {
    status: 'REJECTED',
    label: 'Rejeitada',
    bg: statusColors.rejected.bg,
    fg: statusColors.rejected.fg,
  },
  {
    status: 'PAID',
    label: 'Paga',
    bg: statusColors.paid.bg,
    fg: statusColors.paid.fg,
  },
];

describe('ExpenseStatusBadge', () => {
  it.each(CASES.map((testCase) => [testCase.status, testCase] as const))(
    'renderiza %s com label e cores dos tokens',
    async (_status, testCase) => {
      const { getByTestId, getByText } = await render(
        <ExpenseStatusBadge status={testCase.status} />,
      );

      expect(getByText(testCase.label)).toBeOnTheScreen();
      expect(
        getByTestId(`expense-status-badge-${testCase.status}`),
      ).toBeOnTheScreen();
      expect(
        getByTestId(`expense-status-badge-${testCase.status}`),
      ).toHaveStyle({
        backgroundColor: testCase.bg,
      });
      expect(getByText(testCase.label)).toHaveStyle({ color: testCase.fg });
    },
  );

  it.each(CASES.map((testCase) => [testCase.status, testCase] as const))(
    '%s não usa a paleta de outro status',
    async (status, testCase) => {
      const { getByTestId, getByText } = await render(
        <ExpenseStatusBadge status={status} />,
      );
      const pill = getByTestId(`expense-status-badge-${status}`);
      const label = getByText(testCase.label);

      for (const other of CASES) {
        if (other.status === status) {
          continue;
        }
        expect(pill).not.toHaveStyle({ backgroundColor: other.bg });
        expect(label).not.toHaveStyle({ color: other.fg });
      }
    },
  );

  it('mantém o texto do label presente em todos os status', async () => {
    for (const testCase of CASES) {
      const { getByText } = await render(
        <ExpenseStatusBadge status={testCase.status} />,
      );
      expect(getByText(testCase.label)).toBeOnTheScreen();
    }
  });

  it('aceita testID customizado', async () => {
    const { getByTestId, queryByTestId } = await render(
      <ExpenseStatusBadge status="PENDING" testID="badge-lista" />,
    );

    expect(getByTestId('badge-lista')).toBeOnTheScreen();
    expect(queryByTestId('expense-status-badge-PENDING')).toBeNull();
  });
});
