import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { ApiError } from '@/core/api/httpClient';
import type { ReceiptAsset } from '../models/receipt-upload';
import { EXPENSE_DATE_FUTURE_MESSAGE } from '../models/create-expense-form';
import { COST_CENTER_NOT_FOUND_MESSAGE } from '../models/create-expense-errors';
import { expenseQueryKeys } from '../models/expense-query-keys';
import { costCenterQueryKeys } from '../models/cost-center-query-keys';
import type { ReceiptPickerService } from '../services/receiptPicker';
import { buildCostCenter, buildExpenseDTO } from '../testing/fixtures';
import type { UseCreateExpenseViewModelDeps } from './useCreateExpenseViewModel';
import { useCreateExpenseViewModel } from './useCreateExpenseViewModel';

// O gerador default usa `uuid.v4()` do pacote expo; nos testes a chave é
// sempre injetada — o mock evita depender do runtime nativo do expo.
jest.mock('expo', () => ({
  uuid: { v4: jest.fn(() => 'uuid-default') },
}));

// A ViewModel recebe o picker por injeção; o mock corta o import
// transitivo do `expo-image-picker`, que não roda no Jest/Node. As
// mensagens de falha reexportadas pelo serviço também precisam existir
// aqui — a ViewModel as importa para o fallback defensivo.
jest.mock('../services/receiptPicker', () => ({
  RECEIPT_CAMERA_FAILURE_MESSAGE:
    'Não foi possível abrir a câmera. Tente novamente.',
  RECEIPT_LIBRARY_FAILURE_MESSAGE:
    'Não foi possível abrir a galeria. Tente novamente.',
  receiptPickerService: {
    takePhoto: jest.fn(),
    pickFromLibrary: jest.fn(),
    openSettings: jest.fn(),
  },
}));

const NOW = () => new Date('2026-12-17T14:00:00.000Z');
const TODAY = '2026-12-17';

const COST_CENTER_A = buildCostCenter();
const COST_CENTER_B = buildCostCenter({
  id: '88888888-8888-4888-8888-888888888888',
  name: 'Operações',
  code: 'OPS',
});

const RECEIPT_URL_A =
  'http://localhost:3333/uploads/receipts/comprovante-a.jpg';
const RECEIPT_URL_B =
  'http://localhost:3333/uploads/receipts/comprovante-b.jpg';

const CAMERA_ASSET_A = {
  uri: 'file:///cache/comprovante-a.jpg',
  fileName: 'comprovante-a.jpg',
  fileSize: 2048,
  mimeType: 'image/jpeg',
};
const CAMERA_ASSET_B = {
  uri: 'file:///cache/comprovante-b.jpg',
  fileName: 'comprovante-b.jpg',
  fileSize: 2048,
  mimeType: 'image/jpeg',
};

/** Asset sem `fileSize` (comum em alguns Androids): segue para o servidor. */
const { fileSize: _fileSize, ...CAMERA_ASSET_NO_SIZE } = CAMERA_ASSET_A;

type Harness = {
  create: jest.Mock;
  listCostCenters: jest.Mock;
  uploadReceipt: jest.Mock;
  generateIdempotencyKey: jest.Mock;
  picker: {
    takePhoto: jest.Mock;
    pickFromLibrary: jest.Mock;
    openSettings: jest.Mock;
  };
  queryClient: QueryClient;
};

function createHarness(overrides: Partial<Harness> = {}): Harness {
  const create = jest.fn(async () => buildExpenseDTO());
  const listCostCenters = jest.fn(async () => [COST_CENTER_A, COST_CENTER_B]);
  const uploadReceipt = jest.fn(async () => ({ receiptUrl: RECEIPT_URL_A }));
  let keyCount = 0;
  const generateIdempotencyKey = jest.fn(() => `key-${++keyCount}`);
  const picker = {
    takePhoto: jest.fn(async () => ({ status: 'canceled' as const })),
    pickFromLibrary: jest.fn(async () => ({ status: 'canceled' as const })),
    openSettings: jest.fn(async () => undefined),
  };

  return {
    create,
    listCostCenters,
    uploadReceipt,
    generateIdempotencyKey,
    picker,
    queryClient: new QueryClient({
      defaultOptions: {
        queries: { gcTime: Infinity, retryDelay: 0 },
      },
    }),
    ...overrides,
  } as Harness;
}

