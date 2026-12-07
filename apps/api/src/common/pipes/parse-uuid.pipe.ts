import { HttpStatus, Injectable, PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../errors/app.error.js';

const uuidSchema = z.string().uuid();

@Injectable()
export class ParseUuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!uuidSchema.safeParse(value).success) {
      throw new AppError(
        'Identificador inválido',
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
      );
    }

    return value;
  }
}
