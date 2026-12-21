import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CostCenterDTO } from '@expenseapp/shared';
import { uuid } from 'expo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm, type UseFormSetValue } from 'react-hook-form';
import { ApiError } from '@/core/api/httpClient';
import { shouldRetryApiQuery } from '@/core/api/queryRetry';
import { getTodayCivilDate } from '@/core/format/date';
import {
  COST_CENTER_NOT_FOUND_MESSAGE,
  createExpenseErrorMessage,
  isIdempotencyConflictError,
  receiptUploadErrorMessage,
} from '../models/create-expense-errors';
import {
  buildCreateExpenseInput,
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
import type {
  ReceiptPickerOutcome,
  ReceiptPickerService,
} from '../services/receiptPicker';
import {
  RECEIPT_CAMERA_FAILURE_MESSAGE,
  RECEIPT_LIBRARY_FAILURE_MESSAGE,
  receiptPickerService,
} from '../services/receiptPicker';

export type CreateExpenseSubmitStage = 'idle' | 'uploading' | 'saving';

const COST_CENTER_ERROR_FALLBACK =
  'Não foi possível carregar os centros de custo. Tente novamente.';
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
  now?: () => Date;
};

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
 * captura do comprovante e o fluxo upload → create com idempotência.
 *
 * Invariantes:
 * - a `Idempotency-Key` só nasce depois de um upload bem-sucedido e é
 *   reutilizada enquanto o fingerprint do payload final (incluindo o
 *   `receiptUrl`) não mudar;
 * - falha de create preserva foto, formulário e `receiptUrl` — o retry
 *   manual pula o upload e repete a mesma chave;
 * - `isSubmittingRef` impede duplo toque no mesmo tick e durante o envio.
 */
export function useCreateExpenseViewModel(
  deps: UseCreateExpenseViewModelDeps = {},
) {
  const {
    repository = expenseRepository,
    costCenterRepository: costCentersSource = costCenterRepository,
    uploadRepository = receiptUploadRepository,
    picker = receiptPickerService,
    generateIdempotencyKey = defaultGenerateIdempotencyKey,
    now = defaultNow,
  } = deps;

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
    queryFn: () => costCentersSource.list(),
    retry: shouldRetryApiQuery,
  });
  const costCenters: CostCenterDTO[] = costCenterQuery.data ?? [];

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

      let receiptUrl =
        uploadedReceiptRef.current?.assetUri === receipt.uri
          ? uploadedReceiptRef.current.receiptUrl
          : null;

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
        let idempotencyKey: string;
        if (pendingIdempotencyRef.current?.fingerprint === fingerprint) {
          idempotencyKey = pendingIdempotencyRef.current.key;
        } else {
          idempotencyKey = generateIdempotencyKey();
          pendingIdempotencyRef.current = { fingerprint, key: idempotencyKey };
        }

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
      queryClient,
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

  // Erro inicial (sem cache): o picker mostra o estado de erro/retry no
  // lugar dos chips. Erro de revalidação (com cache): os chips antigos
  // continuam visíveis e o picker ganha um aviso com retry.
  const isCostCenterError =
    costCenterQuery.isError && costCenterQuery.data === undefined;
  const isCostCenterRefreshError = costCenterQuery.isRefetchError;
  const costCenterErrorMessage =
    costCenterQuery.error instanceof ApiError && costCenterQuery.error.message
      ? costCenterQuery.error.message
      : COST_CENTER_ERROR_FALLBACK;

  return {
    // Formulário (react-hook-form).
    control: form.control,
    errors: form.formState.errors,
    todayCivilDate,
    // Centros de custo ativos.
    costCenters,
    isCostCenterLoading: costCenterQuery.isPending,
    isCostCenterError,
    costCenterError: isCostCenterError ? costCenterErrorMessage : null,
    isCostCenterRefreshError,
    costCenterRefreshError: isCostCenterRefreshError
      ? costCenterErrorMessage
      : null,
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
  };
}
