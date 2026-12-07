import { Module } from '@nestjs/common';
import { IdempotencyCleanupService } from '../../common/interceptors/idempotency-cleanup.service.js';
import { PushNotificationService } from '../../services/push-notification.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ExpensesController } from './expenses.controller.js';
import { ExpensesService } from './expenses.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ExpensesController],
  providers: [
    ExpensesService,
    IdempotencyCleanupService,
    PushNotificationService,
  ],
})
export class ExpensesModule {}
