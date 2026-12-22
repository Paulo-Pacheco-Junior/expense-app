import { ApiError } from '@/core/api/httpClient';

/**
 * Mapeamento puro de erros de rede/repositório para mensagens amigáveis
 * do fluxo de criação de despesa. A sessão expirada (401) é tratada pelo
 * callback global do `httpClient` (limpeza + redirect); aqui só sobra a
 * mensagem para o banner.
 */

export const SESSION_EXPIRED_MESSAGE = 'Sua sessão expirou. Entre novamente.';
export const RECEIPT_UPLOAD_FALLBACK_MESSAGE =
  'Não foi possível enviar o comprovante. Tente novamente.';
export const RECEIPT_AFTER_UPLOAD_FALLBACK_MESSAGE =
  'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.';
export const RECEIPT_AFTER_UPLOAD_NETWORK_MESSAGE =
  'Comprovante enviado, mas não foi possível salvar a despesa. Verifique sua conexão e tente novamente.';
export const CREATE_FALLBACK_MESSAGE =
  'Não foi possível salvar a despesa. Tente novamente.';
export const CREATE_NETWORK_FALLBACK_MESSAGE =
  'Não foi possível salvar a despesa. Verifique sua conexão e tente novamente.';
export const CREATE_VALIDATION_FALLBACK_MESSAGE =
  'Não foi possível validar a despesa. Revise os dados e tente novamente.';
export const COST_CENTER_NOT_FOUND_MESSAGE =
  'Centro de custo não encontrado ou inativo. Selecione outro centro de custo.';
export const INVALID_RECEIPT_URL_MESSAGE =
  'Não foi possível anexar o comprovante. Tente novamente.';
export const IDEMPOTENCY_CONFLICT_MESSAGE =
  'Não foi possível concluir o envio. Tente novamente.';
/**
 * Variante da fila offline: a `Idempotency-Key` nasce no enqueue, então
 * um 409 significa que a chave não é mais confiável e retentá-la só
 * repete o conflito. O item vira `failed` definitivo — a orientação é
 * descartar e criar a despesa de novo.
 */
export const OFFLINE_IDEMPOTENCY_CONFLICT_MESSAGE =
  'Não foi possível sincronizar esta despesa (conflito de envio). Descarte e crie a despesa novamente.';

/**
 * Códigos de 409 em que a chave de idempotência pendente não é mais
 * confiável (payload divergente, chave reutilizada ou replay de resposta
 * inválido — todos instruem usar uma chave nova). Único predicado do app:
 * a ViewModel o reutiliza para limpar a chave pendente.
 */
/**
 * Só falha de rede entra na fila. Timeout, 4xx e 5xx ficam no formulário
 * para o usuário decidir — timeout pode ser lentidão, não ausência de rede.
 */
export function isQueueableNetworkError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 0 &&
    error.code === 'NETWORK_ERROR'
  );
}

export function isIdempotencyConflictError(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status !== 409) {
    return false;
  }
  return [
    'IDEMPOTENCY_PAYLOAD_MISMATCH',
    'IDEMPOTENCY_KEY_REUSED',
    'IDEMPOTENCY_RESPONSE_INVALID',
  ].includes(error.code);
}

/** Mensagens do estágio de upload (`POST /uploads/receipt`). */
export function receiptUploadErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return SESSION_EXPIRED_MESSAGE;
    }
    if (error.status === 400 && error.code === 'FILE_REQUIRED') {
      return 'Anexe uma foto do comprovante.';
    }
    if (error.status === 400 && error.code === 'INVALID_FILE_TYPE') {
      return 'Formato não suportado. Use JPEG, PNG ou WebP.';
    }
    if (error.status === 413) {
      return 'O comprovante deve ter no máximo 5 MB.';
    }
    // Rede/timeout mantêm as mensagens do httpClient.
    if (error.status === 0 && error.message) {
      return error.message;
    }
  }
  return RECEIPT_UPLOAD_FALLBACK_MESSAGE;
}

/**
 * Mensagens do estágio de criação (`POST /expenses`).
 * `receiptSent` distingue a falha parcial (comprovante já no servidor,
 * despesa não salva) da falha antes de qualquer upload.
 */
export function createExpenseErrorMessage(
  error: unknown,
  receiptSent: boolean,
): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return SESSION_EXPIRED_MESSAGE;
    }
    if (error.status === 404) {
      return COST_CENTER_NOT_FOUND_MESSAGE;
    }
    if (isIdempotencyConflictError(error)) {
      return IDEMPOTENCY_CONFLICT_MESSAGE;
    }
    if (error.status === 400) {
      if (error.code === 'INVALID_RECEIPT_URL') {
        return INVALID_RECEIPT_URL_MESSAGE;
      }
      return error.message || CREATE_VALIDATION_FALLBACK_MESSAGE;
    }
    if (error.status === 0 && error.message) {
      return receiptSent ? RECEIPT_AFTER_UPLOAD_NETWORK_MESSAGE : error.message;
    }
  }
  if (receiptSent) {
    return RECEIPT_AFTER_UPLOAD_FALLBACK_MESSAGE;
  }
  return CREATE_FALLBACK_MESSAGE;
}
