import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Env } from './env.js';

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

export interface StorableFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export interface StorageProvider {
  /**
   * Persist a receipt file and return its logical receipt URL/identifier.
   * Bytes are served by GET /api/v1/expenses/:id/receipt, not by this URL.
   */
  saveReceipt(file: StorableFile): Promise<string>;
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Local filesystem storage for development.
 * Files are written to `apps/api/uploads/receipts` and the returned value is
 * the logical `receiptUrl` (not a public download URL); bytes are served by
 * `GET /api/v1/expenses/:id/receipt`.
 */
@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly uploadsRoot: string;
  private readonly apiPublicUrl: string;

  constructor(config: ConfigService<Env, true>) {
    this.uploadsRoot = path.resolve(process.cwd(), 'uploads');
    this.apiPublicUrl = config
      .get('API_PUBLIC_URL', { infer: true })
      .replace(/\/+$/, '');
  }

  async saveReceipt(file: StorableFile): Promise<string> {
    const extension = MIME_EXTENSIONS[file.mimetype];
    if (!extension) {
      throw new Error(`Formato de arquivo não suportado: ${file.mimetype}`);
    }

    const receiptsDir = path.join(this.uploadsRoot, 'receipts');
    await mkdir(receiptsDir, { recursive: true });

    const filename = `${randomUUID()}.${extension}`;
    await writeFile(path.join(receiptsDir, filename), file.buffer);

    return `${this.apiPublicUrl}/uploads/receipts/${filename}`;
  }
}