function createWrapper(queryClient: QueryClient) {
  const Wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return Wrapper;
}

async function renderCreateViewModel(harness: Harness) {
  const picker: ReceiptPickerService = {
    takePhoto: harness.picker.takePhoto as never,
    pickFromLibrary: harness.picker.pickFromLibrary as never,
    openSettings: harness.picker.openSettings as never,
  };
  const deps: UseCreateExpenseViewModelDeps = {
    repository: { create: harness.create as never },
    costCenterRepository: { list: harness.listCostCenters as never },
    uploadRepository: { uploadReceipt: harness.uploadReceipt as never },
    picker,
    generateIdempotencyKey: harness.generateIdempotencyKey,
    now: NOW,
  };
  const utils = await renderHook(() => useCreateExpenseViewModel(deps), {
    wrapper: createWrapper(harness.queryClient),
  });
  await waitFor(() => {
    expect(utils.result.current.isCostCenterLoading).toBe(false);
  });
  return utils;
}

type CreateViewModelResult = {
  current: ReturnType<typeof useCreateExpenseViewModel>;
};

async function fillValidForm(result: CreateViewModelResult) {
  await act(async () => {
    result.current.setFieldValue('title', 'Almoço com cliente');
    result.current.setFieldValue('description', 'Restaurante X');
    result.current.setFieldValue('amountText', '85,50');
    result.current.selectCategory('FOOD');
    result.current.selectCostCenter(COST_CENTER_A.id);
  });
}

async function takePhotoOf(
  harness: Harness,
  result: CreateViewModelResult,
  asset: ReceiptAsset,
) {
  harness.picker.takePhoto.mockResolvedValueOnce({
    status: 'picked',
    asset,
  });
  await act(async () => {
    await result.current.takePhoto();
  });
}

describe('useCreateExpenseViewModel — centros de custo', () => {
  it('carrega a lista ativa no boot', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    expect(result.current.costCenters).toEqual([COST_CENTER_A, COST_CENTER_B]);
    expect(result.current.isCostCenterError).toBe(false);
  });

  it('expõe erro com mensagem da API e refaz no retry', async () => {
    const harness = createHarness();
    harness.listCostCenters
      .mockRejectedValueOnce(
        new ApiError(403, 'FORBIDDEN', 'Sem acesso aos centros.'),
      )
      .mockResolvedValueOnce([COST_CENTER_A]);
    const { result } = await renderCreateViewModel(harness);

    await waitFor(() => {
      expect(result.current.isCostCenterError).toBe(true);
    });
    expect(result.current.costCenterError).toBe('Sem acesso aos centros.');

    await act(async () => {
      await result.current.retryCostCenters();
    });

    await waitFor(() => {
      expect(result.current.isCostCenterError).toBe(false);
    });
    expect(result.current.costCenters).toEqual([COST_CENTER_A]);
  });

  it('4xx não repete automaticamente; rede repete uma vez', async () => {
    const harness = createHarness();
    harness.listCostCenters
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Falha.'))
      .mockResolvedValueOnce([COST_CENTER_A]);
    const { result } = await renderCreateViewModel(harness);

    await waitFor(() => {
      expect(harness.listCostCenters).toHaveBeenCalledTimes(2);
    });
    expect(result.current.isCostCenterError).toBe(false);
  });

  it('sinaliza lista vazia com mensagem dedicada', async () => {
    const harness = createHarness();
    harness.listCostCenters.mockResolvedValueOnce([]);
    const { result } = await renderCreateViewModel(harness);

    expect(result.current.costCenters).toEqual([]);
    expect(result.current.costCenterEmptyMessage).toBe(
      'Nenhum centro de custo ativo disponível. Fale com o gestor.',
    );
  });

  it('404 com falha no refetch mantém chips, expõe erro de atualização e sinaliza a seleção inválida', async () => {
    const harness = createHarness();
    harness.listCostCenters
      .mockResolvedValueOnce([COST_CENTER_A, COST_CENTER_B])
      .mockRejectedValueOnce(
        new ApiError(403, 'FORBIDDEN', 'Sem acesso aos centros.'),
      )
      .mockResolvedValueOnce([COST_CENTER_A]);
    harness.create.mockRejectedValueOnce(
      new ApiError(404, 'NOT_FOUND', 'Centro de custo não encontrado'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.errors.costCenterId?.message).toBe(
        COST_CENTER_NOT_FOUND_MESSAGE,
      );
    });
    expect(result.current.submitError).toBeNull();

    // O refetch falhou, mas os chips em cache continuam disponíveis.
    await waitFor(() => {
      expect(result.current.isCostCenterRefreshError).toBe(true);
    });
    expect(result.current.costCenterRefreshError).toBe(
      'Sem acesso aos centros.',
    );
    expect(result.current.isCostCenterError).toBe(false);
    expect(result.current.costCenterError).toBeNull();
    expect(result.current.costCenters).toEqual([COST_CENTER_A, COST_CENTER_B]);
    expect(result.current.errors.costCenterId?.message).toBe(
      COST_CENTER_NOT_FOUND_MESSAGE,
    );
    expect(harness.listCostCenters).toHaveBeenCalledTimes(2);

    await act(async () => {
      await result.current.retryCostCenters();
    });
    await waitFor(() => {
      expect(result.current.isCostCenterRefreshError).toBe(false);
    });
    expect(result.current.costCenterRefreshError).toBeNull();
    expect(result.current.costCenters).toEqual([COST_CENTER_A]);
    expect(harness.listCostCenters).toHaveBeenCalledTimes(3);
  });
});

