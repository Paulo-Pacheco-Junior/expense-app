import { loginSchema } from '@expenseapp/shared';

describe('@expenseapp/shared no Jest', () => {
  it('importa e executa os schemas ESM compartilhados', () => {
    expect(
      loginSchema.safeParse({
        email: 'ana@jrsistemas.com.br',
        password: '123456',
      }).success,
    ).toBe(true);
  });
});
