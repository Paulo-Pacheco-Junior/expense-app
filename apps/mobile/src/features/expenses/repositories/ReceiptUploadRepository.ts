import { uploadReceiptResponseSchema } from '@expenseapp/shared';
import type { UploadReceiptResponse } from '@expenseapp/shared';
import { apiRequest } from '@/core/api/httpClient';
import type { ReceiptFile } from '../models/receipt-upload';

export interface ReceiptUploadRepository {
  /**
   * Envia o comprovante em `multipart/form-data` (campo `file`). O
   * `httpClient` não define `Content-Type` para `FormData` — o boundary
   * é gerado pelo runtime nativo.
   */
  uploadReceipt(file: ReceiptFile): Promise<UploadReceiptResponse>;
}

export const receiptUploadRepository: ReceiptUploadRepository = {
  uploadReceipt: (file) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as unknown as Blob);

    return apiRequest('/uploads/receipt', uploadReceiptResponseSchema, {
      method: 'POST',
      body: formData,
      // Arquivos de até 5 MB em redes móveis podem passar dos 10 s
      // padrão das chamadas JSON.
      timeoutMs: 60_000,
    });
  },
};
