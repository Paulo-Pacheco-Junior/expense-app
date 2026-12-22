import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyManager } from '@tanstack/react-query';
import { resetHttpClientCallbacks } from '@/core/api/httpClient';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('@react-native-async-storage/async-storage', () =>
  // O mock oficial do AsyncStorage só é publicado como CommonJS.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
    })),
    addEventListener: jest.fn(() => jest.fn()),
  },
}));

jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    exists = false;

    constructor(...parts: unknown[]) {
      this.uri = parts
        .map((part) =>
          part && typeof part === 'object' && 'uri' in part
            ? String((part as { uri: string }).uri)
            : String(part),
        )
        .join('/');
    }

    create(): void {
      this.exists = true;
    }
  }

  class File {
    uri: string;
    exists = false;

    constructor(...parts: unknown[]) {
      this.uri = parts
        .map((part) =>
          part && typeof part === 'object' && 'uri' in part
            ? String((part as { uri: string }).uri)
            : String(part),
        )
        .join('/');
    }

    async copy(): Promise<void> {
      this.exists = true;
    }

    delete(): void {
      this.exists = false;
    }
  }

  return {
    Directory,
    File,
    Paths: { document: new Directory('file://documents') },
  };
});

// O QueryClient agenda rerenders via setTimeout; em testes isso dispara
// avisos de act(...) se o scheduler não for síncrono.
notifyManager.setScheduler((callback) => {
  callback();
});

const mockSecureStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn((key: string) =>
    Promise.resolve(mockSecureStore.get(key) ?? null),
  ),
  setItemAsync: jest.fn((key: string, value: string) => {
    mockSecureStore.set(key, value);
    return Promise.resolve();
  }),
  deleteItemAsync: jest.fn((key: string) => {
    mockSecureStore.delete(key);
    return Promise.resolve();
  }),
}));

afterEach(async () => {
  mockSecureStore.clear();
  resetHttpClientCallbacks();
  await AsyncStorage.clear();
});
