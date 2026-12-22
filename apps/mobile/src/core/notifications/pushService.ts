import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import type { Notification, NotificationResponse } from 'expo-notifications';
import { Platform } from 'react-native';
import { z } from 'zod';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function getExpoPushToken(): Promise<string | null> {
  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (typeof projectId !== 'string' || projectId.length === 0) {
      console.warn('Push ignorado: projectId do EAS não configurado.');
      return null;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const currentPermissions = await Notifications.getPermissionsAsync();
    let status = currentPermissions.status;
    if (status !== 'granted') {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') {
      console.warn('Push ignorado: permissão de notificação não concedida.');
      return null;
    }

    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    return token.data;
  } catch (error) {
    console.warn('Não foi possível registrar o token de push.', error);
    return null;
  }
}

const expenseIdSchema = z.uuid();

/** `data.expenseId` só navega quando é um UUID. Payload estranho cai na lista. */
export function readPushExpenseId(data: unknown): string | null {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const parsed = expenseIdSchema.safeParse(
    (data as { expenseId?: unknown }).expenseId,
  );
  return parsed.success ? parsed.data : null;
}

export type ExpensePushEvent =
  | { type: 'received'; expenseId: string | null }
  | { type: 'response'; expenseId: string | null };

function responseIdentity(response: NotificationResponse): string {
  return response.notification.request.identifier;
}

/**
 * Foreground (`received`) e toque (`response`), incluindo o cold start
 * via `getLastNotificationResponseAsync`. Ao tratar essa última resposta,
 * `clearLastNotificationResponse` impede que o próximo processo navegue
 * de novo. O mesmo identifier não dispara a navegação duas vezes na sessão.
 */
export function subscribeToExpensePushEvents(
  listener: (event: ExpensePushEvent) => void,
): () => void {
  const seenResponses = new Set<string>();

  const emitReceived = (notification: Notification) => {
    listener({
      type: 'received',
      expenseId: readPushExpenseId(notification.request.content.data),
    });
  };

  const emitResponse = (response: NotificationResponse) => {
    const identity = responseIdentity(response);
    if (seenResponses.has(identity)) {
      return;
    }
    seenResponses.add(identity);
    listener({
      type: 'response',
      expenseId: readPushExpenseId(response.notification.request.content.data),
    });
  };

  const receivedSubscription =
    Notifications.addNotificationReceivedListener(emitReceived);
  const responseSubscription =
    Notifications.addNotificationResponseReceivedListener(emitResponse);

  let cancelled = false;
  void Notifications.getLastNotificationResponseAsync()
    .then((last) => {
      if (cancelled || !last) {
        return;
      }
      emitResponse(last);
      Notifications.clearLastNotificationResponse();
    })
    .catch((error: unknown) => {
      console.warn('Não foi possível ler a última notificação.', error);
    });

  return () => {
    cancelled = true;
    receivedSubscription.remove();
    responseSubscription.remove();
  };
}
