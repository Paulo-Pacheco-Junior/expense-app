import { Injectable, Logger } from '@nestjs/common';
import type { ExpenseStatus } from '@expenseapp/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_PUSH_TIMEOUT_MS = 2_000;

@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async notifyExpenseStatusChange(params: {
    userId: string;
    organizationId: string;
    expenseId: string;
    expoPushToken: string | null | undefined;
    title: string;
    status: ExpenseStatus;
    rejectionReason?: string | null;
  }): Promise<void> {
    if (!params.expoPushToken) {
      return;
    }

    const message = this.buildMessage(params);

    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          {
            to: params.expoPushToken,
            sound: 'default',
            title: message.title,
            body: message.body,
            channelId: 'default',
            data: { expenseId: params.expenseId },
          },
        ]),
        signal: AbortSignal.timeout(EXPO_PUSH_TIMEOUT_MS),
      });

      const payload = (await response.json().catch(() => null)) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      } | null;

      if (!response.ok) {
        this.logger.warn(
          `Expo Push API retornou ${response.status} ao notificar despesa`,
        );
        return;
      }

      const ticket = payload?.data?.[0];
      if (ticket?.details?.error === 'DeviceNotRegistered') {
        await this.clearStalePushToken(
          params.userId,
          params.organizationId,
          params.expoPushToken,
        );
      }
    } catch (error) {
      this.logger.error(
        'Falha ao enviar push notification; a operação financeira não será revertida',
        error instanceof Error ? error.stack : error,
      );
    }
  }

  private async clearStalePushToken(
    userId: string,
    organizationId: string,
    expoPushToken: string,
  ): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId, organizationId, expoPushToken },
      data: { expoPushToken: null },
    });
  }

  private buildMessage(params: {
    title: string;
    status: ExpenseStatus;
    rejectionReason?: string | null;
  }): { title: string; body: string } {
    switch (params.status) {
      case 'APPROVED':
        return {
          title: 'Despesa aprovada',
          body: `Sua despesa "${params.title}" foi aprovada.`,
        };
      case 'REJECTED':
        return {
          title: 'Despesa rejeitada',
          body: params.rejectionReason
            ? `Sua despesa "${params.title}" foi rejeitada: ${params.rejectionReason}`
            : `Sua despesa "${params.title}" foi rejeitada.`,
        };
      case 'PAID':
        return {
          title: 'Despesa paga',
          body: `Sua despesa "${params.title}" foi marcada como paga.`,
        };
      default:
        return {
          title: 'Atualização de despesa',
          body: `Sua despesa "${params.title}" foi atualizada.`,
        };
    }
  }
}
