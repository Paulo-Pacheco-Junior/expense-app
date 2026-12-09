import type { PipeTransform } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { AppError } from '../errors/app.error.js';

/**
 * Validates and coerces an incoming value using a shared Zod schema.
 * Invalid payloads become the standard API error shape with 400 status.
 */
export class ZodValidationPipe<
  TSchema extends z.ZodType,
> implements PipeTransform {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.infer<TSchema> {
    const parsed = this.schema.safeParse(value);

    if (!parsed.success) {
      throw new AppError(
        'Dados inválidos',
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        z.flattenError(parsed.error),
      );
    }

    return parsed.data;
  }
}
