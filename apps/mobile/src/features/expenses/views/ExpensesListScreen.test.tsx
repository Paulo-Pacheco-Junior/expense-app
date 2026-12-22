import { act, fireEvent, render } from '@testing-library/react-native';
import { useExpensesListViewModel } from '../viewModels/useExpensesListViewModel';
import type { ExpenseStatusFilter } from '../models/expense-labels';
import { authUserFixture, buildExpenseListItem } from '../testing/fixtures';
import { ExpensesListScreen } from './ExpensesListScreen';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
}));

jest.mock('../viewModels/useExpensesListViewModel', () => ({
  useExpensesListViewModel: jest.fn(),
}));

const mockPush = jest.fn();
const mockUseViewModel = jest.mocked(useExpensesListViewModel);

const listItem = buildExpenseListItem();

type ListViewModel = ReturnType<typeof useExpensesListViewModel>;

function mockViewModel(overrides: Partial<ListViewModel> = {}) {
  const viewModel: ListViewModel = {
    user: authUserFixture,
    signOut: jest.fn(async () => undefined),
    statusFilter: 'ALL' as ExpenseStatusFilter,
    selectStatus: jest.fn(),
    expenses: [listItem],
    total: 1,
    isInitialLoading: false,
    isInitialError: false,
    errorMessage: null,
    retry: jest.fn(),
    isRefreshing: false,
    refresh: jest.fn(),
    isFetchingNextPage: false,
    hasNextPage: false,
    loadMore: jest.fn(),
    nextPageError: null,
    refreshError: null,
    offlineInfoMessage: null,
    offlineErrorMessage: null,
    offlineFailures: [],
    canSyncOfflinePending: false,
    syncOfflinePending: jest.fn(),
    retryOfflineItem: jest.fn(),
    discardOfflineItem: jest.fn(),
    ...overrides,
  };

  mockUseViewModel.mockReturnValue(viewModel);
  return viewModel;
}

