import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { uuid } from 'expo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, type UseFormSetValue } from 'react-hook-form';
import { ApiError } from '@/core/api/httpClient';
import { shouldRetryApiQuery } from '@/core/api/queryRetry';
import { fetchIsOffline } from '@/core/offline/connectivity';
import type { NewOfflineQueueItem } from '@/core/offline/offlineQueue';
import { enqueueCreateExpense } from '@/core/offline/offlineQueue';
import {
  copyReceiptForQueue,
  deleteQueuedReceipt,
} from '@/core/offline/offlineReceiptFile';
import { getTodayCivilDate } from '@/core/format/date';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  COST_CENTER_NOT_FOUND_MESSAGE,
  createExpenseErrorMessage,
  isIdempotencyConflictError,
  isQueueableNetworkError,
  receiptUploadErrorMessage,
} from '../models/create-expense-errors';
import {
  buildCreateExpenseInput,
  buildOfflineExpenseDraft,
  createExpenseFormDefaults,
  createExpenseFormSchema,
  createPayloadFingerprint,
  type CreateExpenseFormValues,
} from '../models/create-expense-form';
import { costCenterQueryKeys } from '../models/cost-center-query-keys';
import { expenseQueryKeys } from '../models/expense-query-keys';
import { resolveReceiptFile, type ReceiptFile } from '../models/receipt-upload';
import type { ExpenseRepository } from '../repositories/ExpenseRepository';
import { expenseRepository } from '../repositories/ExpenseRepository';
import type { CostCenterRepository } from '../repositories/CostCenterRepository';
import { costCenterRepository } from '../repositories/CostCenterRepository';
import type { ReceiptUploadRepository } from '../repositories/ReceiptUploadRepository';
import { receiptUploadRepository } from '../repositories/ReceiptUploadRepository';
import {
  loadCostCenterCache,
  saveCostCenterCache,
  type CachedCostCenter,
} from '../storage/costCenterCache';
import type {
  ReceiptPickerOutcome,
  ReceiptPickerService,
} from '../services/receiptPicker';
import {
  RECEIPT_CAMERA_FAILURE_MESSAGE,
  RECEIPT_LIBRARY_FAILURE_MESSAGE,
  receiptPickerService,
} from '../services/receiptPicker';

export type CreateExpenseSubmitStage =
  'idle' | 'uploading' | 'saving' | 'queueing';

const OFFLINE_SAVE_ERROR =
  'Não foi possível salvar a despesa offline. Tente novamente.';
const OFFLINE_SESSION_ERROR =
  'Não foi possível salvar offline. Entre novamente.';

const COST_CENTER_ERROR_FALLBACK =
  'Não foi possível carregar os centros de custo. Tente novamente.';
const COST_CENTER_OFFLINE_WITHOUT_CACHE_MESSAGE =
  'Sem conexão e sem centros de custo carregados neste aparelho. Conecte-se à internet uma vez para carregar a lista.';
const COST_CENTER_EMPTY_MESSAGE =
  'Nenhum centro de custo ativo disponível. Fale com o gestor.';
const COST_CENTER_REQUIRED_MESSAGE = 'Selecione um centro de custo.';

const defaultGenerateIdempotencyKey = (): string => uuid.v4();
const defaultNow = (): Date => new Date();

export type UseCreateExpenseViewModelDeps = {
  repository?: Pick<ExpenseRepository, 'create'>;
  costCenterRepository?: Pick<CostCenterRepository, 'list'>;
  uploadRepository?: Pick<ReceiptUploadRepository, 'uploadReceipt'>;
  picker?: ReceiptPickerService;
  generateIdempotencyKey?: () => string;
  generateLocalId?: () => string;
  now?: () => Date;
  /** `undefined` usa o usuário da sessão; `null` simula sessão sem id. */
  userId?: string | null;
  isOffline?: () => Promise<boolean>;
  persistReceipt?: (
    file: ReceiptFile,
    itemId: string,
  ) => Promise<NewOfflineQueueItem['receipt']>;
  enqueueExpense?: (item: NewOfflineQueueItem) => Promise<unknown>;
  /** Apaga a cópia do comprovante quando o enqueue falha. */
  deleteReceipt?: (uri: string) => void;
  saveCostCenters?: (
    userId: string,
    costCenters: Array<{ id: string; name: string; code: string }>,
  ) => Promise<void>;
  loadCostCenters?: (userId: string) => Promise<CachedCostCenter[] | null>;
};

