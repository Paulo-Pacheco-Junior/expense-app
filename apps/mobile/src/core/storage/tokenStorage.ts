import { authUserSchema } from '@expenseapp/shared';
import type { AuthUser } from '@expenseapp/shared';
import * as SecureStore from 'expo-secure-store';

export const SESSION_STORAGE_KEYS = {
  accessToken: 'expenseapp.access-token',
  user: 'expenseapp.auth-user',
} as const;

export type StoredSession = {
  accessToken: string;
  user: AuthUser;
};

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(SESSION_STORAGE_KEYS.accessToken),
    SecureStore.deleteItemAsync(SESSION_STORAGE_KEYS.user),
  ]);
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  const [accessToken, serializedUser] = await Promise.all([
    SecureStore.getItemAsync(SESSION_STORAGE_KEYS.accessToken),
    SecureStore.getItemAsync(SESSION_STORAGE_KEYS.user),
  ]);

  if (!accessToken && !serializedUser) {
    return null;
  }

  if (accessToken && serializedUser) {
    try {
      const parsedUser = authUserSchema.safeParse(JSON.parse(serializedUser));
      if (parsedUser.success) {
        return { accessToken, user: parsedUser.data };
      }
    } catch {
      // O cache inválido é removido abaixo.
    }
  }

  await clearStoredSession();
  return null;
}

export async function saveStoredSession(session: StoredSession): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      SESSION_STORAGE_KEYS.accessToken,
      session.accessToken,
    );
    await SecureStore.setItemAsync(
      SESSION_STORAGE_KEYS.user,
      JSON.stringify(session.user),
    );
  } catch (error) {
    await clearStoredSession().catch(() => undefined);
    throw error;
  }
}

export async function saveStoredUser(user: AuthUser): Promise<void> {
  await SecureStore.setItemAsync(
    SESSION_STORAGE_KEYS.user,
    JSON.stringify(user),
  );
}
