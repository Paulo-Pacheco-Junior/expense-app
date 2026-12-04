import { Injectable, Logger } from '@nestjs/common';
import type { ExpenseStatus } from '@expenseapp/shared';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

@Injectable()
export class PushNotificationService {
  private readonly logger = new Logger(PushNotificationService.name);

  async notifyExpenseStatusChange(params: {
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
          },
        ]),
      });

      if (!response.ok) {
        this.logger.warn(
          `Expo Push API retornou ${response.status} ao notificar despesa`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Falha ao enviar push notification; a operação financeira não será revertida',
        error instanceof Error ? error.stack : error,
      );
    }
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
