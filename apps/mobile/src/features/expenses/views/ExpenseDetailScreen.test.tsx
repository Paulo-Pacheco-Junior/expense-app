import { fireEvent, render } from '@testing-library/react-native';
import { buildAuditLog, buildExpenseDetail } from '../testing/fixtures';
import { useExpenseDetailViewModel } from '../viewModels/useExpenseDetailViewModel';
import { ExpenseDetailScreen } from './ExpenseDetailScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: mockCanGoBack,
  }),
}));

jest.mock('../viewModels/useExpenseDetailViewModel', () => ({
  useExpenseDetailViewModel: jest.fn(),
}));

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockUseViewModel = jest.mocked(useExpenseDetailViewModel);

beforeEach(() => {
  mockCanGoBack.mockReturnValue(true);
});

const EXPENSE_ID = '11111111-1111-4111-8111-111111111111';

type DetailViewModel = ReturnType<typeof useExpenseDetailViewModel>;

function mockViewModel(overrides: Partial<DetailViewModel> = {}) {
  const viewModel: DetailViewModel = {
    status: 'success',
    detail: buildExpenseDetail(),
    errorMessage: null,
    retry: jest.fn(),
    receiptSource: {
      uri: `http://localhost:3333/api/v1/expenses/${EXPENSE_ID}/receipt`,
      headers: { Authorization: 'Bearer token' },
    },
    ...overrides,
  };

  mockUseViewModel.mockReturnValue(viewModel);
  return viewModel;
}

