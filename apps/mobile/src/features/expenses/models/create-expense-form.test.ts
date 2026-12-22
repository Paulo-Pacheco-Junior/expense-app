import type { CreateExpenseInput } from '@expenseapp/shared';
import {
  buildCreateExpenseInput,
  buildOfflineExpenseDraft,
  createExpenseFormDefaults,
  createExpenseFormSchema,
  createPayloadFingerprint,
  type CreateExpenseFormValues,
} from './create-expense-form';

const TODAY = '2026-12-17';

const VALID_VALUES: CreateExpenseFormValues = {
  title: '  Almoço com cliente  ',
  description: '  Restaurante X  ',
  amountText: '85,50',
  category: 'FOOD',
  costCenterId: '66666666-6666-4666-8666-666666666666',
  expenseDate: '2026-12-10',
  receiptUri: 'file:///cache/comprovante.jpg',
};

function parse(values: Partial<CreateExpenseFormValues>) {
  return createExpenseFormSchema(TODAY).safeParse({
    ...VALID_VALUES,
    ...values,
  });
}

describe('createExpenseFormSchema', () => {
  it('aceita valores válidos', () => {
    expect(parse({}).success).toBe(true);
  });

  it('rejeita título curto/longo com as mensagens do contrato', () => {
    expect(parse({ title: 'ab' }).error?.issues[0]?.message).toBe(
      'Título deve ter no mínimo 3 caracteres',
    );
    expect(parse({ title: 'a'.repeat(161) }).error?.issues[0]?.message).toBe(
      'Título deve ter no máximo 160 caracteres',
    );
    // trim conta: 3 espaços não viram 3 caracteres.
    expect(parse({ title: '   ' }).error?.issues[0]?.message).toBe(
      'Título deve ter no mínimo 3 caracteres',
    );
  });

  it('rejeita descrição acima de 1000 caracteres', () => {
    expect(
      parse({ description: 'a'.repeat(1001) }).error?.issues[0]?.message,
    ).toBe('Descrição deve ter no máximo 1000 caracteres');
  });

  it('rejeita valor vazio, inválido, zero e acima do limite', () => {
    expect(parse({ amountText: '' }).error?.issues[0]?.message).toBe(
      'Informe o valor da despesa.',
    );
    expect(parse({ amountText: 'abc' }).error?.issues[0]?.message).toBe(
      'Informe o valor em reais, com até duas casas decimais.',
    );
    expect(parse({ amountText: '0' }).error?.issues[0]?.message).toBe(
      'Valor deve ser maior que zero.',
    );
    expect(parse({ amountText: '21474836,48' }).error?.issues[0]?.message).toBe(
      'Valor acima do limite permitido.',
    );
  });

  it('rejeita categoria vazia/fora do enum', () => {
    expect(parse({ category: '' }).error?.issues[0]?.message).toBe(
      'Selecione uma categoria.',
    );
    expect(
      parse({ category: 'OUTRA' as never }).error?.issues[0]?.message,
    ).toBe('Selecione uma categoria.');
  });

  it('rejeita centro de custo vazio', () => {
    expect(parse({ costCenterId: '' }).error?.issues[0]?.message).toBe(
      'Selecione um centro de custo.',
    );
  });

  it('rejeita data inválida e futura', () => {
    expect(parse({ expenseDate: '2026-02-30' }).error?.issues[0]?.message).toBe(
      'Data da despesa inválida.',
    );
    expect(parse({ expenseDate: '17/12/2026' }).error?.issues[0]?.message).toBe(
      'Data da despesa inválida.',
    );
    expect(parse({ expenseDate: '2026-12-18' }).error?.issues[0]?.message).toBe(
      'A data da despesa não pode ser futura.',
    );
    // Hoje é permitido.
    expect(parse({ expenseDate: TODAY }).success).toBe(true);
  });

  it('exige comprovante', () => {
    expect(parse({ receiptUri: '' }).error?.issues[0]?.message).toBe(
      'Anexe uma foto do comprovante.',
    );
  });
});

describe('createExpenseFormDefaults', () => {
  it('começa com data de hoje, sem categoria e sem foto', () => {
    expect(createExpenseFormDefaults(TODAY)).toEqual({
      title: '',
      description: '',
      amountText: '',
      category: '',
      costCenterId: '',
      expenseDate: TODAY,
      receiptUri: '',
    });
  });
});

