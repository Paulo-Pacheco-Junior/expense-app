import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { UploadReceiptResponse } from '@expenseapp/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { MAX_RECEIPT_SIZE_BYTES, UploadsService } from './uploads.service.js';
import type { UploadedReceiptFile } from './uploads.service.js';

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('uploads')
@UseGuards(JwtAuthGuard)
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('receipt')
  @ApiOperation({
    summary:
      'Envia o comprovante e retorna o identificador/URL lógica; os bytes são servidos por GET /api/v1/expenses/:id/receipt',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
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
