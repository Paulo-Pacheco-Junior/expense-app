import { listExpensesQuerySchema } from '@expenseapp/shared';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXPENSE_LIST_QUERY,
  canonicalizeExpenseSearchParams,
  hasActiveExpenseFilters,
  parseExpenseFilters,
  serializeExpenseFilters,
  serializeExportQuery,
  serializeListQuery,
  toExportQuery,
  toListQuery,
} from './expense-filters';

const COST_CENTER_ID = '11111111-1111-4111-8111-111111111111';

describe('parseExpenseFilters', () => {
  it('lê os filtros válidos da URL', () => {
    const params = new URLSearchParams({
      page: '3',
      status: 'APPROVED',
      costCenterId: COST_CENTER_ID,
      search: '  almoco com cliente  ',
    });

    expect(parseExpenseFilters(params)).toEqual({
      page: 3,
      status: 'APPROVED',
      costCenterId: COST_CENTER_ID,
      search: 'almoco com cliente',
    });
  });

  it('usa os padrões quando não há parâmetros', () => {
    expect(parseExpenseFilters(new URLSearchParams())).toEqual({
      page: 1,
      status: undefined,
      costCenterId: undefined,
      search: undefined,
    });
  });

  it('descarta status, centro de custo e página inválidos', () => {
    const params = new URLSearchParams({
      page: '0',
      status: 'INVALIDO',
      costCenterId: 'nao-e-uuid',
    });

    expect(parseExpenseFilters(params)).toEqual({
      page: 1,
      status: undefined,
      costCenterId: undefined,
      search: undefined,
    });
  });

  it.each(['abc', '1.5', '-2', '0'])('descarta page inválida (%s)', (page) => {
    expect(parseExpenseFilters(new URLSearchParams({ page })).page).toBe(1);
  });

  it('remove espaços das pontas e descarta busca só com espaços', () => {
    expect(
      parseExpenseFilters(new URLSearchParams({ search: '  foo bar  ' }))
        .search,
    ).toBe('foo bar');
    expect(
      parseExpenseFilters(new URLSearchParams({ search: '   ' })).search,
    ).toBeUndefined();
  });

  it('ignora parâmetros desconhecidos sem descartar os filtros válidos', () => {
    const params = new URLSearchParams({
      expenseId: 'abc',
      campanha: 'verao',
      page: '2',
    });

    expect(parseExpenseFilters(params)).toEqual({
      page: 2,
      status: undefined,
      costCenterId: undefined,
      search: undefined,
    });
  });

  it('descarta busca acima de 160 caracteres sem quebrar o restante', () => {
    const long = 'a'.repeat(161);
    const params = new URLSearchParams(`expenseId=abc&search=${long}`);

    const filters = parseExpenseFilters(params);

    expect(filters.search).toBeUndefined();
    expect(toListQuery(filters).search).toBeUndefined();
    expect(serializeExpenseFilters(filters, params)).toBe('expenseId=abc');
  });
});

describe('hasActiveExpenseFilters', () => {
  it('considera status, centro de custo e busca, mas não a página', () => {
    expect(hasActiveExpenseFilters({ page: 2 })).toBe(false);
    expect(hasActiveExpenseFilters({ page: 1, status: 'PENDING' })).toBe(true);
    expect(
      hasActiveExpenseFilters({ page: 1, costCenterId: COST_CENTER_ID }),
    ).toBe(true);
    expect(hasActiveExpenseFilters({ page: 1, search: 'foo' })).toBe(true);
  });
});

