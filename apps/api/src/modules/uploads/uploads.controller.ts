import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { UploadReceiptResponse } from '@expenseapp/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import {
  MAX_RECEIPT_SIZE_BYTES,
  UploadsService,
} from './uploads.service.js';
import type { UploadedReceiptFile } from './uploads.service.js';

@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('receipt')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_RECEIPT_SIZE_BYTES, files: 1 },
    }),
  )
  uploadReceipt(
    @UploadedFile() file: UploadedReceiptFile | undefined,
  ): Promise<UploadReceiptResponse> {
    return this.uploadsService.uploadReceipt(file);
  }
}
