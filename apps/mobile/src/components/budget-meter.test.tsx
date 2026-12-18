import { render } from '@testing-library/react-native';
import { BudgetMeter } from './budget-meter';
import { colors, statusColors } from '@/core/theme/tokens';

/** `Intl.NumberFormat('pt-BR')` separa `R$` do valor com U+00A0; `\s` casa NBSP. */
const textMatcher = (expected: string) =>
  new RegExp(
    `^${expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')}$`,
  );

const normalize = (value: string) => value.replace(/\u00a0/g, ' ');

describe('BudgetMeter', () => {
  it('sem orçamento mensal: apenas o gasto, sem barra', async () => {
    const { getByText, queryByRole, queryByTestId } = await render(
      <BudgetMeter spentCents={8550} monthlyBudgetCents={null} />,
    );

    expect(queryByRole('progressbar')).toBeNull();
    expect(queryByTestId('budget-meter-fill')).toBeNull();
    expect(
      getByText(textMatcher('R$ 85,50 no mês · Sem orçamento mensal')),
    ).toBeOnTheScreen();
  });

  it.each([0, -1])(
    'orçamento %d: sem barra, sem percentual, apenas o gasto no mês',
    async (monthlyBudgetCents) => {
      const { getByText, queryByRole, queryByTestId } = await render(
        <BudgetMeter
          spentCents={5000}
          monthlyBudgetCents={monthlyBudgetCents}
        />,
      );

      expect(queryByRole('progressbar')).toBeNull();
      expect(queryByTestId('budget-meter-fill')).toBeNull();
      expect(getByText(textMatcher('R$ 50,00 no mês'))).toBeOnTheScreen();
    },
  );

  it('50% do orçamento: barra verde com now 50 e resumo com (50%)', async () => {
    const { getByRole, getByTestId, getByText } = await render(
      <BudgetMeter spentCents={5000} monthlyBudgetCents={10000} />,
    );

    const bar = getByRole('progressbar');
    expect(bar.props.accessibilityValue).toMatchObject({
      min: 0,
      max: 100,
      now: 50,
    });
    expect(normalize(bar.props.accessibilityValue.text)).toBe(
      'R$ 50,00 de R$ 100,00 (50%)',
    );
    expect(getByTestId('budget-meter-fill')).toHaveStyle({
      backgroundColor: colors.approval,
      width: '50%',
    });
    expect(
      getByText(textMatcher('R$ 50,00 de R$ 100,00 (50%)')),
    ).toBeOnTheScreen();
  });

  it('90% do orçamento: continua verde, sem coral', async () => {
    const { getByTestId } = await render(
      <BudgetMeter spentCents={9000} monthlyBudgetCents={10000} />,
    );

    expect(getByTestId('budget-meter-fill')).toHaveStyle({
      backgroundColor: colors.approval,
      width: '90%',
    });
    expect(getByTestId('budget-meter-fill')).not.toHaveStyle({
      backgroundColor: statusColors.rejected.indicator,
    });
  });

  it('100% exatos: largura 100, verde, sem over', async () => {
    const { getByRole, getByTestId, getByText } = await render(
      <BudgetMeter spentCents={10000} monthlyBudgetCents={10000} />,
    );

    expect(getByRole('progressbar').props.accessibilityValue).toMatchObject({
      min: 0,
      max: 100,
      now: 100,
    });
    expect(getByTestId('budget-meter-fill')).toHaveStyle({
      backgroundColor: colors.approval,
      width: '100%',
    });
    expect(
      getByText(textMatcher('R$ 100,00 de R$ 100,00 (100%)')),
    ).toBeOnTheScreen();
  });

  it('101%: preenchimento coral, largura 100 e resumo neutro', async () => {
    const { getByRole, getByTestId, getByText } = await render(
      <BudgetMeter spentCents={10100} monthlyBudgetCents={10000} />,
    );

    const bar = getByRole('progressbar');
    expect(bar.props.accessibilityValue).toMatchObject({
      min: 0,
      max: 100,
      now: 100,
    });
    expect(normalize(bar.props.accessibilityValue.text)).toBe(
      'R$ 101,00 de R$ 100,00 (101%)',
    );

    const fill = getByTestId('budget-meter-fill');
    expect(fill).toHaveStyle({
      backgroundColor: statusColors.rejected.indicator,
      width: '100%',
    });
    expect(fill).not.toHaveStyle({ backgroundColor: colors.approval });

    const summary = getByText(textMatcher('R$ 101,00 de R$ 100,00 (101%)'));
    expect(summary).toHaveStyle({ color: colors.graphite });
    expect(summary).not.toHaveStyle({
      color: statusColors.rejected.indicator,
    });
  });

  it('resumo formata centavos em BRL com tabular-nums', async () => {
    const { getByText } = await render(
      <BudgetMeter spentCents={8550} monthlyBudgetCents={100000} />,
    );

    const summary = getByText(textMatcher('R$ 85,50 de R$ 1.000,00 (9%)'));
    expect(summary).toBeOnTheScreen();
    expect(summary).toHaveStyle({ fontVariant: ['tabular-nums'] });
    expect(summary).toHaveStyle({ color: colors.graphite });
  });
});