describe('useCreateExpenseViewModel — captura do comprovante', () => {
  it('câmera e galeria populam foto e receiptUri', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    await takePhotoOf(harness, result, CAMERA_ASSET_A);

    expect(result.current.selectedReceipt).toEqual({
      uri: 'file:///cache/comprovante-a.jpg',
      name: 'comprovante-a.jpg',
      type: 'image/jpeg',
    });
    expect(result.current.receiptActionError).toBeNull();

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'picked',
      asset: CAMERA_ASSET_B,
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });

    expect(result.current.selectedReceipt?.uri).toBe(
      'file:///cache/comprovante-b.jpg',
    );
  });

  it('cancelamento não altera estado nem gera erro', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'canceled',
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });

    expect(result.current.selectedReceipt?.uri).toBe(
      'file:///cache/comprovante-a.jpg',
    );
    expect(result.current.receiptActionError).toBeNull();
  });

  it('permissão negada exibe mensagem; definitiva habilita configurações', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    harness.picker.takePhoto.mockResolvedValueOnce({
      status: 'permission-denied',
      source: 'camera',
      canAskAgain: true,
    });
    await act(async () => {
      await result.current.takePhoto();
    });
    expect(result.current.receiptActionError).toBe(
      'Permissão para usar a câmera negada.',
    );
    expect(result.current.canOpenReceiptSettings).toBe(false);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'permission-denied',
      source: 'library',
      canAskAgain: false,
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });
    expect(result.current.receiptActionError).toBe(
      'Permissão para acessar suas fotos negada. Ative o acesso nas configurações do aparelho.',
    );
    expect(result.current.canOpenReceiptSettings).toBe(true);

    await act(async () => {
      await result.current.openReceiptSettings();
    });
    expect(harness.picker.openSettings).toHaveBeenCalledTimes(1);
  });

  it('negação definitiva seguida de picked inválido volta a esconder Abrir configurações', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'permission-denied',
      source: 'library',
      canAskAgain: false,
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });
    expect(result.current.canOpenReceiptSettings).toBe(true);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'picked',
      asset: {
        uri: 'file:///cache/doc.pdf',
        fileName: 'doc.pdf',
        fileSize: 2048,
        mimeType: 'application/pdf',
      },
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });

    expect(result.current.receiptActionError).toBe(
      'Formato não suportado. Use JPEG, PNG ou WebP.',
    );
    expect(result.current.canOpenReceiptSettings).toBe(false);
  });

  it('negação definitiva seguida de erro do picker volta a esconder Abrir configurações', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    harness.picker.takePhoto.mockResolvedValueOnce({
      status: 'permission-denied',
      source: 'camera',
      canAskAgain: false,
    });
    await act(async () => {
      await result.current.takePhoto();
    });
    expect(result.current.canOpenReceiptSettings).toBe(true);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'error',
      message: 'Não foi possível abrir a galeria. Tente novamente.',
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });

    expect(result.current.receiptActionError).toBe(
      'Não foi possível abrir a galeria. Tente novamente.',
    );
    expect(result.current.canOpenReceiptSettings).toBe(false);
  });

  it('negação definitiva seguida de rejeição inesperada do picker volta a esconder Abrir configurações', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    harness.picker.pickFromLibrary.mockResolvedValueOnce({
      status: 'permission-denied',
      source: 'library',
      canAskAgain: false,
    });
    await act(async () => {
      await result.current.pickFromLibrary();
    });
    expect(result.current.canOpenReceiptSettings).toBe(true);

    harness.picker.takePhoto.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      await result.current.takePhoto();
    });

    expect(result.current.receiptActionError).toBe(
      'Não foi possível abrir a câmera. Tente novamente.',
    );
    expect(result.current.canOpenReceiptSettings).toBe(false);
  });

  it('falha inesperada ao abrir configurações não rejeita a promise nem gera erro na tela', async () => {
    const harness = createHarness();
    harness.picker.openSettings.mockRejectedValueOnce(
      new Error('settings indisponível'),
    );
    const { result } = await renderCreateViewModel(harness);

    await expect(
      act(async () => {
        await result.current.openReceiptSettings();
      }),
    ).resolves.toBeUndefined();
    expect(result.current.receiptActionError).toBeNull();
  });

  it('asset inválido (tipo/size) é barrado antes do preview', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    await takePhotoOf(harness, result, {
      uri: 'file:///cache/doc.pdf',
      fileName: 'doc.pdf',
      fileSize: 2048,
      mimeType: 'application/pdf',
    });

    expect(result.current.selectedReceipt).toBeNull();
    expect(result.current.receiptActionError).toBe(
      'Formato não suportado. Use JPEG, PNG ou WebP.',
    );

    await takePhotoOf(harness, result, {
      uri: 'file:///cache/grande.jpg',
      fileName: 'grande.jpg',
      fileSize: 6 * 1024 * 1024,
      mimeType: 'image/jpeg',
    });
    expect(result.current.receiptActionError).toBe(
      'O comprovante deve ter no máximo 5 MB.',
    );
  });

  it('retake substitui foto e remover limpa tudo', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);

    await act(async () => {
      result.current.removeReceipt();
    });

    expect(result.current.selectedReceipt).toBeNull();
    expect(result.current.receiptActionError).toBeNull();
    expect(result.current.canOpenReceiptSettings).toBe(false);
  });

  it('picker que rejeita vira mensagem amigável no comprovante', async () => {
    const harness = createHarness();
    harness.picker.takePhoto.mockRejectedValueOnce(new Error('boom'));
    const { result } = await renderCreateViewModel(harness);

    await act(async () => {
      await result.current.takePhoto();
    });

    expect(result.current.selectedReceipt).toBeNull();
    expect(result.current.receiptActionError).toBe(
      'Não foi possível abrir a câmera. Tente novamente.',
    );

    harness.picker.pickFromLibrary.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      await result.current.pickFromLibrary();
    });

    expect(result.current.receiptActionError).toBe(
      'Não foi possível abrir a galeria. Tente novamente.',
    );
  });
});

