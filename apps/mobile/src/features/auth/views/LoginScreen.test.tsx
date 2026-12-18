import type { LoginInput } from '@expenseapp/shared';
import { fireEvent, render } from '@testing-library/react-native';
import { useForm } from 'react-hook-form';
import { useLoginViewModel } from '@/features/auth/viewModels/useLoginViewModel';
import { LoginScreen } from './LoginScreen';

jest.mock('@/features/auth/viewModels/useLoginViewModel', () => ({
  useLoginViewModel: jest.fn(),
}));

const mockUseLoginViewModel = jest.mocked(useLoginViewModel);

type LoginViewModel = ReturnType<typeof useLoginViewModel>;
type ViewModelOverrides = Partial<
  Pick<
    LoginViewModel,
    'error' | 'isSubmitting' | 'demoEnabled' | 'loginAsDemoEmployee'
  >
>;

function renderLoginScreen(overrides: ViewModelOverrides = {}) {
  function Wrapper() {
    const { control } = useForm<LoginInput>({
      defaultValues: { email: '', password: '' },
    });

    mockUseLoginViewModel.mockReturnValue({
      control,
      errors: {},
      isSubmitting: false,
      error: null,
      demoEnabled: true,
      login: jest.fn(async (_input: LoginInput) => undefined),
      loginAsDemoEmployee: jest.fn(async () => undefined),
      submit: jest.fn(async () => undefined),
      ...overrides,
    });

    return <LoginScreen />;
  }

  return render(<Wrapper />);
}

const demoButtonName = 'Entrar como Colaborador (Ana — JrSistemas)';

describe('LoginScreen', () => {
  it('renderiza os campos de e-mail e senha', async () => {
    const { getByTestId } = await renderLoginScreen();

    expect(getByTestId('login-email')).toBeOnTheScreen();
    expect(getByTestId('login-password')).toBeOnTheScreen();
  });

  it('desabilita os botões durante isSubmitting', async () => {
    const { getByRole } = await renderLoginScreen({ isSubmitting: true });

    expect(getByRole('button', { name: 'Entrando...' })).toBeDisabled();
    expect(getByRole('button', { name: demoButtonName })).toBeDisabled();
  });

  it('exibe o erro retornado pelo view model', async () => {
    const { getByTestId } = await renderLoginScreen({
      error: 'Credenciais inválidas',
    });

    expect(getByTestId('login-error')).toHaveTextContent(
      'Credenciais inválidas',
    );
  });

  it('oculta o botão de demo quando a flag está desligada', async () => {
    const { queryByRole } = await renderLoginScreen({ demoEnabled: false });

    expect(queryByRole('button', { name: demoButtonName })).toBeNull();
  });

  it('exibe o botão de demo desabilitado durante isSubmitting', async () => {
    const { getByRole } = await renderLoginScreen({ isSubmitting: true });

    expect(getByRole('button', { name: demoButtonName })).toBeDisabled();
  });

  it('chama loginAsDemoEmployee ao pressionar o botão de demo', async () => {
    const loginAsDemoEmployee = jest.fn(async () => undefined);
    const { getByRole } = await renderLoginScreen({ loginAsDemoEmployee });

    fireEvent.press(getByRole('button', { name: demoButtonName }));

    expect(loginAsDemoEmployee).toHaveBeenCalledTimes(1);
  });
});