describe('buildCreateExpenseInput', () => {
  it('monta o payload com trim, centavos inteiros e meio-dia UTC', () => {
    const input = buildCreateExpenseInput(
      VALID_VALUES,
      'http://localhost:3333/uploads/receipts/a.jpg',
    );

    expect(input).toEqual({
      costCenterId: VALID_VALUES.costCenterId,
      title: 'Almoço com cliente',
      description: 'Restaurante X',
      amountCents: 8550,
      category: 'FOOD',
      expenseDate: new Date('2026-12-10T12:00:00.000Z'),
      receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
    } satisfies CreateExpenseInput);
    expect(Number.isInteger(input.amountCents)).toBe(true);
    expect(input.expenseDate.toISOString()).toBe('2026-12-10T12:00:00.000Z');
    expect(input).not.toHaveProperty('organizationId');
    expect(input).not.toHaveProperty('userId');
  });

  it('converte descrição vazia em null', () => {
    const input = buildCreateExpenseInput(
      { ...VALID_VALUES, description: '   ' },
      'http://localhost:3333/uploads/receipts/a.jpg',
    );
    expect(input.description).toBeNull();
  });

  it('lança para valores não validados', () => {
    expect(() =>
      buildCreateExpenseInput({ ...VALID_VALUES, amountText: 'abc' }, 'url'),
    ).toThrow();
    expect(() =>
      buildCreateExpenseInput({ ...VALID_VALUES, amountText: '' }, 'url'),
    ).toThrow();
  });
});

describe('buildOfflineExpenseDraft', () => {
  it('monta o mesmo payload de buildCreateExpenseInput, sem receiptUrl', () => {
    const draft = buildOfflineExpenseDraft(VALID_VALUES);
    const input = buildCreateExpenseInput(
      VALID_VALUES,
      'http://localhost:3333/uploads/receipts/a.jpg',
    );

    expect(draft).toEqual({
      costCenterId: input.costCenterId,
      title: input.title,
      description: input.description,
      amountCents: input.amountCents,
      category: input.category,
      expenseDate: input.expenseDate.toISOString(),
    });
    expect(draft.expenseDate).toBe('2026-12-10T12:00:00.000Z');
    expect(draft).not.toHaveProperty('receiptUrl');
    expect(draft).not.toHaveProperty('organizationId');
    expect(draft).not.toHaveProperty('userId');
  });

  it('converte descrição vazia em null', () => {
    expect(
      buildOfflineExpenseDraft({ ...VALID_VALUES, description: '   ' })
        .description,
    ).toBeNull();
  });

  it('lança para valores não validados', () => {
    expect(() =>
      buildOfflineExpenseDraft({ ...VALID_VALUES, amountText: 'abc' }),
    ).toThrow();
    expect(() =>
      buildOfflineExpenseDraft({ ...VALID_VALUES, amountText: '0' }),
    ).toThrow();
  });
});

describe('createPayloadFingerprint', () => {
  const base: CreateExpenseInput = {
    costCenterId: VALID_VALUES.costCenterId,
    title: 'Almoço',
    description: null,
    amountCents: 8550,
    category: 'FOOD',
    expenseDate: new Date('2026-12-10T12:00:00.000Z'),
    receiptUrl: 'http://localhost:3333/uploads/receipts/a.jpg',
  };

  it('é estável para o mesmo payload', () => {
    expect(createPayloadFingerprint(base)).toBe(
      createPayloadFingerprint({ ...base }),
    );
  });

  it('muda com qualquer campo, incluindo receiptUrl', () => {
    expect(
      createPayloadFingerprint({ ...base, title: 'Outro título' }),
    ).not.toBe(createPayloadFingerprint(base));
    expect(createPayloadFingerprint({ ...base, amountCents: 8500 })).not.toBe(
      createPayloadFingerprint(base),
    );
    expect(
      createPayloadFingerprint({
        ...base,
        receiptUrl: 'http://localhost:3333/uploads/receipts/b.jpg',
      }),
    ).not.toBe(createPayloadFingerprint(base));
    expect(
      createPayloadFingerprint({
        ...base,
        expenseDate: new Date('2026-12-11T12:00:00.000Z'),
      }),
    ).not.toBe(createPayloadFingerprint(base));
  });
});
