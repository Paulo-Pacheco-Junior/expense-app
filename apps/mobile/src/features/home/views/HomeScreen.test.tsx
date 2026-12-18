import { fireEvent, render } from '@testing-library/react-native';
import { useHomeViewModel } from '@/features/home/viewModels/useHomeViewModel';
import { HomeScreen } from './HomeScreen';

jest.mock('@/features/home/viewModels/useHomeViewModel', () => ({
  useHomeViewModel: jest.fn(),
}));

const mockUseHomeViewModel = jest.mocked(useHomeViewModel);

function mockAuthenticatedViewModel() {
  mockUseHomeViewModel.mockReturnValue({
    user: {
      id: 'user-1',
      name: 'Ana Silva',
      email: 'ana@example.com',
      role: 'EMPLOYEE',
      organization: {
        id: 'organization-1',
        name: 'JrSistemas',
        slug: 'jrsistemas',
      },
    },
    signOut: jest.fn(async () => undefined),
  } as ReturnType<typeof useHomeViewModel>);
}

describe('HomeScreen', () => {
  it('apresenta uma saudação natural e a empresa sem expor o papel técnico', async () => {
    mockAuthenticatedViewModel();

    const { getByText, queryByText } = await render(<HomeScreen />);

    expect(getByText('Olá, Ana Silva!')).toBeOnTheScreen();
    expect(getByText('Que bom ter você por aqui.')).toBeOnTheScreen();
    expect(getByText('JrSistemas')).toBeOnTheScreen();
    expect(queryByText('Papel: EMPLOYEE')).toBeNull();
  });

  it('sai da conta ao pressionar o botão de sair', async () => {
    mockAuthenticatedViewModel();

    const { getByRole } = await render(<HomeScreen />);

    const signOutButton = getByRole('button', { name: 'Sair da conta' });
    expect(signOutButton).toBeOnTheScreen();
    fireEvent.press(signOutButton);

    const viewModel = mockUseHomeViewModel.mock.results.at(-1)?.value;
    expect(viewModel?.signOut).toHaveBeenCalledTimes(1);
  });

  it('não renderiza nada sem usuário autenticado', async () => {
    mockUseHomeViewModel.mockReturnValue({
      user: null,
      signOut: jest.fn(async () => undefined),
    } as ReturnType<typeof useHomeViewModel>);

    const { queryByRole } = await render(<HomeScreen />);

    expect(queryByRole('button', { name: 'Sair da conta' })).toBeNull();
  });
});