describe('useCreateExpenseViewModel — validação', () => {
  it('submit vazio não chama upload/create e expõe erros por campo', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.errors.title).toBeTruthy();
    });
    expect(result.current.errors.amountText?.message).toBe(
      'Informe o valor da despesa.',
    );
    expect(result.current.errors.category?.message).toBe(
      'Selecione uma categoria.',
    );
    expect(result.current.errors.costCenterId?.message).toBe(
      'Selecione um centro de custo.',
    );
    expect(result.current.errors.receiptUri?.message).toBe(
      'Anexe uma foto do comprovante.',
    );
    expect(harness.uploadReceipt).not.toHaveBeenCalled();
    expect(harness.create).not.toHaveBeenCalled();
    expect(result.current.isSubmitting).toBe(false);
  });

  it('rejeita valor zero, data futura e centro fora da lista', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await act(async () => {
      result.current.setFieldValue('title', 'Almoço com cliente');
      result.current.setFieldValue('amountText', '0');
      result.current.selectCategory('FOOD');
      result.current.selectCostCenter(COST_CENTER_A.id);
      result.current.selectExpenseDate('2026-12-18');
    });

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.errors.amountText).toBeTruthy();
    });
    expect(result.current.errors.amountText?.message).toBe(
      'Valor deve ser maior que zero.',
    );
    expect(result.current.errors.expenseDate?.message).toBe(
      'A data da despesa não pode ser futura.',
    );
    expect(harness.create).not.toHaveBeenCalled();

    // Centro "válido" em formato mas ausente da lista carregada.
    await act(async () => {
      result.current.setFieldValue('amountText', '85,50');
      result.current.selectExpenseDate(TODAY);
      result.current.setFieldValue(
        'costCenterId',
        '99999999-9999-4999-8999-999999999999',
      );
    });
    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.errors.costCenterId).toBeTruthy();
    });
    expect(result.current.errors.costCenterId?.message).toBe(
      'Selecione um centro de custo.',
    );
    expect(harness.create).not.toHaveBeenCalled();
  });
  it('congela hoje, default e limite de datas na montagem', async () => {
    const harness = createHarness();
    let current = new Date('2026-12-17T14:00:00.000Z');
    const picker: ReceiptPickerService = {
      takePhoto: harness.picker.takePhoto as never,
      pickFromLibrary: harness.picker.pickFromLibrary as never,
      openSettings: harness.picker.openSettings as never,
    };
    const { result, rerender } = await renderHook(
      () =>
        useCreateExpenseViewModel({
          repository: { create: harness.create as never },
          costCenterRepository: { list: harness.listCostCenters as never },
          uploadRepository: { uploadReceipt: harness.uploadReceipt as never },
          picker,
          generateIdempotencyKey: harness.generateIdempotencyKey,
          // Função nova a cada render, como o default `() => new Date()`.
          now: () => current,
        }),
      { wrapper: createWrapper(harness.queryClient) },
    );
    await waitFor(() => {
      expect(result.current.isCostCenterLoading).toBe(false);
    });
    expect(result.current.todayCivilDate).toBe('2026-12-17');
    expect(result.current.control._formValues.expenseDate).toBe('2026-12-17');

    current = new Date('2026-12-18T14:00:00.000Z');
    await act(async () => {
      await rerender(undefined);
    });
    expect(result.current.todayCivilDate).toBe('2026-12-17');
    expect(result.current.control._formValues.expenseDate).toBe('2026-12-17');

    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);
    await act(async () => {
      result.current.selectExpenseDate('2026-12-18');
    });
    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.errors.expenseDate?.message).toBe(
        EXPENSE_DATE_FUTURE_MESSAGE,
      );
    });
    expect(harness.uploadReceipt).not.toHaveBeenCalled();
    expect(harness.create).not.toHaveBeenCalled();
  });
});

