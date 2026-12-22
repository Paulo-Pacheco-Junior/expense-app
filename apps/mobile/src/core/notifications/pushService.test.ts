import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {
  getExpoPushToken,
  readPushExpenseId,
  subscribeToExpensePushEvents,
} from './pushService';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: null,
    easConfig: null,
  },
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({
    remove: jest.fn(),
  })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  clearLastNotificationResponse: jest.fn(),
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

const projectId = '11111111-1111-4111-8111-111111111111';

function permission(status: Notifications.PermissionStatus) {
  return {
    status,
    granted: status === Notifications.PermissionStatus.GRANTED,
    canAskAgain: true,
    expires: 'never' as const,
  };
}

describe('getExpoPushToken', () => {
  beforeEach(() => {
    Constants.expoConfig = {
      name: 'ExpenseApp',
      slug: 'expense-app',
      extra: { eas: { projectId } },
    };
    Constants.easConfig = null;

    jest
      .mocked(Notifications.setNotificationChannelAsync)
      .mockResolvedValue(null);
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permission(Notifications.PermissionStatus.GRANTED));
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue(permission(Notifications.PermissionStatus.GRANTED));
    jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({
      data: 'ExponentPushToken[abc]',
      type: 'expo',
    });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna null sem projectId', async () => {
    Constants.expoConfig = null;
    Constants.easConfig = null;

    await expect(getExpoPushToken()).resolves.toBeNull();

    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('retorna null quando a permissão é negada', async () => {
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue(permission(Notifications.PermissionStatus.DENIED));
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue(permission(Notifications.PermissionStatus.DENIED));

    await expect(getExpoPushToken()).resolves.toBeNull();

    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('configura o canal Android e retorna token.data em caso de sucesso', async () => {
    await expect(getExpoPushToken()).resolves.toBe('ExponentPushToken[abc]');

    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'default',
      {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      },
    );
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId,
    });
  });

  it('retorna null quando ocorre uma exceção', async () => {
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockRejectedValue(new Error('Push indisponível'));

    await expect(getExpoPushToken()).resolves.toBeNull();

    expect(console.warn).toHaveBeenCalledWith(
      'Não foi possível registrar o token de push.',
      expect.any(Error),
    );
  });
});

const EXPENSE_ID = '11111111-1111-4111-8111-111111111111';

function notification(data: unknown, identifier = 'push-1') {
  return {
    date: 0,
    request: {
      identifier,
      content: { data },
    },
  };
}

describe('readPushExpenseId', () => {
  it('aceita apenas UUID em data.expenseId', () => {
    expect(readPushExpenseId({ expenseId: EXPENSE_ID })).toBe(EXPENSE_ID);
    expect(readPushExpenseId({ expenseId: 'nao-e-uuid' })).toBeNull();
    expect(readPushExpenseId(null)).toBeNull();
    expect(readPushExpenseId({ outro: EXPENSE_ID })).toBeNull();
  });
});

describe('subscribeToExpensePushEvents', () => {
  it('entrega recebimento e toque, e ignora o cold start repetido', async () => {
    const listener = jest.fn();
    let onReceived: (event: ReturnType<typeof notification>) => void = () =>
      undefined;
    let onResponse: (response: {
      notification: ReturnType<typeof notification>;
    }) => void = () => undefined;

    jest
      .mocked(Notifications.addNotificationReceivedListener)
      .mockImplementation((callback) => {
        onReceived = callback as typeof onReceived;
        return { remove: jest.fn() };
      });
    jest
      .mocked(Notifications.addNotificationResponseReceivedListener)
      .mockImplementation((callback) => {
        onResponse = callback as typeof onResponse;
        return { remove: jest.fn() };
      });
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockResolvedValue({
        notification: notification({ expenseId: EXPENSE_ID }, 'cold') as never,
        actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
      });

    const unsubscribe = subscribeToExpensePushEvents(listener);
    onReceived(notification({ expenseId: EXPENSE_ID }, 'fg'));
    onResponse({
      notification: notification({ expenseId: 'invalido' }, 'tap'),
    });

    await waitForPush();

    expect(listener).toHaveBeenCalledWith({
      type: 'received',
      expenseId: EXPENSE_ID,
    });
    expect(listener).toHaveBeenCalledWith({
      type: 'response',
      expenseId: null,
    });
    expect(listener).toHaveBeenCalledWith({
      type: 'response',
      expenseId: EXPENSE_ID,
    });

    onResponse({
      notification: notification({ expenseId: EXPENSE_ID }, 'cold'),
    });
    const responseCalls = listener.mock.calls.filter(
      (call) => call[0].type === 'response' && call[0].expenseId === EXPENSE_ID,
    );
    expect(responseCalls).toHaveLength(1);
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(
      1,
    );
    unsubscribe();
  });

  it('limpa o cold start e o subscribe seguinte não reemite', async () => {
    const listener = jest.fn();
    let last: {
      notification: ReturnType<typeof notification>;
      actionIdentifier: string;
    } | null = {
      notification: notification({ expenseId: EXPENSE_ID }, 'cold'),
      actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    };

    jest.mocked(Notifications.getLastNotificationResponseAsync).mockClear();
    jest.mocked(Notifications.clearLastNotificationResponse).mockClear();
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockImplementation(async () => last as never);
    jest
      .mocked(Notifications.clearLastNotificationResponse)
      .mockImplementation(() => {
        last = null;
      });

    const firstUnsubscribe = subscribeToExpensePushEvents(listener);
    await waitForPush();

    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalledTimes(
      1,
    );
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({
      type: 'response',
      expenseId: EXPENSE_ID,
    });
    firstUnsubscribe();

    listener.mockClear();
    const secondUnsubscribe = subscribeToExpensePushEvents(listener);
    await waitForPush();

    expect(listener).not.toHaveBeenCalled();
    secondUnsubscribe();
  });

  it('não emite o cold start se o unsubscribe ocorrer antes do resolve', async () => {
    const listener = jest.fn();
    let resolveLast: (
      value: Notifications.NotificationResponse | null,
    ) => void = () => undefined;
    jest.mocked(Notifications.getLastNotificationResponseAsync).mockClear();
    jest.mocked(Notifications.clearLastNotificationResponse).mockClear();
    jest
      .mocked(Notifications.getLastNotificationResponseAsync)
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveLast = resolve;
          }),
      );

    const unsubscribe = subscribeToExpensePushEvents(listener);
    unsubscribe();

    resolveLast({
      notification: notification({ expenseId: EXPENSE_ID }, 'cold') as never,
      actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    });
    await waitForPush();

    expect(listener).not.toHaveBeenCalled();
    expect(Notifications.clearLastNotificationResponse).not.toHaveBeenCalled();
  });
});

function waitForPush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
