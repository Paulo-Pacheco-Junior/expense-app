import { resetHttpClientCallbacks } from '@/core/api/httpClient';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

afterEach(() => {
  mockSecureStore.clear();
  resetHttpClientCallbacks();
});