describe('ExpenseDetailScreen', () => {
  it('mostra o carregamento enquanto busca a despesa', async () => {
    mockViewModel({ status: 'loading', detail: null, receiptSource: null });

    const { getByText, queryByRole } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(getByText('Carregando despesa...')).toBeOnTheScreen();
    expect(queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  });

  it('mostra a mensagem de erro com retry e voltar', async () => {
    const viewModel = mockViewModel({
      status: 'error',
      detail: null,
      receiptSource: null,
      errorMessage:
        'Falha de conexão. Verifique sua internet e tente novamente.',
    });

    const { getByRole, getByText } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(
      getByText('Falha de conexão. Verifique sua internet e tente novamente.'),
    ).toBeOnTheScreen();

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));
    expect(viewModel.retry).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByRole('button', { name: 'Voltar' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('volta ao carregamento durante o retry do detalhe', async () => {
    mockViewModel({
      status: 'error',
      detail: null,
      receiptSource: null,
      errorMessage:
        'Falha de conexão. Verifique sua internet e tente novamente.',
    });

    const { getByRole, getByText, queryByRole, rerender } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));

    // Estado da ViewModel durante o retry: o status volta a loading e a
    // tela de carregamento substitui o erro, sem botão para toque duplo.
    mockViewModel({
      status: 'loading',
      detail: null,
      receiptSource: null,
      errorMessage: null,
    });
    await rerender(<ExpenseDetailScreen expenseId={EXPENSE_ID} />);

    expect(getByText('Carregando despesa...')).toBeOnTheScreen();
    expect(queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  });

  it('substitui o histórico quando não é possível voltar', async () => {
    mockCanGoBack.mockReturnValue(false);
    mockViewModel({ status: 'invalid', detail: null, receiptSource: null });

    const { getByRole } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    await fireEvent.press(getByRole('button', { name: 'Voltar' }));

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('mostra mensagem de não encontrada sem retry', async () => {
    mockViewModel({
      status: 'not-found',
      detail: null,
      receiptSource: null,
      errorMessage: 'Despesa não encontrada ou você não tem acesso a ela.',
    });

    const { getByText, queryByRole } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(
      getByText('Despesa não encontrada ou você não tem acesso a ela.'),
    ).toBeOnTheScreen();
    expect(queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  });

  it('mostra mensagem de id inválido', async () => {
    mockViewModel({ status: 'invalid', detail: null, receiptSource: null });

    const { getByText } = await render(
      <ExpenseDetailScreen expenseId="não-uuid" />,
    );

    expect(getByText('Despesa inválida.')).toBeOnTheScreen();
  });

  it('renderiza os campos do detalhe e a badge de status', async () => {
    const viewModel = mockViewModel({
      detail: buildExpenseDetail({
        description: 'Reunião de alinhamento com o cliente.',
      }),
    });

    const { getByTestId, getByText } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(getByText('Almoço com cliente')).toBeOnTheScreen();
    expect(getByText('R$ 85,50')).toBeOnTheScreen();
    expect(getByTestId('expense-status-badge-PENDING')).toBeOnTheScreen();
    expect(getByText('Alimentação')).toBeOnTheScreen();
    expect(getByText('Comercial (COM)')).toBeOnTheScreen();
    expect(getByText('Ana Silva · ana@jrsistemas.com.br')).toBeOnTheScreen();
    expect(
      getByText('Reunião de alinhamento com o cliente.'),
    ).toBeOnTheScreen();
    expect(
      getByTestId(`audit-log-${viewModel.detail?.auditLogs[0]?.id}`),
    ).toBeOnTheScreen();
  });

  it('destaca o motivo da rejeição apenas quando aplicável', async () => {
    mockViewModel({
      detail: buildExpenseDetail({
        status: 'REJECTED',
        rejectionReason: 'Falta de nota fiscal anexada.',
      }),
    });

    const rejected = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(rejected.getByText('Motivo da rejeição')).toBeOnTheScreen();
    expect(
      rejected.getByText('Falta de nota fiscal anexada.'),
    ).toBeOnTheScreen();

    mockViewModel({
      detail: buildExpenseDetail({
        status: 'REJECTED',
        rejectionReason: null,
      }),
    });

    const withoutReason = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(withoutReason.queryByText('Motivo da rejeição')).toBeNull();

    mockViewModel({
      detail: buildExpenseDetail({ status: 'APPROVED' }),
    });

    const approved = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(approved.queryByText('Motivo da rejeição')).toBeNull();
  });

  it('renderiza a linha do tempo completa com fallback de ator', async () => {
    const createdLog = buildAuditLog();
    const approvedLog = buildAuditLog({
      id: '88888888-8888-4888-8888-888888888888',
      action: 'APPROVED',
      fromStatus: 'PENDING',
      toStatus: 'APPROVED',
      note: 'Aprovado dentro do orçamento.',
      createdAt: '2026-12-12T15:00:00.000Z',
    });
    const paidLog = buildAuditLog({
      id: '99999999-9999-4999-8999-999999999999',
      action: 'PAID',
      fromStatus: 'APPROVED',
      toStatus: 'PAID',
      actor: undefined,
      createdAt: '2026-12-13T16:00:00.000Z',
    });

    mockViewModel({
      detail: buildExpenseDetail({
        auditLogs: [createdLog, approvedLog, paidLog],
      }),
    });

    const { getByTestId, getByText } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(getByTestId(`audit-log-${createdLog.id}`)).toBeOnTheScreen();
    expect(getByTestId(`audit-log-${approvedLog.id}`)).toBeOnTheScreen();
    expect(getByTestId(`audit-log-${paidLog.id}`)).toBeOnTheScreen();

    expect(getByText('Despesa criada')).toBeOnTheScreen();
    expect(getByText('Despesa aprovada')).toBeOnTheScreen();
    expect(getByText('Despesa marcada como paga')).toBeOnTheScreen();

    expect(getByText('Pendente → Aprovada')).toBeOnTheScreen();
    expect(getByText('Aprovada → Paga')).toBeOnTheScreen();

    expect(getByText('Aprovado dentro do orçamento.')).toBeOnTheScreen();
    expect(getByText(/Usuário indisponível/)).toBeOnTheScreen();
  });

  it('abre e fecha o comprovante em tela cheia', async () => {
    mockViewModel();

    const { getByRole, getByTestId, queryByText } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(queryByText('Fechar comprovante')).toBeNull();

    await fireEvent.press(
      getByRole('button', { name: 'Abrir comprovante em tela cheia' }),
    );

    expect(queryByText('Fechar comprovante')).not.toBeNull();
    expect(getByTestId('receipt-modal')).toBeOnTheScreen();

    await fireEvent.press(getByRole('button', { name: 'Fechar comprovante' }));

    expect(queryByText('Fechar comprovante')).toBeNull();
  });

  it('mostra comprovante indisponível quando a imagem falha', async () => {
    mockViewModel();

    const { getByTestId, getByText, queryByRole } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    await fireEvent(getByTestId('receipt-image'), 'error');

    expect(getByText('Comprovante indisponível.')).toBeOnTheScreen();
    expect(
      queryByRole('button', { name: 'Abrir comprovante em tela cheia' }),
    ).toBeNull();
  });

  it('mostra comprovante indisponível sem fonte autenticada', async () => {
    mockViewModel({ receiptSource: null });

    const { getByTestId, getByText, queryByRole } = await render(
      <ExpenseDetailScreen expenseId={EXPENSE_ID} />,
    );

    expect(getByTestId('receipt-unavailable')).toBeOnTheScreen();
    expect(getByText('Comprovante indisponível.')).toBeOnTheScreen();
    expect(
      queryByRole('button', { name: 'Abrir comprovante em tela cheia' }),
    ).toBeNull();
  });
});
