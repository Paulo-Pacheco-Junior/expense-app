import { useForm } from 'react-hook-form';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { CreateExpenseFormValues } from '../models/create-expense-form';
import { buildCostCenter, buildReceiptFile } from '../testing/fixtures';
import { CreateExpenseScreen } from './CreateExpenseScreen';
import { useCreateExpenseViewModel } from '../viewModels/useCreateExpenseViewModel';

type CreateExpenseViewModel = ReturnType<typeof useCreateExpenseViewModel>;

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};

const mockUsePreventRemove = jest.fn((_condition: boolean) => jest.fn());

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  usePreventRemove: (condition: boolean) => mockUsePreventRemove(condition),
}));

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: jest.fn(() => null),
}));

jest.mock('../viewModels/useCreateExpenseViewModel', () => ({
  useCreateExpenseViewModel: jest.fn(),
}));

const mockUseViewModel = jest.mocked(useCreateExpenseViewModel);

const DEFAULT_FORM_VALUES: CreateExpenseFormValues = {
  title: 'Almoço com cliente',
  description: '',
  amountText: '85,50',
  category: 'FOOD',
  costCenterId: '66666666-6666-4666-8666-666666666666',
  expenseDate: '2026-12-17',
  receiptUri: 'file:///cache/comprovante.jpg',
};

let viewModelOverrides: Partial<CreateExpenseViewModel> = {};

/**
 * O `Controller` precisa de um control real do react-hook-form; o resto
 * da ViewModel é um objeto estático mockado. Como o mock roda durante o
 * render do componente (hook customizado), chamar `useForm` aqui é
 * seguro e mantém a view exercitando o binding de verdade.
 */
mockUseViewModel.mockImplementation(() => {
  const form = useForm<CreateExpenseFormValues>({
    defaultValues: DEFAULT_FORM_VALUES,
  });

  const viewModel: CreateExpenseViewModel = {
    control: form.control,
    errors: {},
    todayCivilDate: '2026-12-17',
    costCenters: [buildCostCenter()],
    isCostCenterLoading: false,
    isCostCenterError: false,
    costCenterError: null,
    isCostCenterRefreshError: false,
    costCenterRefreshError: null,
    costCenterEmptyMessage:
      'Nenhum centro de custo ativo disponível. Fale com o gestor.',
    retryCostCenters: jest.fn(),
    selectedReceipt: null,
    receiptActionError: null,
    canOpenReceiptSettings: false,
    takePhoto: jest.fn(async () => undefined),
    pickFromLibrary: jest.fn(async () => undefined),
    removeReceipt: jest.fn(),
    openReceiptSettings: jest.fn(),
    selectCategory: jest.fn(),
    selectCostCenter: jest.fn(),
    selectExpenseDate: jest.fn(),
    setFieldValue: jest.fn(),
    submit: jest.fn(),
    isSubmitting: false,
    submitStage: 'idle',
    submitError: null,
    createdExpenseId: null,
    queuedOffline: false,
    ...viewModelOverrides,
  };
  return viewModel;
});

function overrideViewModel(overrides: Partial<CreateExpenseViewModel>) {
  viewModelOverrides = overrides;
}

