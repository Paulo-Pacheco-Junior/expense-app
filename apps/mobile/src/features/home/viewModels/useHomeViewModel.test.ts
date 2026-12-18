import type { AuthUser } from '@expenseapp/shared';
import { renderHook } from '@testing-library/react-native';
import { useAuth } from '@/features/auth/AuthProvider';
import { useHomeViewModel } from './useHomeViewModel';

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: jest.fn(),
}));

const mockUseAuth = jest.mocked(useAuth);

const user: AuthUser = {
  id: 'user-1',
  name: 'Ana Silva',
  email: 'ana@example.com',
  role: 'EMPLOYEE',
  organization: {
    id: 'organization-1',
    name: 'JrSistemas',
    slug: 'jrsistemas',
  },
};

describe('useHomeViewModel', () => {
  it('expõe o usuário autenticado e delega signOut ao AuthProvider', async () => {
    const signOut = jest.fn(async () => undefined);
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
      accessToken: 'test-token',
      user,
      signIn: jest.fn(async () => undefined),
      signOut,
    } as ReturnType<typeof useAuth>);

    const { result } = await renderHook(() => useHomeViewModel());

    expect(result.current.user).toEqual(user);
    expect(result.current.signOut).toBe(signOut);
  });

  it('retorna user null quando não há usuário autenticado', async () => {
    mockUseAuth.mockReturnValue({
      status: 'unauthenticated',
      accessToken: null,
      user: null,
      signIn: jest.fn(async () => undefined),
      signOut: jest.fn(async () => undefined),
    } as ReturnType<typeof useAuth>);

    const { result } = await renderHook(() => useHomeViewModel());

    expect(result.current.user).toBeNull();
  });
});
