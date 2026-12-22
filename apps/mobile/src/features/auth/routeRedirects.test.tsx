import { render } from '@testing-library/react-native';
import { Redirect, Stack } from 'expo-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { LoginScreen } from '@/features/auth/views/LoginScreen';
import LoginRoute from '@/app/login';
import AppLayout from '@/app/(app)/_layout';

jest.mock('expo-router', () => ({
  Redirect: jest.fn(() => null),
  Stack: jest.fn(() => null),
}));

jest.mock('@/features/auth/AuthProvider', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/features/auth/views/LoginScreen', () => ({
  LoginScreen: jest.fn(() => null),
}));

jest.mock('@/core/offline/OfflineSyncProvider', () => ({
  OfflineSyncProvider: ({ children }: { children: unknown }) => children,
}));

const mockUseAuth = jest.mocked(useAuth);
const mockRedirect = jest.mocked(Redirect);
const mockStack = jest.mocked(Stack);
const mockLoginScreen = jest.mocked(LoginScreen);

describe('redirecionamentos das rotas de autenticação', () => {
  it('renderiza o Stack quando o layout do app está authenticated', async () => {
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
    } as ReturnType<typeof useAuth>);

    await render(<AppLayout />);

    expect(mockStack).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('redireciona /login quando o layout do app está unauthenticated', async () => {
    mockUseAuth.mockReturnValue({
      status: 'unauthenticated',
    } as ReturnType<typeof useAuth>);

    await render(<AppLayout />);

    expect(mockRedirect.mock.calls[0]?.[0]).toEqual({ href: '/login' });
    expect(mockStack).not.toHaveBeenCalled();
  });

  it('redireciona / quando a rota de login está authenticated', async () => {
    mockUseAuth.mockReturnValue({
      status: 'authenticated',
    } as ReturnType<typeof useAuth>);

    await render(<LoginRoute />);

    expect(mockRedirect.mock.calls[0]?.[0]).toEqual({ href: '/' });
  });

  it('renderiza LoginScreen quando a rota de login está unauthenticated', async () => {
    mockUseAuth.mockReturnValue({
      status: 'unauthenticated',
    } as ReturnType<typeof useAuth>);

    await render(<LoginRoute />);

    expect(mockLoginScreen).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });
});