describe('ExpensesListScreen', () => {
  it('renderiza a saudação, o botão de sair e os cards com valor e badge', async () => {
    mockViewModel();

    const { getByRole, getByTestId, getByText } = await render(
      <ExpensesListScreen />,
    );

    expect(getByText('Olá, Ana Silva!')).toBeOnTheScreen();
    expect(getByText('Despesas')).toBeOnTheScreen();
    expect(getByRole('button', { name: 'Sair da conta' })).toBeOnTheScreen();
    expect(getByText(listItem.title)).toBeOnTheScreen();
    expect(getByText('R$ 85,50')).toBeOnTheScreen();
    expect(getByTestId('expense-status-badge-PENDING')).toBeOnTheScreen();
    expect(getByTestId(`expense-card-${listItem.id}`)).toBeOnTheScreen();
  });

  it('sai da conta ao pressionar o botão de sair', async () => {
    const viewModel = mockViewModel();

    const { getByRole } = await render(<ExpensesListScreen />);

    await fireEvent.press(getByRole('button', { name: 'Sair da conta' }));

    expect(viewModel.signOut).toHaveBeenCalledTimes(1);
  });

  it('não renderiza nada sem usuário autenticado', async () => {
    mockViewModel({ user: null });

    const { queryByRole } = await render(<ExpensesListScreen />);

    expect(queryByRole('button', { name: 'Sair da conta' })).toBeNull();
  });

  it('seleciona o filtro de status ao pressionar um chip', async () => {
    const viewModel = mockViewModel();

    const { getByTestId } = await render(<ExpensesListScreen />);

    const chip = getByTestId('status-filter-REJECTED');
    expect(chip.props.accessibilityState).toEqual({ selected: false });

    await fireEvent.press(chip);

    expect(viewModel.selectStatus).toHaveBeenCalledWith('REJECTED');
  });

  it('marca o chip do filtro atual como selecionado', async () => {
    mockViewModel({ statusFilter: 'REJECTED' });

    const { getByTestId } = await render(<ExpensesListScreen />);

    expect(
      getByTestId('status-filter-REJECTED').props.accessibilityState,
    ).toEqual({ selected: true });
    expect(getByTestId('status-filter-ALL').props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it('navega para o detalhe ao pressionar um card', async () => {
    mockViewModel();

    const { getByTestId } = await render(<ExpensesListScreen />);

    await fireEvent.press(getByTestId(`expense-card-${listItem.id}`));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/expenses/[id]',
      params: { id: listItem.id },
    });
  });

  it('navega para o formulário ao pressionar Nova despesa', async () => {
    mockViewModel();

    const { getByRole } = await render(<ExpensesListScreen />);

    await fireEvent.press(getByRole('button', { name: 'Nova despesa' }));

    expect(mockPush).toHaveBeenCalledWith({ pathname: '/expenses/new' });
  });

  it('dispara o pull-to-refresh pela FlatList', async () => {
    const viewModel = mockViewModel();

    const { getByTestId } = await render(<ExpensesListScreen />);

    const list = getByTestId('expenses-list');
    await act(async () => {
      list.props.onRefresh?.();
    });

    expect(viewModel.refresh).toHaveBeenCalledTimes(1);
  });

  it('mostra o carregamento inicial sem sugerir lista vazia', async () => {
    mockViewModel({ expenses: [], isInitialLoading: true });

    const { getByText, queryByTestId, queryByText } = await render(
      <ExpensesListScreen />,
    );

    expect(getByText('Carregando despesas...')).toBeOnTheScreen();
    expect(queryByTestId('expenses-list')).toBeNull();
    expect(queryByText('Você ainda não tem despesas registradas.')).toBeNull();
  });

  it('mostra a mensagem de erro inicial e repete a tentativa', async () => {
    const viewModel = mockViewModel({
      expenses: [],
      isInitialError: true,
      errorMessage: 'Não foi possível carregar as despesas. Tente novamente.',
    });

    const { getByRole, getByText } = await render(<ExpensesListScreen />);

    expect(
      getByText('Não foi possível carregar as despesas. Tente novamente.'),
    ).toBeOnTheScreen();

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));

    expect(viewModel.retry).toHaveBeenCalledTimes(1);
  });

  it('mostra a mensagem de lista vazia adequada ao filtro', async () => {
    mockViewModel({ expenses: [] });

    const { getByText } = await render(<ExpensesListScreen />);

    expect(
      getByText('Você ainda não tem despesas registradas.'),
    ).toBeOnTheScreen();

    mockViewModel({ expenses: [], statusFilter: 'PENDING' });

    const filtered = await render(<ExpensesListScreen />);

    expect(
      filtered.getByText('Nenhuma despesa encontrada para este filtro.'),
    ).toBeOnTheScreen();
  });

  it('mostra o rodapé de carregamento ao buscar a próxima página', async () => {
    mockViewModel({ isFetchingNextPage: true });

    const { getByText } = await render(<ExpensesListScreen />);

    expect(getByText('Carregando mais...')).toBeOnTheScreen();
  });

  it('mostra erro de próxima página com retry que chama loadMore', async () => {
    const viewModel = mockViewModel({
      nextPageError: 'Falha ao carregar a página 2.',
    });

    const { getByRole, getByText } = await render(<ExpensesListScreen />);

    // O texto vem do ViewModel, não de um literal fixo da view.
    expect(getByText('Falha ao carregar a página 2.')).toBeOnTheScreen();

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));

    expect(viewModel.loadMore).toHaveBeenCalledTimes(1);
  });

  it('mostra banner de erro de refresh com retry que repete o refresh', async () => {
    const viewModel = mockViewModel({
      refreshError: 'Não foi possível atualizar as despesas. Tente novamente.',
    });

    const { getByRole, getByTestId, getByText, queryByText } = await render(
      <ExpensesListScreen />,
    );

    expect(getByTestId('refresh-error-banner')).toBeOnTheScreen();
    expect(
      getByText('Não foi possível atualizar as despesas. Tente novamente.'),
    ).toBeOnTheScreen();

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));

    expect(viewModel.refresh).toHaveBeenCalledTimes(1);
    expect(viewModel.loadMore).not.toHaveBeenCalled();
    // Falha de refresh não vira rodapé de "carregar mais".
    expect(queryByText('Carregando mais...')).toBeNull();
  });

  it('volta ao carregamento durante o retry do erro inicial', async () => {
    mockViewModel({
      expenses: [],
      isInitialError: true,
      errorMessage: 'Não foi possível carregar as despesas. Tente novamente.',
    });

    const { getByRole, getByText, queryByRole, rerender } = await render(
      <ExpensesListScreen />,
    );

    await fireEvent.press(getByRole('button', { name: 'Tentar novamente' }));

    // Estado da ViewModel durante o retry: o status volta a pending e
    // a tela de loading substitui o erro, sem botão para toque duplo.
    mockViewModel({
      expenses: [],
      isInitialLoading: true,
      isInitialError: false,
      errorMessage: null,
    });
    await rerender(<ExpensesListScreen />);

    expect(getByText('Carregando despesas...')).toBeOnTheScreen();
    expect(queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
  });

  it('mostra o banner de sincronização mesmo durante o carregamento inicial', async () => {
    mockViewModel({
      expenses: [],
      isInitialLoading: true,
      offlineInfoMessage: 'Sem conexão · 2 despesas aguardando sincronização',
    });

    const { getByTestId, getByText } = await render(<ExpensesListScreen />);

    expect(getByTestId('offline-sync-banner')).toBeOnTheScreen();
    expect(
      getByText('Sem conexão · 2 despesas aguardando sincronização'),
    ).toBeOnTheScreen();
  });

  it('mostra o banner de sincronização e o de falha da fila', async () => {
    mockViewModel({
      offlineInfoMessage: 'Sincronizando 1 despesa...',
      offlineErrorMessage: 'Centro de custo não encontrado ou inativo.',
    });

    const { getByTestId, getByText } = await render(<ExpensesListScreen />);

    expect(getByText('Sincronizando 1 despesa...')).toBeOnTheScreen();
    expect(getByTestId('offline-sync-error-banner')).toBeOnTheScreen();
    expect(
      getByText('Centro de custo não encontrado ou inativo.'),
    ).toBeOnTheScreen();
  });

  it('tenta de novo e descarta a despesa que falhou na sincronização', async () => {
    const failureId = '99999999-9999-4999-8999-999999999999';
    const viewModel = mockViewModel({
      offlineErrorMessage: 'Não foi possível sincronizar a despesa.',
      offlineFailures: [{ id: failureId, lastError: 'Título inválido' }],
    });

    const { getByTestId, getByText } = await render(<ExpensesListScreen />);

    expect(getByText('Título inválido')).toBeOnTheScreen();

    await fireEvent.press(getByTestId(`offline-sync-retry-${failureId}`));
    expect(viewModel.retryOfflineItem).toHaveBeenCalledTimes(1);
    expect(viewModel.retryOfflineItem).toHaveBeenCalledWith(failureId);

    await fireEvent.press(getByTestId(`offline-sync-discard-${failureId}`));
    expect(viewModel.discardOfflineItem).toHaveBeenCalledTimes(1);
    expect(viewModel.discardOfflineItem).toHaveBeenCalledWith(failureId);
  });

  it('conflito de idempotência orienta descarte, sem retry cego', async () => {
    const failureId = '88888888-8888-4888-8888-888888888888';
    const viewModel = mockViewModel({
      offlineErrorMessage: 'Não foi possível sincronizar a despesa.',
      offlineFailures: [
        {
          id: failureId,
          lastError:
            'Não foi possível sincronizar esta despesa (conflito de envio). Descarte e crie a despesa novamente.',
          idempotencyConflict: true,
        },
      ],
    });

    const { getByTestId, getByText, queryByTestId } = await render(
      <ExpensesListScreen />,
    );

    expect(
      getByText(
        'Não foi possível sincronizar esta despesa (conflito de envio). Descarte e crie a despesa novamente.',
      ),
    ).toBeOnTheScreen();
    expect(queryByTestId(`offline-sync-retry-${failureId}`)).toBeNull();

    await fireEvent.press(getByTestId(`offline-sync-discard-${failureId}`));
    expect(viewModel.discardOfflineItem).toHaveBeenCalledWith(failureId);
    expect(viewModel.retryOfflineItem).not.toHaveBeenCalled();
  });

  it('mostra despesas aguardando sincronização com a rede de volta', async () => {
    mockViewModel({
      offlineInfoMessage: '1 despesa aguardando sincronização',
    });

    const { getByText, queryByTestId } = await render(<ExpensesListScreen />);

    expect(getByText('1 despesa aguardando sincronização')).toBeOnTheScreen();
    expect(queryByTestId('offline-sync-error-banner')).toBeNull();
    // Sem pendências acionáveis, não há botão manual de sincronização.
    expect(queryByTestId('offline-sync-pending-button')).toBeNull();
  });

  it('oferece sincronização manual para pendências com a rede de volta', async () => {
    const viewModel = mockViewModel({
      offlineInfoMessage: '1 despesa aguardando sincronização',
      canSyncOfflinePending: true,
    });

    const { getByTestId, getByText } = await render(<ExpensesListScreen />);

    expect(getByText('1 despesa aguardando sincronização')).toBeOnTheScreen();

    await fireEvent.press(getByTestId('offline-sync-pending-button'));

    expect(viewModel.syncOfflinePending).toHaveBeenCalledTimes(1);
  });
});
