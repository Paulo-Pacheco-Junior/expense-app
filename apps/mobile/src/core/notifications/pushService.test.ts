import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { getExpoPushToken } from './pushService';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: null,
    easConfig: undefined,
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
    Constants.easConfig = undefined;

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
    Constants.easConfig = undefined;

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