function isCostCenterNetworkFailure(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

function permissionDeniedMessage(
  source: 'camera' | 'library',
  canAskAgain: boolean,
): string {
  const base =
    source === 'camera'
      ? 'Permissão para usar a câmera negada.'
      : 'Permissão para acessar suas fotos negada.';
  return canAskAgain
    ? base
    : `${base} Ative o acesso nas configurações do aparelho.`;
}

/**
 * ViewModel da criação de despesa: RHF + Zod, centros de custo ativos,
 * captura do comprovante, fila offline e o fluxo upload → create.
 *
 * Invariantes:
 * - online, a `Idempotency-Key` só nasce depois de um upload bem-sucedido
 *   e é reutilizada enquanto o fingerprint do payload final (incluindo o
 *   `receiptUrl`) não mudar;
 * - offline sem upload prévio entra na fila com chave nova e sem
 *   `receiptUrl`. Se a foto atual já tem `receiptUrl`, a fila leva essa
 *   URL e, com o mesmo fingerprint, a chave pendente;
 * - `NETWORK_ERROR` no create enfileira a chave e o `receiptUrl` já
 *   usados nessa tentativa. Timeout, 4xx e 5xx ficam no formulário;
 * - falha de create que não é de rede preserva foto, formulário e
 *   `receiptUrl` — o retry manual pula o upload e repete a mesma chave;
 * - falha no enqueue apaga a cópia do comprovante persistida e mantém o
 *   erro amigável no formulário (nada fica órfão em offline-receipts);
 * - `isSubmittingRef` impede duplo toque no mesmo tick e durante o envio.
 */
export function useCreateExpenseViewModel(
  deps: UseCreateExpenseViewModelDeps = {},
) {
  const auth = useAuth();
  const {
    repository = expenseRepository,
    costCenterRepository: costCentersSource = costCenterRepository,
    uploadRepository = receiptUploadRepository,
    picker = receiptPickerService,
    generateIdempotencyKey = defaultGenerateIdempotencyKey,
    generateLocalId = defaultGenerateIdempotencyKey,
    now = defaultNow,
    userId: userIdOverride,
    isOffline = fetchIsOffline,
    persistReceipt = (file, itemId) =>
      copyReceiptForQueue(
        { uri: file.uri, name: file.name, mimeType: file.type },
        itemId,
      ),
    enqueueExpense = enqueueCreateExpense,
    deleteReceipt = deleteQueuedReceipt,
    saveCostCenters = saveCostCenterCache,
    loadCostCenters = loadCostCenterCache,
  } = deps;
  const userId =
    userIdOverride !== undefined ? userIdOverride : (auth.user?.id ?? null);

  const queryClient = useQueryClient();

  // "Hoje" é fixado na montagem: o default do formulário e o limite de
  // datas futuras não podem mudar no meio do preenchimento, mesmo que o
  // `now` injetado/default mude de identidade/valor entre renders.
  const [todayCivilDate] = useState(() => getTodayCivilDate(now()));
  const formSchema = useMemo(
    () => createExpenseFormSchema(todayCivilDate),
    [todayCivilDate],
  );

  const form = useForm<CreateExpenseFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: createExpenseFormDefaults(todayCivilDate),
  });

  const costCenterQuery = useQuery({
    queryKey: costCenterQueryKeys.all,
    queryFn: async () => {
      try {
        const list = await costCentersSource.list();
        if (userId) {
          try {
            await saveCostCenters(userId, list);
          } catch (persistError) {
            console.warn(
              'Não foi possível persistir os centros de custo.',
              persistError,
            );
          }
        }
        return list;
      } catch (error) {
        // Sem rede, o cache persistido da sessão anterior libera os
        // chips e o enqueue. 4xx/5xx e ausência de cache seguem o erro.
        if (isCostCenterNetworkFailure(error) && userId) {
          try {
            const cached = await loadCostCenters(userId);
            if (cached !== null) {
              return cached;
            }
          } catch (cacheError) {
            console.warn(
              'Não foi possível ler o cache de centros de custo.',
              cacheError,
            );
          }
        }
        throw error;
      }
    },
    retry: shouldRetryApiQuery,
  });
  const costCenters = costCenterQuery.data ?? [];

  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptFile | null>(
    null,
  );
  const [receiptActionError, setReceiptActionError] = useState<string | null>(
    null,
  );
  const [canOpenReceiptSettings, setCanOpenReceiptSettings] = useState(false);
  const [submitStage, setSubmitStage] =
    useState<CreateExpenseSubmitStage>('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdExpenseId, setCreatedExpenseId] = useState<string | null>(null);
  const [queuedOffline, setQueuedOffline] = useState(false);

  // `receiptUrl` já gravado no servidor para a foto atual; a chave de
  // idempotência pendente com o fingerprint que a gerou.
  const uploadedReceiptRef = useRef<{
    assetUri: string;
    receiptUrl: string;
  } | null>(null);
  const pendingIdempotencyRef = useRef<{
    fingerprint: string;
    key: string;
  } | null>(null);
  const isSubmittingRef = useRef(false);
  // Enquanto o envio estiver em andamento a view bloqueia a remoção da
  // rota (`usePreventRemove`), mas desmontes indiretos (ex.: 401 que
  // redireciona ao login) ainda podem acontecer: nada de setState após
  // a desmontagem.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyPickerOutcome = useCallback(
    (outcome: ReceiptPickerOutcome) => {
      if (outcome.status === 'canceled') {
        return;
      }
      if (outcome.status === 'picked') {
        const resolved = resolveReceiptFile(outcome.asset);
        if (resolved.status === 'error') {
          setReceiptActionError(resolved.message);
          setCanOpenReceiptSettings(false);
          return;
        }
        // Foto nova invalida qualquer `receiptUrl` enviado antes.
        uploadedReceiptRef.current = null;
        setSelectedReceipt(resolved.file);
        setReceiptActionError(null);
        setCanOpenReceiptSettings(false);
        form.setValue('receiptUri', resolved.file.uri, {
          shouldValidate: true,
        });
        return;
      }
      if (outcome.status === 'permission-denied') {
        setReceiptActionError(
          permissionDeniedMessage(outcome.source, outcome.canAskAgain),
        );
        setCanOpenReceiptSettings(!outcome.canAskAgain);
        return;
      }
      setReceiptActionError(outcome.message);
      setCanOpenReceiptSettings(false);
    },
    [form],
  );

  const takePhoto = useCallback(async () => {
    if (isSubmittingRef.current) {
      return;
    }
    try {
      const outcome = await picker.takePhoto();
      if (!mountedRef.current) {
        return;
      }
      applyPickerOutcome(outcome);
    } catch {
      // Fallback defensivo: o serviço nunca deveria rejeitar, mas se
      // algo escapar o usuário ainda vê uma mensagem amigável.
      if (mountedRef.current) {
        setReceiptActionError(RECEIPT_CAMERA_FAILURE_MESSAGE);
        setCanOpenReceiptSettings(false);
      }
    }
  }, [applyPickerOutcome, picker]);

  const pickFromLibrary = useCallback(async () => {
    if (isSubmittingRef.current) {
      return;
    }
    try {
      const outcome = await picker.pickFromLibrary();
      if (!mountedRef.current) {
        return;
      }
      applyPickerOutcome(outcome);
    } catch {
      // Fallback defensivo: o serviço nunca deveria rejeitar, mas se
      // algo escapar o usuário ainda vê uma mensagem amigável.
      if (mountedRef.current) {
        setReceiptActionError(RECEIPT_LIBRARY_FAILURE_MESSAGE);
        setCanOpenReceiptSettings(false);
      }
    }
  }, [applyPickerOutcome, picker]);

  const removeReceipt = useCallback(() => {
    if (isSubmittingRef.current) {
      return;
    }
    setSelectedReceipt(null);
    setReceiptActionError(null);
    setCanOpenReceiptSettings(false);
    uploadedReceiptRef.current = null;
    form.setValue('receiptUri', '', { shouldValidate: false });
    form.clearErrors('receiptUri');
  }, [form]);

  const openReceiptSettings = useCallback(async () => {
    try {
      await picker.openSettings();
    } catch {
      // O serviço nunca deveria rejeitar; ainda assim o botão não pode
      // deixar promise rejeitada nem derrubar o app.
    }
  }, [picker]);

  const selectCategory = useCallback(
    (category: CreateExpenseFormValues['category']) => {
      form.setValue('category', category, { shouldValidate: true });
    },
    [form],
  );

  const selectCostCenter = useCallback(
    (costCenterId: string) => {
      form.setValue('costCenterId', costCenterId, { shouldValidate: true });
    },
    [form],
  );

  const selectExpenseDate = useCallback(
    (civilDate: string) => {
      form.setValue('expenseDate', civilDate, { shouldValidate: true });
    },
    [form],
  );

  /**
   * Ajuste imperativo de qualquer campo (usado pelos inputs controlados
   * da view e pelos testes da ViewModel; os seletores acima são só
   * açúcar para os campos de escolha única).
   */
  const setFieldValue = useCallback<UseFormSetValue<CreateExpenseFormValues>>(
    (name, value, options) => {
      form.setValue(name, value, { shouldValidate: true, ...options });
    },
    [form],
  );

  const retryCostCenters = useCallback(
    () => costCenterQuery.refetch(),
    [costCenterQuery],
  );

  const queueSubmission = useCallback(
    async (params: {
      values: CreateExpenseFormValues;
      receipt: ReceiptFile;
      idempotencyKey: string;
      receiptUrl?: string;
    }) => {
      if (!userId) {
        if (mountedRef.current) {
          setSubmitError(OFFLINE_SESSION_ERROR);
        }
        return;
      }
      if (mountedRef.current) {
        setSubmitStage('queueing');
      }
      let persisted: NewOfflineQueueItem['receipt'] | undefined;
      try {
        const localId = generateLocalId();
        persisted = await persistReceipt(params.receipt, localId);
        const draft = buildOfflineExpenseDraft(params.values);
        await enqueueExpense({
          id: localId,
          userId,
          idempotencyKey: params.idempotencyKey,
          receipt: persisted,
          draft,
          ...(params.receiptUrl ? { receiptUrl: params.receiptUrl } : {}),
        });
      } catch (error) {
        console.warn('Falha ao enfileirar despesa offline.', error);
        // Sem enqueue não há drain: a cópia do comprovante em
        // offline-receipts ficaria órfã. O erro amigável permanece no
        // formulário para retry manual.
        if (persisted) {
          try {
            deleteReceipt(persisted.uri);
          } catch (cleanupError) {
            console.warn(
              'Não foi possível apagar o comprovante após a falha no enqueue.',
              cleanupError,
            );
          }
        }
        if (mountedRef.current) {
          setSubmitError(OFFLINE_SAVE_ERROR);
        }
        return;
      }
      if (!mountedRef.current) {
        return;
      }
      setSelectedReceipt(null);
      setCanOpenReceiptSettings(false);
      uploadedReceiptRef.current = null;
      pendingIdempotencyRef.current = null;
      setSubmitError(null);
      form.reset(createExpenseFormDefaults(todayCivilDate));
      setQueuedOffline(true);
    },
    [
      deleteReceipt,
      enqueueExpense,
      form,
      generateLocalId,
      persistReceipt,
      todayCivilDate,
      userId,
    ],
  );

  const submitValidForm = useCallback(
    async (values: CreateExpenseFormValues) => {
      setSubmitError(null);
      setReceiptActionError(null);

      // O centro de custo precisa existir na lista ativa carregada.
      if (!costCenters.some((item) => item.id === values.costCenterId)) {
        form.setError('costCenterId', {
          message: COST_CENTER_REQUIRED_MESSAGE,
        });
        return;
      }
      const receipt = selectedReceipt;
      if (!receipt || receipt.uri !== values.receiptUri) {
        form.setError('receiptUri', {
          message: 'Anexe uma foto do comprovante.',
        });
        return;
      }

      let offline: boolean;
      try {
        offline = await isOffline();
      } catch {
        // NetInfo indisponível: tenta a rede e, se cair, enfileira no erro.
        offline = false;
      }
      if (!mountedRef.current) {
        return;
      }

      const idempotencyKeyFor = (fingerprint: string): string => {
        const pending = pendingIdempotencyRef.current;
        if (pending?.fingerprint === fingerprint) {
          return pending.key;
        }
        const key = generateIdempotencyKey();
        pendingIdempotencyRef.current = { fingerprint, key };
        return key;
      };

      if (offline) {
        const uploadedReceiptUrl =
          uploadedReceiptRef.current?.assetUri === receipt.uri
            ? uploadedReceiptRef.current.receiptUrl
            : null;
        if (uploadedReceiptUrl) {
          const input = buildCreateExpenseInput(values, uploadedReceiptUrl);
          await queueSubmission({
            values,
            receipt,
            idempotencyKey: idempotencyKeyFor(createPayloadFingerprint(input)),
            receiptUrl: uploadedReceiptUrl,
          });
          return;
        }
        await queueSubmission({
          values,
          receipt,
          idempotencyKey: generateIdempotencyKey(),
        });
        return;
      }

      let receiptUrl =
        uploadedReceiptRef.current?.assetUri === receipt.uri
          ? uploadedReceiptRef.current.receiptUrl
          : null;
      let idempotencyKey = '';

      try {
        if (!receiptUrl) {
          setSubmitStage('uploading');
          try {
            const upload = await uploadRepository.uploadReceipt(receipt);
            receiptUrl = upload.receiptUrl;
            uploadedReceiptRef.current = {
              assetUri: receipt.uri,
              receiptUrl: upload.receiptUrl,
            };
          } catch (uploadError) {
            if (isQueueableNetworkError(uploadError)) {
              await queueSubmission({
                values,
                receipt,
                idempotencyKey: generateIdempotencyKey(),
              });
              return;
            }
            // A chave de idempotência não é consumida: form, foto e
            // mensagens permanecem para um novo submit manual.
            if (mountedRef.current) {
              setSubmitError(receiptUploadErrorMessage(uploadError));
            }
            return;
          }
        }

        if (!mountedRef.current) {
          return;
        }

        const input = buildCreateExpenseInput(values, receiptUrl);
        const fingerprint = createPayloadFingerprint(input);
        idempotencyKey = idempotencyKeyFor(fingerprint);

        setSubmitStage('saving');
        const expense = await repository.create(input, idempotencyKey);

        // A desmontagem durante o envio (ex.: 401 redirecionando ao
        // login) encerra o fluxo sem tocar em estado/refs mortos.
        if (!mountedRef.current) {
          return;
        }

        // Sucesso: limpa foto, chave e formulário; invalida as listas e
        // expõe o id para a view navegar ao detalhe.
        setSelectedReceipt(null);
        setCanOpenReceiptSettings(false);
        uploadedReceiptRef.current = null;
        pendingIdempotencyRef.current = null;
        setSubmitError(null);
        form.reset(createExpenseFormDefaults(todayCivilDate));
        void queryClient.invalidateQueries({
          queryKey: expenseQueryKeys.lists(),
        });
        setCreatedExpenseId(expense.id);
      } catch (createError) {
        if (
          isQueueableNetworkError(createError) &&
          receiptUrl &&
          idempotencyKey
        ) {
          await queueSubmission({
            values,
            receipt,
            idempotencyKey,
            receiptUrl,
          });
          return;
        }
        if (!mountedRef.current) {
          return;
        }
        if (createError instanceof ApiError) {
          if (isIdempotencyConflictError(createError)) {
            // A chave pendente não é mais confiável: o próximo submit
            // gera outra.
            pendingIdempotencyRef.current = null;
          }
          if (
            createError.status === 400 &&
            createError.code === 'INVALID_RECEIPT_URL'
          ) {
            // O `receiptUrl` gravado não passou na validação: o próximo
            // submit reenvia o arquivo.
            uploadedReceiptRef.current = null;
          }
          if (createError.status === 404) {
            // Centro inativado/excluído entre o load e o submit: o
            // refetch renova a lista, mas a seleção atual já é inválida.
            // O erro vai só para o campo, sem repetir no banner.
            form.setError('costCenterId', {
              message: COST_CENTER_NOT_FOUND_MESSAGE,
            });
            void queryClient.invalidateQueries({
              queryKey: costCenterQueryKeys.all,
            });
            return;
          }
        }
        setSubmitError(createExpenseErrorMessage(createError, true));
      }
    },
    [
      costCenters,
      form,
      generateIdempotencyKey,
      isOffline,
      queryClient,
      queueSubmission,
      repository,
      selectedReceipt,
      todayCivilDate,
      uploadRepository,
    ],
  );

  const submit = useCallback(() => {
    // A guarda é síncrona, antes de qualquer await: o estado React
    // sozinho atrasa um render e deixaria passar o duplo toque.
    if (isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    void Promise.resolve(form.handleSubmit(submitValidForm)()).finally(() => {
      isSubmittingRef.current = false;
      if (mountedRef.current) {
        setIsSubmitting(false);
        setSubmitStage('idle');
      }
    });
  }, [form, submitValidForm]);

  // Erro inicial (sem cache em memória nem persistido): o picker mostra
  // o estado de erro/retry no lugar dos chips. Falha de rede sem cache
  // explica o pré-requisito real do fluxo offline — conectar uma vez
  // (login online ou Nova despesa com rede) para carregar os centros.
  // Erro de revalidação (com cache): os chips antigos continuam visíveis
  // e o picker ganha um aviso com retry. Falha de rede com cache
  // persistido devolve a lista gravada, então os chips aparecem mesmo
  // após `queryClient.clear()`.
  const isCostCenterError =
    costCenterQuery.isError && costCenterQuery.data === undefined;
  const isCostCenterRefreshError = costCenterQuery.isRefetchError;
  const costCenterApiErrorMessage =
    costCenterQuery.error instanceof ApiError && costCenterQuery.error.message
      ? costCenterQuery.error.message
      : COST_CENTER_ERROR_FALLBACK;
  const costCenterError = isCostCenterError
    ? isCostCenterNetworkFailure(costCenterQuery.error)
      ? COST_CENTER_OFFLINE_WITHOUT_CACHE_MESSAGE
      : costCenterApiErrorMessage
    : null;
  const costCenterRefreshError = isCostCenterRefreshError
    ? costCenterApiErrorMessage
    : null;

  return {
    // Formulário (react-hook-form).
    control: form.control,
    errors: form.formState.errors,
    todayCivilDate,
    // Centros de custo ativos.
    costCenters,
    isCostCenterLoading: costCenterQuery.isPending,
    isCostCenterError,
    costCenterError,
    isCostCenterRefreshError,
    costCenterRefreshError,
    costCenterEmptyMessage: COST_CENTER_EMPTY_MESSAGE,
    retryCostCenters,
    // Comprovante.
    selectedReceipt,
    receiptActionError,
    canOpenReceiptSettings,
    takePhoto,
    pickFromLibrary,
    removeReceipt,
    openReceiptSettings,
    // Seleção declarativa (chips/picker/data).
    selectCategory,
    selectCostCenter,
    selectExpenseDate,
    setFieldValue,
    // Envio.
    submit,
    isSubmitting,
    submitStage,
    submitError,
    createdExpenseId,
    queuedOffline,
  };
}
