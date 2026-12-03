import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { UploadReceiptResponse } from '@expenseapp/shared';
import { AppError } from '../../common/errors/app.error.js';
import { STORAGE_PROVIDER } from '../../config/storage.js';
import type { StorageProvider } from '../../config/storage.js';

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export interface UploadedReceiptFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

@Injectable()
export class UploadsService {
  constructor(
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: StorageProvider,
  ) {}

  async uploadReceipt(
    file: UploadedReceiptFile | undefined,
  ): Promise<UploadReceiptResponse> {
    if (!file || file.size === 0) {
      throw new AppError(
        'Arquivo do comprovante é obrigatório',
        HttpStatus.BAD_REQUEST,
        'FILE_REQUIRED',
      );
    }

    if (
      !ALLOWED_RECEIPT_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number],
      )
    ) {
      throw new AppError(
        'Formato de arquivo não suportado. Envie JPEG, PNG ou WebP.',
        HttpStatus.BAD_REQUEST,
        'INVALID_FILE_TYPE',
        { allowedMimeTypes: [...ALLOWED_RECEIPT_MIME_TYPES] },
      );
    }

    if (file.size > MAX_RECEIPT_SIZE_BYTES) {
      throw new AppError(
        'O comprovante deve ter no máximo 5 MB',
        HttpStatus.PAYLOAD_TOO_LARGE,
        'FILE_TOO_LARGE',
        { maxBytes: MAX_RECEIPT_SIZE_BYTES },
      );
    }

    const receiptUrl = await this.storageProvider.saveReceipt(file);

    return { receiptUrl };
  }
}