describe('useCreateExpenseViewModel — fluxo upload → create', () => {
  it('envia upload antes do create com o ReceiptFile resolvido', async () => {
    const harness = createHarness();
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.createdExpenseId).toBe(buildExpenseDTO().id);
    });

    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
    expect(harness.uploadReceipt).toHaveBeenCalledWith({
      uri: 'file:///cache/comprovante-a.jpg',
      name: 'comprovante-a.jpg',
      type: 'image/jpeg',
    });
    expect(harness.create).toHaveBeenCalledTimes(1);
    // Upload acontece antes do create (ordem de invocação dos mocks).
    expect(harness.uploadReceipt.mock.invocationCallOrder[0]!).toBeLessThan(
      harness.create.mock.invocationCallOrder[0]!,
    );

    const [input, key] = harness.create.mock.calls[0]!;
    expect(input.amountCents).toBe(8550);
    expect(input.receiptUrl).toBe(RECEIPT_URL_A);
    expect(input.expenseDate.toISOString()).toBe(`${TODAY}T12:00:00.000Z`);
    expect(input.organizationId).toBeUndefined();
    expect(input.userId).toBeUndefined();
    expect(key).toBe('key-1');
  });

  it('sucesso limpa foto, formulário e erro; invalida as listas', async () => {
    const harness = createHarness();
    const invalidateSpy = jest.spyOn(harness.queryClient, 'invalidateQueries');
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });

    expect(result.current.selectedReceipt).toBeNull();
    expect(result.current.submitError).toBeNull();
    expect(result.current.isSubmitting).toBe(false);
    expect(result.current.control._formValues.title).toBe('');
    expect(result.current.control._formValues.amountText).toBe('');
    expect(result.current.control._formValues.expenseDate).toBe(TODAY);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: expenseQueryKeys.lists(),
    });
  });

  it('falha de upload preserva formulário e foto; retry refaz o upload', async () => {
    const harness = createHarness();
    harness.uploadReceipt.mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão. Tente novamente.'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Falha de conexão. Tente novamente.',
      );
    });
    expect(harness.create).not.toHaveBeenCalled();
    expect(result.current.selectedReceipt?.uri).toBe(
      'file:///cache/comprovante-a.jpg',
    );
    expect(result.current.control._formValues.title).toBe('Almoço com cliente');
    expect(result.current.isSubmitting).toBe(false);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(2);
    expect(harness.create).toHaveBeenCalledTimes(1);
  });

  it('413 no upload mapeia o limite de 5 MB', async () => {
    const harness = createHarness();
    harness.uploadReceipt.mockRejectedValueOnce(
      new ApiError(
        413,
        'FILE_TOO_LARGE',
        'O comprovante deve ter no máximo 5 MB',
      ),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_NO_SIZE);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'O comprovante deve ter no máximo 5 MB.',
      );
    });
    expect(harness.create).not.toHaveBeenCalled();
  });

  it('falha de create após upload: retry não reenvia e repete a chave', async () => {
    const harness = createHarness();
    harness.create.mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão.'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Comprovante enviado, mas não foi possível salvar a despesa. Verifique sua conexão e tente novamente.',
      );
    });
    expect(result.current.control._formValues.title).toBe('Almoço com cliente');
    expect(result.current.selectedReceipt?.uri).toBe(
      'file:///cache/comprovante-a.jpg',
    );

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });

    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(2);
    expect(harness.create.mock.calls[0]![1]).toBe('key-1');
    expect(harness.create.mock.calls[1]![1]).toBe('key-1');
    expect(harness.generateIdempotencyKey).toHaveBeenCalledTimes(1);
  });

  it('editar um campo gera nova chave; trocar a foto gera novo upload', async () => {
    const harness = createHarness();
    harness.create.mockRejectedValueOnce(
      new ApiError(0, 'NETWORK_ERROR', 'Falha de conexão.'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.submitError).toBeTruthy();
    });

    // Edição de campo: upload pulado, chave nova.
    await act(async () => {
      result.current.setFieldValue('title', 'Jantar com cliente');
    });
    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
    expect(harness.create.mock.calls[1]![1]).toBe('key-2');

    // Troca de foto: novo upload, novo receiptUrl, chave nova. O sucesso
    // anterior resetou o formulário, então a categoria/centro voltam a ser
    // preenchidos antes do novo submit.
    await takePhotoOf(harness, result, CAMERA_ASSET_B);
    harness.uploadReceipt.mockResolvedValueOnce({ receiptUrl: RECEIPT_URL_B });
    await act(async () => {
      result.current.setFieldValue('title', 'Corrida');
      result.current.setFieldValue('amountText', '44,90');
      result.current.selectCategory('FOOD');
      result.current.selectCostCenter(COST_CENTER_A.id);
    });
    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(harness.create).toHaveBeenCalledTimes(3);
    });
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(2);
    expect(harness.create.mock.calls[2]![0].receiptUrl).toBe(RECEIPT_URL_B);
    expect(harness.create.mock.calls[2]![1]).toBe('key-3');
  });

  it('duplo toque no mesmo tick gera apenas um upload e um create', async () => {
    const harness = createHarness();
    let resolveCreate: (
      value: ReturnType<typeof buildExpenseDTO>,
    ) => void = () => undefined;
    harness.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
      result.current.submit();
    });

    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
    expect(harness.create).toHaveBeenCalledTimes(1);
    expect(result.current.isSubmitting).toBe(true);

    await act(async () => {
      resolveCreate(buildExpenseDTO());
    });
    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(false);
    });
  });

  it('409 de idempotência limpa a chave pendente para o próximo submit', async () => {
    const harness = createHarness();
    harness.create
      .mockRejectedValueOnce(
        new ApiError(409, 'IDEMPOTENCY_PAYLOAD_MISMATCH', 'Chave já usada'),
      )
      .mockResolvedValueOnce(buildExpenseDTO());
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Não foi possível concluir o envio. Tente novamente.',
      );
    });

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });
    expect(harness.create.mock.calls[0]![1]).toBe('key-1');
    expect(harness.create.mock.calls[1]![1]).toBe('key-2');
    // Mesma foto: upload não repetido.
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
  });

  it('409 IDEMPOTENCY_RESPONSE_INVALID também limpa a chave para retry', async () => {
    const harness = createHarness();
    harness.create
      .mockRejectedValueOnce(
        new ApiError(
          409,
          'IDEMPOTENCY_RESPONSE_INVALID',
          'Não foi possível concluir a criação idempotente. Tente novamente com uma nova chave.',
        ),
      )
      .mockResolvedValueOnce(buildExpenseDTO());
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Não foi possível concluir o envio. Tente novamente.',
      );
    });

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });
    expect(harness.create.mock.calls[0]![1]).toBe('key-1');
    expect(harness.create.mock.calls[1]![1]).toBe('key-2');
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(1);
  });

  it('404 invalida e refaz a lista de centros de custo', async () => {
    const harness = createHarness();
    harness.create.mockRejectedValueOnce(
      new ApiError(404, 'NOT_FOUND', 'Não encontrado'),
    );
    const invalidateSpy = jest.spyOn(harness.queryClient, 'invalidateQueries');
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.errors.costCenterId?.message).toBe(
        COST_CENTER_NOT_FOUND_MESSAGE,
      );
    });
    expect(result.current.submitError).toBeNull();
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: costCenterQueryKeys.all,
    });
    await waitFor(() => {
      expect(harness.listCostCenters).toHaveBeenCalledTimes(2);
    });
  });

  it('400 INVALID_RECEIPT_URL força novo upload no próximo submit', async () => {
    const harness = createHarness();
    harness.create
      .mockRejectedValueOnce(
        new ApiError(
          400,
          'INVALID_RECEIPT_URL',
          'URL do comprovante inválida.',
        ),
      )
      .mockResolvedValueOnce(buildExpenseDTO());
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Não foi possível anexar o comprovante. Tente novamente.',
      );
    });

    await act(async () => {
      result.current.submit();
    });
    await waitFor(() => {
      expect(result.current.createdExpenseId).toBeTruthy();
    });
    expect(harness.uploadReceipt).toHaveBeenCalledTimes(2);
  });

  it('401 exibe sessão expirada (o redirect é do layout global)', async () => {
    const harness = createHarness();
    harness.create.mockRejectedValueOnce(
      new ApiError(401, 'UNAUTHORIZED', 'Não autenticado'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Sua sessão expirou. Entre novamente.',
      );
    });
  });

  it('5xx no create usa a mensagem de falha parcial', async () => {
    const harness = createHarness();
    harness.create.mockRejectedValueOnce(
      new ApiError(500, 'HTTP_ERROR', 'erro interno'),
    );
    const { result } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });

    await waitFor(() => {
      expect(result.current.submitError).toBe(
        'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
      );
    });
  });

  it('não atualiza estado quando o create resolve após a desmontagem', async () => {
    const harness = createHarness();
    const invalidateSpy = jest.spyOn(harness.queryClient, 'invalidateQueries');
    let resolveCreate: (
      value: ReturnType<typeof buildExpenseDTO>,
    ) => void = () => undefined;
    harness.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const { result, unmount } = await renderCreateViewModel(harness);
    await takePhotoOf(harness, result, CAMERA_ASSET_A);
    await fillValidForm(result);

    await act(async () => {
      result.current.submit();
    });
    expect(result.current.isSubmitting).toBe(true);
    expect(invalidateSpy).not.toHaveBeenCalled();

    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    try {
      // `unmount` é async no RNTL v14: sem o await, a limpeza do efeito
      // (mountedRef -> false) pode não ter rodado no flush seguinte.
      await unmount();
      // Flush fora de act: um fluxo sem a guarda de montagem seguiria
      // executando e tocaria estado/side-effects da instância morta.
      resolveCreate(buildExpenseDTO());
      await new Promise((resolve) => setTimeout(resolve, 0));

      // O último render congelado não ganha createdExpenseId...
      expect(result.current.createdExpenseId).toBeNull();
      // ...e a guarda de montagem impediu o side-effect do sucesso
      // (invalidação das listas) após a desmontagem.
      expect(invalidateSpy).not.toHaveBeenCalled();
      const actWarnings = consoleErrorSpy.mock.calls.filter(([message]) =>
        /not wrapped in act/i.test(String(message)),
      );
      expect(actWarnings).toEqual([]);
    } finally {
      consoleErrorSpy.mockRestore();
      invalidateSpy.mockRestore();
    }
  });
});
