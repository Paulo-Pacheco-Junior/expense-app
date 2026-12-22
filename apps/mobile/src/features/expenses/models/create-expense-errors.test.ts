import { ApiError } from '@/core/api/httpClient';
import {
  createExpenseErrorMessage,
  isQueueableNetworkError,
  receiptUploadErrorMessage,
} from './create-expense-errors';

function apiError(
  status: number,
  code: string,
  message = 'mensagem da API',
): ApiError {
  return new ApiError(status, code, message);
}

describe('receiptUploadErrorMessage', () => {
  it('mapeia 400 FILE_REQUIRED para foto obrigatória e INVALID_FILE_TYPE para formato', () => {
    expect(receiptUploadErrorMessage(apiError(400, 'FILE_REQUIRED'))).toBe(
      'Anexe uma foto do comprovante.',
    );
    expect(receiptUploadErrorMessage(apiError(400, 'INVALID_FILE_TYPE'))).toBe(
      'Formato não suportado. Use JPEG, PNG ou WebP.',
    );
  });

  it('mapeia 413 com e sem envelope para o limite de 5 MB', () => {
    expect(receiptUploadErrorMessage(apiError(413, 'FILE_TOO_LARGE'))).toBe(
      'O comprovante deve ter no máximo 5 MB.',
    );
    expect(receiptUploadErrorMessage(apiError(413, 'PAYLOAD_TOO_LARGE'))).toBe(
      'O comprovante deve ter no máximo 5 MB.',
    );
    expect(receiptUploadErrorMessage(apiError(413, 'HTTP_ERROR'))).toBe(
      'O comprovante deve ter no máximo 5 MB.',
    );
  });

  it('mantém as mensagens de rede/timeout do httpClient', () => {
    expect(
      receiptUploadErrorMessage(
        apiError(
          0,
          'NETWORK_ERROR',
          'Falha de conexão. Verifique sua internet e tente novamente.',
        ),
      ),
    ).toBe('Falha de conexão. Verifique sua internet e tente novamente.');
    expect(
      receiptUploadErrorMessage(
        apiError(0, 'TIMEOUT', 'A operação demorou demais. Tente novamente.'),
      ),
    ).toBe('A operação demorou demais. Tente novamente.');
  });

  it('exibe sessão expirada no 401', () => {
    expect(receiptUploadErrorMessage(apiError(401, 'UNAUTHORIZED'))).toBe(
      'Sua sessão expirou. Entre novamente.',
    );
  });

  it('usa fallback para 5xx, INVALID_RESPONSE e erros desconhecidos', () => {
    expect(receiptUploadErrorMessage(apiError(500, 'HTTP_ERROR'))).toBe(
      'Não foi possível enviar o comprovante. Tente novamente.',
    );
    expect(receiptUploadErrorMessage(apiError(200, 'INVALID_RESPONSE'))).toBe(
      'Não foi possível enviar o comprovante. Tente novamente.',
    );
    expect(receiptUploadErrorMessage(new Error('boom'))).toBe(
      'Não foi possível enviar o comprovante. Tente novamente.',
    );
  });
});

describe('createExpenseErrorMessage', () => {
  it('exibe sessão expirada no 401', () => {
    expect(createExpenseErrorMessage(apiError(401, 'UNAUTHORIZED'), true)).toBe(
      'Sua sessão expirou. Entre novamente.',
    );
  });

  it('mapeia 404 para centro de custo ausente', () => {
    expect(createExpenseErrorMessage(apiError(404, 'NOT_FOUND'), true)).toBe(
      'Centro de custo não encontrado ou inativo. Selecione outro centro de custo.',
    );
  });

  it('mapeia 409 de idempotência', () => {
    expect(
      createExpenseErrorMessage(
        apiError(409, 'IDEMPOTENCY_PAYLOAD_MISMATCH'),
        true,
      ),
    ).toBe('Não foi possível concluir o envio. Tente novamente.');
    expect(
      createExpenseErrorMessage(apiError(409, 'IDEMPOTENCY_KEY_REUSED'), true),
    ).toBe('Não foi possível concluir o envio. Tente novamente.');
    expect(
      createExpenseErrorMessage(
        apiError(409, 'IDEMPOTENCY_RESPONSE_INVALID'),
        true,
      ),
    ).toBe('Não foi possível concluir o envio. Tente novamente.');
    // Outros 409 não são conflito de idempotência.
    expect(createExpenseErrorMessage(apiError(409, 'OUTRO'), true)).toBe(
      'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
    );
  });

  it('no 400 usa a mensagem da API com fallback de validação', () => {
    expect(
      createExpenseErrorMessage(
        apiError(
          400,
          'VALIDATION_ERROR',
          'Título deve ter no mínimo 3 caracteres',
        ),
        true,
      ),
    ).toBe('Título deve ter no mínimo 3 caracteres');
    expect(
      createExpenseErrorMessage(apiError(400, 'VALIDATION_ERROR', ''), true),
    ).toBe(
      'Não foi possível validar a despesa. Revise os dados e tente novamente.',
    );
    expect(
      createExpenseErrorMessage(
        apiError(
          400,
          'INVALID_RECEIPT_URL',
          'URL do comprovante inválida. Envie o arquivo via upload e use a URL retornada.',
        ),
        true,
      ),
    ).toBe('Não foi possível anexar o comprovante. Tente novamente.');
    expect(
      createExpenseErrorMessage(apiError(400, 'INVALID_RECEIPT_URL', ''), true),
    ).toBe('Não foi possível anexar o comprovante. Tente novamente.');
  });

  it('sinaliza falha parcial na rede quando o comprovante já foi enviado', () => {
    expect(
      createExpenseErrorMessage(
        apiError(0, 'NETWORK_ERROR', 'Falha de conexão.'),
        true,
      ),
    ).toBe(
      'Comprovante enviado, mas não foi possível salvar a despesa. Verifique sua conexão e tente novamente.',
    );
    expect(
      createExpenseErrorMessage(
        apiError(0, 'NETWORK_ERROR', 'Falha de conexão.'),
        false,
      ),
    ).toBe('Falha de conexão.');
  });

  it('usa fallback de falha parcial para 5xx/desconhecido após upload', () => {
    expect(createExpenseErrorMessage(apiError(500, 'HTTP_ERROR'), true)).toBe(
      'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
    );
    expect(createExpenseErrorMessage(new Error('boom'), true)).toBe(
      'Comprovante enviado, mas não foi possível salvar a despesa. Tente novamente.',
    );
    expect(createExpenseErrorMessage(apiError(500, 'HTTP_ERROR'), false)).toBe(
      'Não foi possível salvar a despesa. Tente novamente.',
    );
    expect(createExpenseErrorMessage(new Error('boom'), false)).toBe(
      'Não foi possível salvar a despesa. Tente novamente.',
    );
  });
});

describe('isQueueableNetworkError', () => {
  it('aceita só NETWORK_ERROR e recusa timeout, 4xx e 5xx', () => {
    expect(
      isQueueableNetworkError(apiError(0, 'NETWORK_ERROR', 'Sem rede')),
    ).toBe(true);
    expect(isQueueableNetworkError(apiError(0, 'TIMEOUT', 'Demorou'))).toBe(
      false,
    );
    expect(
      isQueueableNetworkError(apiError(400, 'VALIDATION', 'Inválido')),
    ).toBe(false);
    expect(isQueueableNetworkError(apiError(500, 'HTTP_ERROR'))).toBe(false);
    expect(isQueueableNetworkError(new Error('offline'))).toBe(false);
  });
});
