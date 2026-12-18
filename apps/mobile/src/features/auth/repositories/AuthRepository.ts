import {
  authUserSchema,
  loginResponseSchema,
  loginSchema,
  pushTokenSchema,
  updatePushTokenResponseSchema,
} from '@expenseapp/shared';
import type {
  AuthUser,
  LoginInput,
  LoginResponse,
  PushTokenInput,
  UpdatePushTokenResponse,
} from '@expenseapp/shared';
import { apiRequest } from '@/core/api/httpClient';

export interface AuthRepository {
  login(input: LoginInput): Promise<LoginResponse>;
  me(): Promise<AuthUser>;
  updatePushToken(input: PushTokenInput): Promise<UpdatePushTokenResponse>;
  clearPushToken(): Promise<UpdatePushTokenResponse>;
}

export const authRepository: AuthRepository = {
  login: (input) =>
    apiRequest('/auth/login', loginResponseSchema, {
      method: 'POST',
      body: loginSchema.parse(input),
    }),
  me: () => apiRequest('/auth/me', authUserSchema),
  updatePushToken: (input) =>
    apiRequest('/auth/push-token', updatePushTokenResponseSchema, {
      method: 'PATCH',
      body: pushTokenSchema.parse(input),
    }),
  clearPushToken: () =>
    apiRequest('/auth/push-token', updatePushTokenResponseSchema, {
      method: 'DELETE',
    }),
};
