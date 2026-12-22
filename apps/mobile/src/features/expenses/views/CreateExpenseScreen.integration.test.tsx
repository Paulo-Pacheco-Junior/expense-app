import { useForm } from 'react-hook-form';
import { useSyncExternalStore } from 'react';
import { Pressable, Text } from 'react-native';
import { Stack, router, useLocalSearchParams, useRouter } from 'expo-router';
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  waitFor,
} from 'expo-router/testing-library';
import type { CreateExpenseFormValues } from '../models/create-expense-form';
import { buildCostCenter } from '../testing/fixtures';
import { CreateExpenseScreen } from './CreateExpenseScreen';
import { useCreateExpenseViewModel } from '../viewModels/useCreateExpenseViewModel';

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../viewModels/useCreateExpenseViewModel', () => ({
  useCreateExpenseViewModel: jest.fn(),
}));

const mockUseViewModel = jest.mocked(useCreateExpenseViewModel);

const EXPENSE_ID = '11111111-1111-4111-8111-111111111111';

type FakeState = {
  isSubmitting: boolean;
  submitStage: 'idle' | 'uploading' | 'saving' | 'queueing';
  submitError: string | null;
  createdExpenseId: string | null;
  queuedOffline: boolean;
};

const INITIAL_STATE: FakeState = {
  isSubmitting: false,
  submitStage: 'idle',
  submitError: null,
  createdExpenseId: null,
  queuedOffline: false,
};

let mockState: FakeState = { ...INITIAL_STATE };
const mockListeners = new Set<() => void>();

function mockSetState(patch: Partial<FakeState>) {
  mockState = { ...mockState, ...patch };
  for (const listener of mockListeners) {
    listener();
  }
}

function mockSubscribe(listener: () => void) {
  mockListeners.add(listener);
  return () => {
    mockListeners.delete(listener);
  };
}

function mockGetSnapshot() {
  return mockState;
}

const mockSubmit = jest.fn();

const DEFAULT_FORM_VALUES: CreateExpenseFormValues = {
  title: '',
  description: '',
  amountText: '',
  category: '',
  costCenterId: '',
  expenseDate: '2026-12-17',
  receiptUri: '',
};

const COST_CENTER = buildCostCenter();

function HomeRoute() {
  const navigation = useRouter();
  return (
    <Pressable
      onPress={() => navigation.push('/expenses/new')}
      testID="home-go-new"
    >
      <Text>Nova despesa</Text>
    </Pressable>
  );
}

function DetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Text testID="detail-id">{id}</Text>;
}

function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

const routes = {
  _layout: RootLayout,
  index: HomeRoute,
  'expenses/new': CreateExpenseScreen,
  'expenses/[id]': DetailRoute,
};

describe('CreateExpenseScreen — integração com o Expo Router', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState = { ...INITIAL_STATE };
    mockSubmit.mockImplementation(() => {
      mockSetState({ isSubmitting: true, submitStage: 'saving' });
    });
    mockUseViewModel.mockImplementation(() => {
      const state = useSyncExternalStore(mockSubscribe, mockGetSnapshot);
      const form = useForm<CreateExpenseFormValues>({
        defaultValues: DEFAULT_FORM_VALUES,
      });
      return {
        control: form.control,
        errors: {},
        todayCivilDate: '2026-12-17',
        costCenters: [COST_CENTER],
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
        submit: mockSubmit,
        ...state,
      };
    });
  });

  afterEach(async () => {
    await cleanup();
    jest.useRealTimers();
  });

  async function openNewExpense() {
    const app = await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(app.getByTestId('home-go-new'));
    await waitFor(() => {
      expect(app.getPathname()).toBe('/expenses/new');
    });
    return app;
  }

  it('bloqueia a saída durante o envio e navega ao detalhe no sucesso mesmo com isSubmitting true', async () => {
    const app = await openNewExpense();

    await fireEvent.press(app.getByTestId('save-expense-button'));
    expect(
      app.getByTestId('save-expense-button').props.accessibilityState,
    ).toMatchObject({ disabled: true, busy: true });

    // Back/hardware back/gesto não removem a rota durante o envio.
    await act(async () => {
      router.back();
    });
    expect(app.getPathname()).toBe('/expenses/new');

    // Sucesso no mesmo render em que isSubmitting ainda é true: a
    // prevenção não pode barrar o replace para o detalhe.
    await act(async () => {
      mockSetState({ isSubmitting: true, createdExpenseId: EXPENSE_ID });
    });
    await waitFor(() => {
      expect(app.getPathname()).toBe(`/expenses/${EXPENSE_ID}`);
    });
    expect(app.getByTestId('detail-id').props.children).toBe(EXPENSE_ID);
  });

  it('em erro a tela permanece e a navegação é liberada', async () => {
    const app = await openNewExpense();

    await fireEvent.press(app.getByTestId('save-expense-button'));
    await act(async () => {
      router.back();
    });
    expect(app.getPathname()).toBe('/expenses/new');

    await act(async () => {
      mockSetState({
        isSubmitting: false,
        submitStage: 'idle',
        submitError: 'Não foi possível concluir o envio. Tente novamente.',
      });
    });
    expect(app.getByTestId('submit-error-banner')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/expenses/new');

    await act(async () => {
      router.back();
    });
    await waitFor(() => {
      expect(app.getPathname()).toBe('/');
    });
  });
});
