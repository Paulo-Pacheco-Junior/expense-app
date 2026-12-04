import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  IDEMPOTENCY_SWEEP_INTERVAL_MS,
  idempotencyCutoff,
} from './idempotency.js';

@Injectable()
export class IdempotencyCleanupService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(IdempotencyCleanupService.name);
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    void this.purgeExpired();
    this.timer = setInterval(() => {
      void this.purgeExpired();
    }, IDEMPOTENCY_SWEEP_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async purgeExpired(now = new Date()): Promise<number> {
    try {
      const result = await this.prisma.idempotencyKey.deleteMany({
        where: { createdAt: { lt: idempotencyCutoff(now) } },
      });

      if (result.count > 0) {
        this.logger.log(
          `Removidas ${result.count} chaves de idempotência expiradas`,
        );
      }

      return result.count;
    } catch (error) {
      this.logger.error(
        'Falha ao limpar chaves de idempotência expiradas',
        error instanceof Error ? error.stack : error,
      );
      return 0;
    }
  }
}