describe('CreateExpenseScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    overrideViewModel({});
    mockRouter.canGoBack.mockReturnValue(true);
  });

  it('renderiza campos com labels e valores do formulário', async () => {
    const { getByLabelText, getByRole, getByText, getByTestId } = await render(
      <CreateExpenseScreen />,
    );

    expect(getByText('Nova despesa')).toBeOnTheScreen();
    expect(getByLabelText('Título')).toBeOnTheScreen();
    expect(getByLabelText('Descrição')).toBeOnTheScreen();
    expect(getByLabelText('Valor da despesa')).toBeOnTheScreen();
    expect(getByText('Categoria')).toBeOnTheScreen();
    expect(getByText('Centro de custo')).toBeOnTheScreen();
    expect(getByText('Data da despesa')).toBeOnTheScreen();
    expect(getByText('Comprovante')).toBeOnTheScreen();
    expect(getByTestId('expense-title-input').props.value).toBe(
      'Almoço com cliente',
    );
    expect(getByTestId('expense-amount-input').props.value).toBe('85,50');
    expect(getByText('17/12/2026')).toBeOnTheScreen();
    expect(getByRole('button', { name: 'Data da despesa' })).toBeOnTheScreen();
    expect(getByTestId('date-field-button').props.accessibilityLabel).toBe(
      'Data da despesa',
    );
    expect(getByRole('button', { name: 'Salvar despesa' })).toBeOnTheScreen();
  });

  it('exibe erros por campo vindos da ViewModel', async () => {
    overrideViewModel({
      errors: {
        title: { message: 'Título deve ter no mínimo 3 caracteres' },
        amountText: { message: 'Informe o valor da despesa.' },
        receiptUri: { message: 'Anexe uma foto do comprovante.' },
      } as never,
    });

    const { getByText } = await render(<CreateExpenseScreen />);

    expect(
      getByText('Título deve ter no mínimo 3 caracteres'),
    ).toBeOnTheScreen();
    expect(getByText('Informe o valor da despesa.')).toBeOnTheScreen();
    expect(getByText('Anexe uma foto do comprovante.')).toBeOnTheScreen();
  });

  it('chips de categoria mostram labels e chamam selectCategory', async () => {
    const { getByTestId, getByText } = await render(<CreateExpenseScreen />);

    expect(getByText('Alimentação')).toBeOnTheScreen();
    expect(getByText('Transporte')).toBeOnTheScreen();
    expect(getByText('Hospedagem')).toBeOnTheScreen();
    expect(getByText('Materiais')).toBeOnTheScreen();
    expect(getByText('Outros')).toBeOnTheScreen();

    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;
    await fireEvent.press(getByTestId('category-chip-TRANSPORT'));

    expect(viewModel.selectCategory).toHaveBeenCalledWith('TRANSPORT');
  });

  it('centro de custo: loading, erro com retry, vazio e seleção', async () => {
    overrideViewModel({
      costCenters: [],
      isCostCenterLoading: true,
    });
    const loading = await render(<CreateExpenseScreen />);
    expect(
      loading.getByText('Carregando centros de custo...'),
    ).toBeOnTheScreen();

    overrideViewModel({
      costCenters: [],
      isCostCenterLoading: false,
      isCostCenterError: true,
      costCenterError:
        'Não foi possível carregar os centros de custo. Tente novamente.',
    });
    const errorState = await render(<CreateExpenseScreen />);
    expect(
      errorState.getByText(
        'Não foi possível carregar os centros de custo. Tente novamente.',
      ),
    ).toBeOnTheScreen();
    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;
    await fireEvent.press(
      errorState.getByRole('button', { name: 'Tentar novamente' }),
    );
    expect(viewModel.retryCostCenters).toHaveBeenCalledTimes(1);

    overrideViewModel({
      costCenters: [],
      isCostCenterLoading: false,
      isCostCenterError: false,
    });
    const empty = await render(<CreateExpenseScreen />);
    expect(
      empty.getByText(
        'Nenhum centro de custo ativo disponível. Fale com o gestor.',
      ),
    ).toBeOnTheScreen();

    const costCenterA = buildCostCenter();
    const costCenterB = buildCostCenter({
      id: '88888888-8888-4888-8888-888888888888',
      name: 'Operações',
      code: 'OPS',
    });
    overrideViewModel({ costCenters: [costCenterA, costCenterB] });
    const list = await render(<CreateExpenseScreen />);
    const chip = list.getByTestId(`cost-center-chip-${costCenterA.id}`);
    // O default do formulário já seleciona o centro A; o chip do B fica sem seleção.
    const chipB = list.getByTestId(`cost-center-chip-${costCenterB.id}`);
    expect(chip.props.accessibilityState).toMatchObject({
      selected: true,
      disabled: false,
    });
    expect(chipB.props.accessibilityState).toMatchObject({
      selected: false,
      disabled: false,
    });
    const listViewModel = mockUseViewModel.mock.results.at(-1)!.value;
    await fireEvent.press(chipB);
    expect(listViewModel.selectCostCenter).toHaveBeenCalledWith(costCenterB.id);
  });

  it('erro ao revalidar centros mantém os chips e oferece retry no aviso', async () => {
    const costCenter = buildCostCenter();
    overrideViewModel({
      costCenters: [costCenter],
      isCostCenterRefreshError: true,
      costCenterRefreshError: 'Sem acesso aos centros.',
      costCenterError: null,
    });
    const { getByTestId, getByText } = await render(<CreateExpenseScreen />);

    expect(getByTestId(`cost-center-chip-${costCenter.id}`)).toBeOnTheScreen();
    expect(getByText('Sem acesso aos centros.')).toBeOnTheScreen();
    await fireEvent.press(getByTestId('cost-center-refresh-retry'));
    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;
    expect(viewModel.retryCostCenters).toHaveBeenCalledTimes(1);
  });

  it('abre o picker de data e confirma o dia civil selecionado', async () => {
    const mockDateTimePicker = jest.requireMock(
      '@react-native-community/datetimepicker',
    ).default as jest.Mock;

    const { getByTestId } = await render(<CreateExpenseScreen />);

    await fireEvent.press(getByTestId('date-field-button'));

    const pickerProps = mockDateTimePicker.mock.calls.at(-1)![0];
    expect(pickerProps.maximumDate).toEqual(new Date(2026, 11, 17, 12));
    // Spinner iOS: altera o valor staged e confirma.
    await act(async () => {
      pickerProps.onChange({}, new Date(2026, 11, 10, 12));
    });
    await fireEvent.press(getByTestId('date-field-confirm'));

    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;
    expect(viewModel.selectExpenseDate).toHaveBeenCalledWith('2026-12-10');
  });

  it('cancelar ou tocar no backdrop do modal de data fecha sem alterar a data', async () => {
    const mockDateTimePicker = jest.requireMock(
      '@react-native-community/datetimepicker',
    ).default as jest.Mock;

    const { getByTestId, queryByTestId } = await render(
      <CreateExpenseScreen />,
    );
    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;

    await fireEvent.press(getByTestId('date-field-button'));
    const pickerProps = mockDateTimePicker.mock.calls.at(-1)![0];
    await act(async () => {
      pickerProps.onChange({}, new Date(2026, 11, 10, 12));
    });
    await fireEvent.press(getByTestId('date-field-cancel'));

    expect(queryByTestId('date-field-confirm')).toBeNull();
    expect(viewModel.selectExpenseDate).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('date-field-button'));
    await fireEvent.press(getByTestId('date-field-backdrop'));

    expect(queryByTestId('date-field-confirm')).toBeNull();
    expect(viewModel.selectExpenseDate).not.toHaveBeenCalled();
  });

  it('comprovante: botões chamam handlers, preview aparece e erro de permissão abre configurações', async () => {
    overrideViewModel({
      receiptActionError:
        'Permissão para acessar suas fotos negada. Ative o acesso nas configurações do aparelho.',
      canOpenReceiptSettings: true,
    });
    const { getByTestId, queryByTestId } = await render(
      <CreateExpenseScreen />,
    );

    const viewModel = mockUseViewModel.mock.results.at(-1)!.value;
    await fireEvent.press(getByTestId('receipt-capture-camera'));
    expect(viewModel.takePhoto).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByTestId('receipt-capture-library'));
    expect(viewModel.pickFromLibrary).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId('receipt-capture-open-settings'));
    expect(viewModel.openReceiptSettings).toHaveBeenCalledTimes(1);

    expect(queryByTestId('receipt-capture-preview')).toBeNull();
    overrideViewModel({ selectedReceipt: buildReceiptFile() });
    const withPhoto = await render(<CreateExpenseScreen />);
    expect(withPhoto.getByTestId('receipt-capture-preview')).toBeOnTheScreen();
    const withPhotoViewModel = mockUseViewModel.mock.results.at(-1)!.value;
    await fireEvent.press(withPhoto.getByTestId('receipt-capture-remove'));
    expect(withPhotoViewModel.removeReceipt).toHaveBeenCalledTimes(1);
  });

  it('banner de erro de submit aparece', async () => {
    overrideViewModel({
      submitError:
        'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
    });

    const { getByTestId } = await render(<CreateExpenseScreen />);

    expect(getByTestId('submit-error-banner').props.children).toBe(
      'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
    );
  });

  it('rótulos do botão salvam seguem o estágio e desabilitam o envio', async () => {
    overrideViewModel({ submitStage: 'uploading', isSubmitting: true });
    const uploading = await render(<CreateExpenseScreen />);
    expect(uploading.getByText('Enviando comprovante...')).toBeOnTheScreen();
    expect(
      uploading.getByTestId('save-expense-button').props.accessibilityState,
    ).toMatchObject({ disabled: true, busy: true });
    expect(uploading.getByTestId('expense-title-input').props.editable).toBe(
      false,
    );

    overrideViewModel({ submitStage: 'saving', isSubmitting: true });
    const saving = await render(<CreateExpenseScreen />);
    expect(saving.getByText('Salvando despesa...')).toBeOnTheScreen();

    overrideViewModel({ submitStage: 'queueing', isSubmitting: true });
    const queueing = await render(<CreateExpenseScreen />);
    expect(queueing.getByText('Salvando offline...')).toBeOnTheScreen();

    const idleViewModel = mockUseViewModel.mock.results.at(-1)!.value;
    overrideViewModel({});
    const idle = await render(<CreateExpenseScreen />);
    await fireEvent.press(idle.getByTestId('save-expense-button'));
    const idleViewModel2 = mockUseViewModel.mock.results.at(-1)!.value;
    expect(idleViewModel2.submit).toHaveBeenCalledTimes(1);
    expect(idleViewModel).toBeTruthy();
  });

  it('cancelar usa histórico quando existe e replace("/") sem histórico', async () => {
    const withHistory = await render(<CreateExpenseScreen />);
    await fireEvent.press(withHistory.getByTestId('cancel-expense-button'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();

    jest.clearAllMocks();
    mockRouter.canGoBack.mockReturnValue(false);
    const withoutHistory = await render(<CreateExpenseScreen />);
    await fireEvent.press(withoutHistory.getByTestId('cancel-expense-button'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('navega via replace ao detalhe quando a despesa é criada', async () => {
    overrideViewModel({
      createdExpenseId: '11111111-1111-4111-8111-111111111111',
    });

    await render(<CreateExpenseScreen />);

    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/expenses/[id]',
      params: { id: '11111111-1111-4111-8111-111111111111' },
    });
  });

  it('volta para a lista quando a despesa entra na fila offline', async () => {
    overrideViewModel({ queuedOffline: true });

    await render(<CreateExpenseScreen />);

    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('bloqueia a remoção da rota durante o envio e libera ao finalizar', async () => {
    overrideViewModel({ isSubmitting: true, submitStage: 'saving' });
    const { rerender } = await render(<CreateExpenseScreen />);

    // Durante o envio (hardware back, gesto iOS e navegação não podem
    // remover a rota): a view registra a prevenção com condição true.
    expect(mockUsePreventRemove).toHaveBeenLastCalledWith(true);

    overrideViewModel({ isSubmitting: false, submitStage: 'idle' });
    await rerender(<CreateExpenseScreen />);

    // Sucesso/erro liberam a navegação de volta ao normal.
    expect(mockUsePreventRemove).toHaveBeenLastCalledWith(false);
  });

  it('libera a navegação de sucesso mesmo com isSubmitting true no mesmo render', async () => {
    overrideViewModel({
      isSubmitting: true,
      submitStage: 'saving',
      createdExpenseId: '11111111-1111-4111-8111-111111111111',
    });

    await render(<CreateExpenseScreen />);

    // O sucesso chega no mesmo batch em que isSubmitting ainda é true;
    // a condição precisa liberar o replace para o detalhe.
    expect(mockUsePreventRemove).toHaveBeenLastCalledWith(false);
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/expenses/[id]',
      params: { id: '11111111-1111-4111-8111-111111111111' },
    });
  });

  it('libera a navegação quando a fila offline conclui com isSubmitting true', async () => {
    overrideViewModel({
      isSubmitting: true,
      submitStage: 'queueing',
      queuedOffline: true,
    });

    await render(<CreateExpenseScreen />);

    expect(mockUsePreventRemove).toHaveBeenLastCalledWith(false);
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
