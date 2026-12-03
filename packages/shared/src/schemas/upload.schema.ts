import { z } from 'zod';

export const uploadReceiptResponseSchema = z.object({
  receiptUrl: z.string().trim().min(1, 'URL do comprovante é obrigatória'),
});

export type UploadReceiptResponse = z.infer<typeof uploadReceiptResponseSchema>;
