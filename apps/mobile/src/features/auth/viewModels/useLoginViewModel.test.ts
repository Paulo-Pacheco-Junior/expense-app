import type { LoginInput } from '@expenseapp/shared';
import { act, renderHook } from '@testing-library/react-native';
import { ApiError } from '@/core/api/httpClient';
import { env } from '@/core/config/env';
import { useLoginViewModel } from './useLoginViewModel';

const mockSignIn = jest.fn<Promise<void>, [LoginInput]>();

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ signIn: mockSignIn }),
}));

jest.mock('@/core/config/env', () => ({
  env: { demoEnabled: false },
}));

const mockEnv = env as unknown as { demoEnabled: boolean };

const credentials: LoginInput = {
  email: 'ana@jrsistemas.com.br',
  password: '123456',
};

describe('useLoginViewModel', () => {
  beforeEach(() => {
    mockEnv.demoEnabled = false;
    mockSignIn.mockReset().mockResolvedValue(undefined);
  });

  it('bloqueia um submit inválido pelo Zod', async () => {
    const { result } = await renderHook(() => useLoginViewModel());

    await act(async () => {
      await result.current.submit();
    });

    expect(mockSignIn).not.toHaveBeenCalled();
    expect(result.current.errors.email).toBeDefined();
    expect(result.current.errors.password).toBeDefined();
  });

  it('exibe a mensagem devolvida pela API em um 401', async () => {
    mockSignIn.mockRejectedValue(
      new ApiError(401, 'UNAUTHORIZED', 'Credenciais inválidas'),
    );
    const { result } = await renderHook(() => useLoginViewModel());

    await act(async () => {
      await result.current.login(credentials);
    });

    expect(result.current.error).toBe('Credenciais inválidas');
    expect(result.current.isSubmitting).toBe(false);
  });

  it('exibe uma mensagem genérica para erros que não são ApiError', async () => {
    mockSignIn.mockRejectedValue(new Error('Falha inesperada'));
    const { result } = await renderHook(() => useLoginViewModel());

    await act(async () => {
      await result.current.login(credentials);
    });

    expect(result.current.error).toBe(
      'Não foi possível entrar. Tente novamente.',
    );
    expect(result.current.isSubmitting).toBe(false);
  });

  it('não chama signIn quando a flag de demo está desligada', async () => {
    const { result } = await renderHook(() => useLoginViewModel());

    expect(result.current.demoEnabled).toBe(false);

    await act(async () => {
      await result.current.loginAsDemoEmployee();
    });

    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('entra como Ana com as credenciais do seed quando a flag está ligada', async () => {
    mockEnv.demoEnabled = true;
    const { result } = await renderHook(() => useLoginViewModel());

    expect(result.current.demoEnabled).toBe(true);

    await act(async () => {
      await result.current.loginAsDemoEmployee();
    });

    expect(mockSignIn).toHaveBeenCalledWith({
      email: 'ana@jrsistemas.com.br',
      password: '123456',
    });
  });
});
