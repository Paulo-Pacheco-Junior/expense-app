import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, of } from 'rxjs';
import type { AuthenticatedUser } from '../../modules/auth/authenticated-user.interface.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  IDEMPOTENCY_HEADER,
  idempotencyCutoff,
  isIdempotencyKeyExpired,
  readIdempotencyKey,
} from './idempotency.js';

export {
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  IDEMPOTENCY_TTL_MS,
  readIdempotencyKey,
} from './idempotency.js';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const request = http.getRequest<
      Request & { user?: AuthenticatedUser }
    >();
    const response = http.getResponse<Response>();
    const key = readIdempotencyKey(request.headers[IDEMPOTENCY_HEADER]);
    const organizationId = request.user?.organizationId;

    if (!key || !organizationId) {
      return next.handle();
    }

    const existing = await this.prisma.idempotencyKey.findUnique({
      where: {
        organizationId_key: {
          organizationId,
          key,
        },
      },
    });

    if (!existing) {
      return next.handle();
    }

    if (isIdempotencyKeyExpired(existing.createdAt)) {
      await this.prisma.idempotencyKey.deleteMany({
        where: {
          id: existing.id,
          createdAt: { lt: idempotencyCutoff() },
        },
      });
      return next.handle();
    }

    response.status(existing.statusCode);
    return of(existing.responseBody);
  }
}
