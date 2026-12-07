import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp } from '../../../src/app.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { assertTestDatabase } from '../../setup/test-env.js';

export async function startTestApp(): Promise<NestExpressApplication> {
  assertTestDatabase();
  const app = await createApp();
  await app.init();
  return app;
}

export function prismaOf(app: NestExpressApplication): PrismaService {
  return app.get(PrismaService);
}

export async function resetTransactionalData(
  prisma: PrismaService,
): Promise<void> {
  assertTestDatabase();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "IdempotencyKey", "Expense" RESTART IDENTITY CASCADE',
  );
}

export function receiptFileFromUrl(receiptUrl: string): string | null {
  const marker = '/uploads/receipts/';
  const index = receiptUrl.indexOf(marker);
  if (index === -1) {
    return null;
  }

  const filename = receiptUrl.slice(index + marker.length).split('?')[0] ?? '';
  if (!filename || filename.includes('..') || filename.includes('/')) {
    return null;
  }

  return path.resolve(process.cwd(), 'uploads', 'receipts', filename);
}

export async function removeReceiptFiles(urls: string[]): Promise<void> {
  await Promise.all(
    urls.map(async (url) => {
      const file = receiptFileFromUrl(url);
      if (file) {
        await rm(file, { force: true });
      }
    }),
  );
}