describe('serializeExpenseFilters', () => {
  it('omite page=1 e mantém a ordem canônica dos parâmetros', () => {
    expect(
      serializeExpenseFilters({
        page: 1,
        status: 'PENDING',
        costCenterId: COST_CENTER_ID,
        search: 'foo bar',
      }),
    ).toBe(`status=PENDING&costCenterId=${COST_CENTER_ID}&search=foo+bar`);
    expect(serializeExpenseFilters({ page: 1 })).toBe('');
    expect(
      serializeExpenseFilters({
        page: 2,
        status: 'PAID',
        search: 'almoco',
      }),
    ).toBe('page=2&status=PAID&search=almoco');
  });

  it('faz parâmetros inválidos sumirem após o parse', () => {
    const params = new URLSearchParams({
      page: '0',
      status: 'INVALIDO',
      costCenterId: 'nao-e-uuid',
      search: '   ',
    });

    expect(serializeExpenseFilters(parseExpenseFilters(params))).toBe('');
    expect(
      serializeExpenseFilters(
        parseExpenseFilters(
          new URLSearchParams({ page: 'abc', status: 'APPROVED', extra: '1' }),
        ),
      ),
    ).toBe('status=APPROVED');
  });

  it('ignora parâmetros inválidos mesmo recebidos diretamente', () => {
    expect(
      serializeExpenseFilters({
        page: 0,
        status: 'INVALIDO' as never,
        costCenterId: 'nao-e-uuid',
        search: '   ',
      }),
    ).toBe('');
  });

  it('preserva parâmetros desconhecidos da URL base', () => {
    expect(serializeExpenseFilters({ page: 1 }, 'expenseId=abc&page=0')).toBe(
      'expenseId=abc',
    );
    expect(
      serializeExpenseFilters(
        { page: 2, status: 'PENDING' },
        new URLSearchParams(
          'expenseId=abc&page=0&status=APPROVED&campanha=verao',
        ),
      ),
    ).toBe('expenseId=abc&campanha=verao&page=2&status=PENDING');
  });
});

describe('canonicalizeExpenseSearchParams', () => {
  it('remove apenas as chaves de filtro inválidas ou fora de ordem', () => {
    expect(
      canonicalizeExpenseSearchParams('expenseId=abc&page=0&status=INVALIDO'),
    ).toBe('expenseId=abc');
    expect(
      canonicalizeExpenseSearchParams(
        new URLSearchParams(
          'expenseId=abc&page=2&status=APPROVED&search=foo+bar',
        ),
      ),
    ).toBe('expenseId=abc&page=2&status=APPROVED&search=foo+bar');
  });

  it('devolve a query canônica vazia quando não há parâmetros', () => {
    expect(canonicalizeExpenseSearchParams('')).toBe('');
  });
});

describe('listExpensesQuerySchema', () => {
  it('aceita 160 caracteres e rejeita busca acima desse teto', () => {
    expect(
      listExpensesQuerySchema.safeParse({ search: 'a'.repeat(160) }).success,
    ).toBe(true);
    expect(
      listExpensesQuerySchema.safeParse({ search: 'a'.repeat(161) }).success,
    ).toBe(false);
  });
});

describe('toListQuery', () => {
  it('mantém os filtros e aplica o limite padrão', () => {
    const query = toListQuery({
      page: 2,
      status: 'REJECTED',
      costCenterId: COST_CENTER_ID,
      search: 'foo bar',
    });

    expect(DEFAULT_EXPENSE_LIST_QUERY.limit).toBe(20);
    expect(query).toEqual({
      page: 2,
      limit: 20,
      status: 'REJECTED',
      costCenterId: COST_CENTER_ID,
      search: 'foo bar',
    });
  });

  it('omite filtros opcionais ausentes', () => {
    expect(toListQuery({ page: 1 })).toEqual({
      page: 1,
      limit: 20,
    });
  });
});

describe('serializeListQuery', () => {
  it('sempre envia page e limit e inclui os filtros opcionais', () => {
    expect(
      serializeListQuery({
        page: 2,
        limit: 20,
        status: 'APPROVED',
        costCenterId: COST_CENTER_ID,
        search: 'foo bar',
      }),
    ).toBe(
      `page=2&limit=20&status=APPROVED&costCenterId=${COST_CENTER_ID}&search=foo+bar`,
    );
  });

  it('serializa a query padrão sem filtros opcionais', () => {
    expect(serializeListQuery(toListQuery({ page: 1 }))).toBe(
      'page=1&limit=20',
    );
  });
});

describe('exportação de despesas', () => {
  it('mantém os filtros atuais sem enviar paginação', () => {
    const query = toExportQuery({
      page: 3,
      status: 'APPROVED',
      costCenterId: COST_CENTER_ID,
      search: 'foo bar',
    });

    expect(query).toEqual({
      status: 'APPROVED',
      costCenterId: COST_CENTER_ID,
      search: 'foo bar',
    });
    expect(serializeExportQuery(query)).toBe(
      `status=APPROVED&costCenterId=${COST_CENTER_ID}&search=foo+bar`,
    );
  });

  it('exporta sem query quando não há filtros', () => {
    expect(serializeExportQuery(toExportQuery({ page: 2 }))).toBe('');
  });
});
