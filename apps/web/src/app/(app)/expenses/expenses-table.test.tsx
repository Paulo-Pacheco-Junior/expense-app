import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CostCenterDTO,
  ExpenseDetailDTO,
  ExpenseListItemDTO,
  ExpenseStatus,
} from '@expenseapp/shared';
import { ApiError, UNAUTHORIZED_EVENT } from '@/lib/api-client';
import { ExpensesTable, shouldRetryExpenses } from './expenses-table';
import { SEARCH_DEBOUNCE_MS } from './use-expense-filters-sync';

const navigation = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let search = '';
  return {
    get search() {
      return search;
    },
    set search(value: string) {
      search = value;
    },
    listeners,
    setSearch(value: string) {
      if (value === search) {
        return;
      }
      search = value;
      for (const listener of listeners) {
        listener();
      }
    },
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  };
});

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useRouter: () => ({
      push: navigation.push,
      replace: navigation.replace,
      refresh: navigation.refresh,
    }),
    usePathname: () => '/expenses',
    useSearchParams: () => {
      const search = useSyncExternalStore(
        (onStoreChange) => {
          navigation.listeners.add(onStoreChange);
          return () => {
            navigation.listeners.delete(onStoreChange);
          };
        },
        () => navigation.search,
        () => navigation.search,
      );
      return new URLSearchParams(search);
    },
  };
});

const COST_CENTER: CostCenterDTO = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  name: 'Comercial A',
  code: 'CC-A',
  monthlyBudgetCents: 500_000,
  active: true,
  createdAt: '2026-12-01T12:00:00.000Z',
};

const COST_CENTER_INACTIVE: CostCenterDTO = {
  ...COST_CENTER,
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6',
  name: 'Financeiro B',
  code: 'CC-B',
  active: false,
};

const EXPENSE_LIST_ITEM: ExpenseListItemDTO = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10',
  organizationId: COST_CENTER.organizationId,
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  costCenterId: COST_CENTER.id,
  title: 'Almoço com cliente',
  description: null,
  amountCents: 8550,
  category: 'FOOD',
  status: 'PENDING',
  expenseDate: '2026-12-01T12:00:00.000Z',
  receiptUrl: 'http://localhost:3333/uploads/receipts/recibo.png',
  rejectionReason: null,
  createdAt: '2026-12-01T13:00:00.000Z',
  updatedAt: '2026-12-01T13:00:00.000Z',
  user: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    name: 'Ana A',
    email: 'ana@expenseapp.test',
    role: 'EMPLOYEE',
  },
  costCenter: {
    id: COST_CENTER.id,
    name: COST_CENTER.name,
    code: COST_CENTER.code,
    active: COST_CENTER.active,
  },
};

function expenseForCostCenter(center: CostCenterDTO): ExpenseListItemDTO {
  return {
    ...EXPENSE_LIST_ITEM,
    costCenterId: center.id,
    costCenter: {
      id: center.id,
      name: center.name,
      code: center.code,
      active: center.active,
    },
  };
}

function reviewDetail(status: ExpenseStatus): ExpenseDetailDTO {
  const auditLogs: ExpenseDetailDTO['auditLogs'] = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11',
      organizationId: COST_CENTER.organizationId,
      expenseId: EXPENSE_LIST_ITEM.id,
      actorId: EXPENSE_LIST_ITEM.userId,
      action: 'CREATED',
      fromStatus: null,
      toStatus: 'PENDING',
      note: null,
      createdAt: '2026-12-01T13:00:00.000Z',
      actor: EXPENSE_LIST_ITEM.user,
    },
  ];
  if (status === 'APPROVED' || status === 'PAID') {
    auditLogs.push({
      ...auditLogs[0],
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12',
      action: 'APPROVED',
      fromStatus: 'PENDING',
      toStatus: 'APPROVED',
    });
  }
  if (status === 'REJECTED') {
    auditLogs.push({
      ...auditLogs[0],
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa13',
      action: 'REJECTED',
      fromStatus: 'PENDING',
      toStatus: 'REJECTED',
      note: 'Fora da política',
    });
  }
  if (status === 'PAID') {
    auditLogs.push({
      ...auditLogs[0],
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa14',
      action: 'PAID',
      fromStatus: 'APPROVED',
      toStatus: 'PAID',
    });
  }

  return {
    ...EXPENSE_LIST_ITEM,
    status,
    description: 'Reunião comercial',
    rejectionReason: status === 'REJECTED' ? 'Fora da política' : null,
    costCenter: COST_CENTER,
    auditLogs,
  };
}

type Meta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

let responseFor: (url: URL) => unknown;
let fetchMock: ReturnType<typeof vi.fn>;

function defaultResponse(url: URL) {
  const page = Number(url.searchParams.get('page') ?? '1');
  const limit = Number(url.searchParams.get('limit') ?? '20');
  return {
    data: [],
    meta: { page, limit, total: 0, totalPages: 0 },
  };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagedResponse(url: URL) {
  return {
    data: [EXPENSE_LIST_ITEM],
    meta: {
      page: Number(url.searchParams.get('page') ?? '1'),
      limit: 20,
      total: 60,
      totalPages: 3,
    },
  };
}

type RenderTableOptions = {
  costCenters?: CostCenterDTO[];
  costCentersError?: 'unauthorized' | 'unavailable' | null;
};

function renderTable(
  initialSearch = '',
  {
    costCenters = [COST_CENTER],
    costCentersError = null,
  }: RenderTableOptions = {},
) {
  navigation.search = initialSearch;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ExpensesTable
        costCenters={costCenters}
        costCentersError={costCentersError}
      />
    </QueryClientProvider>,
  );
}

function searchFromHref(href: string): string {
  return new URL(href, 'http://localhost').search.replace(/^\?/, '');
}

function commitHref(href: string) {
  act(() => {
    navigation.setSearch(searchFromHref(href));
  });
}

beforeEach(() => {
  navigation.search = '';
  navigation.push.mockReset();
  navigation.replace.mockReset();
  navigation.refresh.mockReset();
  responseFor = defaultResponse;
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    return new Response(JSON.stringify(responseFor(url)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  restoreObjectUrl();
});

async function advanceSearchDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
  });
}

const originalCreateObjectURL: ((blob: Blob) => string) | undefined =
  URL.createObjectURL;
const originalRevokeObjectURL: ((url: string) => void) | undefined =
  URL.revokeObjectURL;

/**
 * jsdom não implementa URL.createObjectURL; substituímos por mocks e
 * capturamos o anchor clicado para inspecionar o download disparado.
 */
function anchorFromClickMock(
  click: ReturnType<typeof stubObjectUrl>['click'],
): HTMLAnchorElement | null {
  const el = click.mock.instances.at(-1) as HTMLAnchorElement | undefined;
  return el instanceof HTMLAnchorElement ? el : null;
}

function stubObjectUrl() {
  const createObjectURL = vi.fn((_blob: Blob) => 'blob:despesas-csv');
  const revokeObjectURL = vi.fn((_url: string) => undefined);
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: revokeObjectURL,
  });

  const click = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined);

  return { createObjectURL, revokeObjectURL, click };
}

function restoreObjectUrl() {
  for (const [name, original] of [
    ['createObjectURL', originalCreateObjectURL],
    ['revokeObjectURL', originalRevokeObjectURL],
  ] as const) {
    if (typeof original === 'function') {
      Object.defineProperty(URL, name, {
        configurable: true,
        writable: true,
        value: original,
      });
    } else {
      delete (URL as unknown as Record<string, unknown>)[name];
    }
  }
}

describe('shouldRetryExpenses', () => {
  it('não repete erros 4xx e repete 5xx ou erros de rede uma vez', () => {
    expect(
      shouldRetryExpenses(0, new ApiError(403, 'FORBIDDEN', 'Negado')),
    ).toBe(false);
    expect(
      shouldRetryExpenses(0, new ApiError(400, 'VALIDATION_ERROR', 'Inválido')),
    ).toBe(false);
    expect(
      shouldRetryExpenses(0, new ApiError(503, 'API_UNAVAILABLE', 'Fora')),
    ).toBe(true);
    expect(
      shouldRetryExpenses(1, new ApiError(503, 'API_UNAVAILABLE', 'Fora')),
    ).toBe(false);
    expect(shouldRetryExpenses(0, new Error('falha de rede'))).toBe(true);
  });
});

describe('ExpensesTable', () => {
  it('preserva o texto digitado enquanto a navegação da busca conclui', async () => {
    vi.useFakeTimers();
    renderTable();
    const input = screen.getByLabelText('Busca') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'foo' } });
    await advanceSearchDebounce();
    expect(navigation.replace).toHaveBeenCalledWith('/expenses?search=foo', {
      scroll: false,
    });

    fireEvent.change(input, { target: { value: 'foo bar' } });
    expect(input.value).toBe('foo bar');

    commitHref('/expenses?search=foo');
    expect(input.value).toBe('foo bar');

    await advanceSearchDebounce();
    const hrefs = navigation.replace.mock.calls.map(
      (call) => call[0] as string,
    );
    expect(hrefs).toContain('/expenses?search=foo+bar');

    const latest = navigation.replace.mock.calls[
      navigation.replace.mock.calls.length - 1
    ]?.[0] as string;
    commitHref(latest);
    expect(input.value).toBe('foo bar');
  });

  it('não remove o espaço final ao pausar a digitação', async () => {
    vi.useFakeTimers();
    renderTable();
    const input = screen.getByLabelText('Busca') as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'foo ' } });
    await advanceSearchDebounce();
    expect(navigation.replace).toHaveBeenCalledWith('/expenses?search=foo', {
      scroll: false,
    });

    commitHref('/expenses?search=foo');
    expect(input.value).toBe('foo ');

    fireEvent.change(input, { target: { value: `${input.value}bar` } });
    expect(input.value).toBe('foo bar');

    await advanceSearchDebounce();
    const hrefs = navigation.replace.mock.calls.map(
      (call) => call[0] as string,
    );
    expect(hrefs).toContain('/expenses?search=foo+bar');
  });

  it('mantém status e centro de custo em mudanças rápidas', async () => {
    renderTable();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText('Status'));
    const statusOption = await screen.findByRole('option', {
      name: 'Aprovada',
    });
    fireEvent.pointerDown(statusOption);
    fireEvent.click(statusOption);

    fireEvent.click(screen.getByLabelText('Centro de custo'));
    const centerOption = await screen.findByRole('option', {
      name: 'Comercial A (CC-A)',
    });
    fireEvent.pointerDown(centerOption);
    fireEvent.click(centerOption);

    const pushed = navigation.push.mock.calls.map((call) => call[0] as string);
    expect(pushed).toContain('/expenses?status=APPROVED');
    expect(pushed).toContain(
      `/expenses?status=APPROVED&costCenterId=${COST_CENTER.id}`,
    );

    await waitFor(() => {
      const requested = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(
        requested.some((url) =>
          url.includes(`status=APPROVED&costCenterId=${COST_CENTER.id}`),
        ),
      ).toBe(true);
    });

    commitHref(pushed[0] as string);
    expect(navigation.replace).not.toHaveBeenCalled();

    commitHref(pushed[1] as string);
    expect(screen.getByLabelText('Centro de custo').textContent).toContain(
      'Comercial A (CC-A)',
    );
  });

  it.each<{
    label: string;
    search: string;
    meta: Meta;
    expected: string;
  }>([
    {
      label: 'primeira página',
      search: '',
      meta: { page: 1, limit: 20, total: 57, totalPages: 3 },
      expected: '1–20 de 57',
    },
    {
      label: 'página intermediária',
      search: 'page=2',
      meta: { page: 2, limit: 20, total: 57, totalPages: 3 },
      expected: '21–40 de 57',
    },
    {
      label: 'última página',
      search: 'page=3',
      meta: { page: 3, limit: 20, total: 57, totalPages: 3 },
      expected: '41–57 de 57',
    },
    {
      label: 'lista vazia',
      search: '',
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      expected: '0 de 0',
    },
  ])('exibe o intervalo na $label', async ({ search, meta, expected }) => {
    responseFor = () => ({ data: [], meta });
    renderTable(search);

    expect(await screen.findAllByText(expected)).not.toHaveLength(0);
  });

  it('remove parâmetros inválidos da URL no load sem refazer a busca', async () => {
    renderTable('page=0&status=INVALIDO&costCenterId=bad&search=%20%20');

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/expenses', {
        scroll: false,
      });
    });

    commitHref('/expenses');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('mantém parâmetros desconhecidos ao canonicalizar a URL inicial', async () => {
    renderTable('expenseId=abc&page=0');

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith(
        '/expenses?expenseId=abc',
        { scroll: false },
      );
    });

    commitHref('/expenses?expenseId=abc');
    expect(navigation.replace).toHaveBeenCalledTimes(1);
  });

  it('descarta busca acima de 160 caracteres vinda da URL sem quebrar', async () => {
    const long = 'a'.repeat(161);
    renderTable(`expenseId=abc&search=${long}`);

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith(
        '/expenses?expenseId=abc',
        { scroll: false },
      );
    });
    commitHref('/expenses?expenseId=abc');

    expect((screen.getByLabelText('Busca') as HTMLInputElement).value).toBe('');
    expect(
      screen.queryByText('Não foi possível carregar as despesas'),
    ).toBeNull();
    expect(
      fetchMock.mock.calls.every(
        (call) => !String(call[0]).includes('search='),
      ),
    ).toBe(true);
  });

  it('limita a busca digitada a 160 caracteres e não quebra a tabela', async () => {
    responseFor = pagedResponse;
    renderTable();
    expect(await screen.findByRole('table')).toBeTruthy();
    vi.useFakeTimers();
    const input = screen.getByLabelText('Busca') as HTMLInputElement;
    const long = 'a'.repeat(161);

    fireEvent.change(input, { target: { value: long } });

    expect(input.value).toBe('a'.repeat(160));
    expect(input.maxLength).toBe(160);

    await advanceSearchDebounce();
    expect(navigation.replace).toHaveBeenCalledWith(
      `/expenses?search=${'a'.repeat(160)}`,
      { scroll: false },
    );
    expect(
      screen.queryByText('Não foi possível carregar as despesas'),
    ).toBeNull();
  });

  it('preserva parâmetros desconhecidos ao aplicar filtros', async () => {
    renderTable('expenseId=abc');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText('Status'));
    const statusOption = await screen.findByRole('option', {
      name: 'Aprovada',
    });
    fireEvent.pointerDown(statusOption);
    fireEvent.click(statusOption);

    expect(navigation.push.mock.calls.map((call) => call[0])).toContain(
      '/expenses?expenseId=abc&status=APPROVED',
    );
  });

  it('exibe o resumo do centro inativo na linha e no filtro', async () => {
    const inactiveExpense = expenseForCostCenter(COST_CENTER_INACTIVE);
    responseFor = () => ({
      data: [inactiveExpense],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    renderTable(`costCenterId=${COST_CENTER_INACTIVE.id}`);

    const row = await screen.findByRole('row', { name: /Financeiro B/ });
    expect(within(row).getByText('Financeiro B')).toBeTruthy();
    expect(within(row).getByText('CC-B')).toBeTruthy();
    expect(within(row).getByText('Inativo')).toBeTruthy();
    expect(screen.getByLabelText('Centro de custo').textContent).toContain(
      'Financeiro B (CC-B) · Inativo',
    );
    expect(screen.queryByText('Centro indisponível')).toBeNull();
  });

  it('identifica um centro desconhecido quando os centros foram carregados', async () => {
    renderTable('costCenterId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7', {
      costCenters: [COST_CENTER],
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(screen.getByLabelText('Centro de custo').textContent).toContain(
      'Centro indisponível',
    );
  });

  it('distingue falha ao carregar centros de um centro desconhecido', async () => {
    renderTable('costCenterId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa7', {
      costCenters: [],
      costCentersError: 'unavailable',
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    expect(screen.getByLabelText('Centro de custo').textContent).toContain(
      'Centro de custo não carregado',
    );
    expect(screen.getByLabelText('Centro de custo').textContent).not.toContain(
      'Centro indisponível',
    );
  });

  it('restaura filtros, página e busca do histórico sem loop', async () => {
    responseFor = (url) => ({
      data: [],
      meta: {
        page: Number(url.searchParams.get('page')),
        limit: 20,
        total: 60,
        totalPages: 3,
      },
    });
    renderTable('page=2&status=APPROVED&search=foo');
    const input = screen.getByLabelText('Busca') as HTMLInputElement;

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(input.value).toBe('foo');

    act(() => {
      navigation.setSearch('page=3&status=PAID&search=bar');
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(input.value).toBe('bar');
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes('page=3&limit=20&status=PAID&search=bar'),
      ),
    ).toBe(true);
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();

    act(() => {
      navigation.setSearch('page=2&status=APPROVED&search=foo');
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(input.value).toBe('foo');
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('volta para a última página quando a página da URL passa do fim', async () => {
    responseFor = (url) => ({
      data: [],
      meta: {
        page: Number(url.searchParams.get('page')),
        limit: 20,
        total: 3,
        totalPages: 1,
      },
    });
    renderTable('page=99');

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith('/expenses', {
        scroll: false,
      });
    });

    commitHref('/expenses');
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    expect(
      String(fetchMock.mock.calls[fetchMock.mock.calls.length - 1]?.[0]),
    ).toContain('page=1&limit=20');
  });

  it('converge para a URL final em navegações rápidas coalescidas', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('41–60 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findAllByText('21–40 de 60');

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses?page=3',
      '/expenses?page=2',
    ]);

    // Next/React coalesce as transições e commitam direto na URL final.
    commitHref('/expenses?page=2');

    expect(navigation.replace).not.toHaveBeenCalled();
    expect(navigation.push).toHaveBeenCalledTimes(3);
    expect(screen.getAllByText('21–40 de 60')).not.toHaveLength(0);
  });

  it('restaura filtros no histórico depois de usar a fila de navegações', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('41–60 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findAllByText('21–40 de 60');

    commitHref('/expenses?page=2');

    act(() => {
      navigation.setSearch('page=3');
    });
    expect(await screen.findAllByText('41–60 de 60')).not.toHaveLength(0);

    act(() => {
      navigation.setSearch('page=2');
    });
    expect(await screen.findAllByText('21–40 de 60')).not.toHaveLength(0);

    expect(navigation.push).toHaveBeenCalledTimes(3);
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('permite repetir a navegação para um destino que não mudou a URL', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findAllByText('1–20 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses',
      '/expenses?page=2',
    ]);
  });

  it('faz a intenção de voltar prevalecer sobre commits atrasados da paginação', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses',
    ]);

    commitHref('/expenses?page=2');
    commitHref('/expenses');

    await screen.findAllByText('1–20 de 60');
    expect(navigation.search).toBe('');
    const pushCount = navigation.push.mock.calls.length;
    const replaceCount = navigation.replace.mock.calls.length;

    await act(async () => {
      await Promise.resolve();
    });

    expect(navigation.push).toHaveBeenCalledTimes(pushCount);
    expect(navigation.replace).toHaveBeenCalledTimes(replaceCount);
  });

  it('mantém o resultado final quando somente a URL da página 1 commita', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');

    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findAllByText('21–40 de 60');
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    await screen.findAllByText('1–20 de 60');

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses',
    ]);

    commitHref('/expenses');

    await screen.findAllByText('1–20 de 60');
    await waitFor(() => {
      const requested = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(
        new URL(requested[requested.length - 1] as string, 'http://localhost')
          .search,
      ).toBe('?page=1&limit=20');
    });
    expect(navigation.push).toHaveBeenCalledTimes(2);
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('empilha dois cliques em Próxima no mesmo tick', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');
    const next = screen.getByRole('button', { name: 'Próxima' });

    act(() => {
      fireEvent.click(next);
      fireEvent.click(next);
    });

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses?page=3',
    ]);
  });

  it('não deixa uma intenção abandonada bloquear nova navegação ao mesmo destino', async () => {
    responseFor = pagedResponse;
    renderTable();
    await screen.findAllByText('1–20 de 60');
    const next = screen.getByRole('button', { name: 'Próxima' });

    act(() => {
      fireEvent.click(next);
      fireEvent.click(next);
    });
    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses?page=3',
    ]);

    commitHref('/expenses?page=2');
    await screen.findAllByText('21–40 de 60');
    await waitFor(() => {
      expect(
        (screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=2',
      '/expenses?page=3',
      '/expenses?page=3',
    ]);
  });

  it('limita dois cliques no mesmo tick à última página', async () => {
    responseFor = pagedResponse;
    renderTable('page=2');
    await screen.findAllByText('21–40 de 60');
    const next = screen.getByRole('button', { name: 'Próxima' });

    act(() => {
      fireEvent.click(next);
      fireEvent.click(next);
    });

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses?page=3',
    ]);
    await screen.findAllByText('41–60 de 60');
    expect(
      (screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes('page=4&limit=20'),
      ),
    ).toBe(false);
  });

  it('não empilha page=0 com dois cliques em Anterior no mesmo tick', async () => {
    responseFor = pagedResponse;
    renderTable('page=2');
    await screen.findAllByText('21–40 de 60');
    const previous = screen.getByRole('button', { name: 'Anterior' });

    act(() => {
      fireEvent.click(previous);
      fireEvent.click(previous);
    });

    expect(navigation.push.mock.calls.map((call) => call[0])).toEqual([
      '/expenses',
    ]);
    expect(await screen.findByRole('table')).toBeTruthy();
    await screen.findAllByText('1–20 de 60');
    const requested = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(
      new URL(requested[requested.length - 1] as string, 'http://localhost')
        .search,
    ).toBe('?page=1&limit=20');
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes('page=0&limit=20'),
      ),
    ).toBe(false);
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it('exporta CSV via fetch com filtros atuais, sem paginação, e dispara o download com BOM', async () => {
    const csv = '\uFEFFid;titulo\r\n1;Almoco com cliente\r\n';
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/expenses/export') {
        return new Response(csv, {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        });
      }
      return new Response(JSON.stringify(defaultResponse(url)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const { createObjectURL, revokeObjectURL, click } = stubObjectUrl();
    renderTable(
      `page=3&status=APPROVED&costCenterId=${COST_CENTER.id}&search=foo+bar`,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    const expectedHref = `/api/expenses/export?status=APPROVED&costCenterId=${COST_CENTER.id}&search=foo+bar`;
    await waitFor(() => {
      const exportCalls = fetchMock.mock.calls.filter((call) =>
        String(call[0]).startsWith('/api/expenses/export'),
      );
      expect(exportCalls).toHaveLength(1);
      expect(exportCalls[0]?.[0]).toBe(expectedHref);
    });

    await waitFor(() => expect(anchorFromClickMock(click)).not.toBeNull());
    const downloadedAnchor = anchorFromClickMock(click);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    // O clique só acontece depois do cheque de BOM no componente; aqui
    // confirmamos que o blob carrega os bytes completos do CSV (BOM + corpo).
    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;
    expect(blob.type).toBe('text/csv; charset=utf-8');
    expect(blob.size).toBe(3 + 'id;titulo\r\n1;Almoco com cliente\r\n'.length);
    expect(downloadedAnchor?.getAttribute('download')).toBe('despesas.csv');
    expect(downloadedAnchor?.href).toBe('blob:despesas-csv');
    await waitFor(() =>
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:despesas-csv'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: 'Exportar CSV',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
  });

  it('não dispara download quando CSV 200 não tem BOM UTF-8', async () => {
    const csv = 'id;titulo\r\n1;Almoco com cliente\r\n';
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/expenses/export') {
        return new Response(csv, {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        });
      }
      return jsonResponse(defaultResponse(url), 200);
    });
    const { createObjectURL, click } = stubObjectUrl();
    renderTable('status=PENDING');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Não foi possível exportar as despesas. Tente novamente em instantes.',
    );
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: 'Exportar CSV',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
  });

  it('não dispara download quando CSV 200 vem com Content-Type inválido', async () => {
    const csv = '\uFEFFid;titulo\r\n1;Almoco com cliente\r\n';
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/expenses/export') {
        return new Response(csv, {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return jsonResponse(defaultResponse(url), 200);
    });
    const { createObjectURL, click } = stubObjectUrl();
    renderTable('status=PENDING');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Não foi possível exportar as despesas. Tente novamente em instantes.',
    );
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: 'Exportar CSV',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
  });

  it('mostra erro e reabilita o botão em falha de rede na exportação', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/expenses/export') {
        throw new Error('timeout');
      }
      return jsonResponse(defaultResponse(url), 200);
    });
    const { createObjectURL, click } = stubObjectUrl();
    renderTable('status=PENDING');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'API indisponível.',
    );
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: 'Exportar CSV',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
  });

  it('emite evento de sessão expirada e mostra erro em 401 na exportação', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    try {
      fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), 'http://localhost');
        if (url.pathname === '/api/expenses/export') {
          return jsonResponse(
            { code: 'UNAUTHORIZED', message: 'Sessão expirada.' },
            401,
          );
        }
        return jsonResponse(defaultResponse(url), 200);
      });
      const { createObjectURL, click } = stubObjectUrl();
      renderTable('status=PENDING');

      fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

      expect(await screen.findByRole('alert')).toHaveProperty(
        'textContent',
        'A sessão expirou. Entre de novo para continuar.',
      );
      expect(listener).toHaveBeenCalledTimes(1);
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          (
            screen.getByRole('button', {
              name: 'Exportar CSV',
            }) as HTMLButtonElement
          ).disabled,
        ).toBe(false),
      );
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    }
  });

  it('ignora dois cliques rápidos em Exportar CSV no mesmo tick', async () => {
    let resolveExport: ((response: Response) => void) | undefined;
    const exportRequests: string[] = [];
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/expenses/export') {
        exportRequests.push(String(input));
        return new Promise<Response>((resolve) => {
          resolveExport = resolve;
        });
      }
      return Promise.resolve(jsonResponse(defaultResponse(url), 200));
    });
    const { createObjectURL, revokeObjectURL } = stubObjectUrl();
    renderTable('status=PENDING');
    const button = screen.getByRole('button', {
      name: 'Exportar CSV',
    }) as HTMLButtonElement;

    act(() => {
      button.click();
      button.click();
    });

    await waitFor(() => expect(exportRequests).toHaveLength(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(exportRequests).toHaveLength(1);

    await act(async () => {
      resolveExport?.(
        new Response('\uFEFFid;titulo\r\n1;Almoco com cliente\r\n', {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        }),
      );
      await Promise.resolve();
    });
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:despesas-csv'),
    );
    expect(exportRequests).toHaveLength(1);
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it.each([
    {
      label: 'API fora do ar',
      status: 503,
      body: {
        code: 'API_UNAVAILABLE',
        message: 'API indisponível.',
        details: null,
      },
      expected: 'API indisponível.',
    },
    {
      label: 'sessão expirada',
      status: 401,
      body: {
        code: 'UNAUTHORIZED',
        message: 'Sessão expirada.',
        details: null,
      },
      expected: 'A sessão expirou. Entre de novo para continuar.',
    },
    {
      label: 'erro de validação da API',
      status: 400,
      body: {
        code: 'EXPORT_LIMIT_EXCEEDED',
        message:
          'A exportação excede o limite de 1000 linhas. Aplique filtros.',
        details: null,
      },
      expected: 'A exportação excede o limite de 1000 linhas. Aplique filtros.',
    },
  ])(
    'mostra a mensagem de erro e não baixa arquivo quando o BFF responde $label',
    async ({ status, body, expected }) => {
      fetchMock.mockImplementation(async () => jsonResponse(body, status));
      const { createObjectURL, click } = stubObjectUrl();
      renderTable('status=PENDING');

      fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

      expect(await screen.findByRole('alert')).toHaveProperty(
        'textContent',
        expected,
      );
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(click).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(
          (
            screen.getByRole('button', {
              name: 'Exportar CSV',
            }) as HTMLButtonElement
          ).disabled,
        ).toBe(false),
      );
    },
  );

  it.each<{
    action: 'approve' | 'reject' | 'pay';
    initialStatus: ExpenseStatus;
    finalStatus: ExpenseStatus;
    statusLabel: string;
    auditLabel: string;
  }>([
    {
      action: 'approve',
      initialStatus: 'PENDING',
      finalStatus: 'APPROVED',
      statusLabel: 'Aprovada',
      auditLabel: 'Despesa aprovada',
    },
    {
      action: 'reject',
      initialStatus: 'PENDING',
      finalStatus: 'REJECTED',
      statusLabel: 'Rejeitada',
      auditLabel: 'Despesa rejeitada',
    },
    {
      action: 'pay',
      initialStatus: 'APPROVED',
      finalStatus: 'PAID',
      statusLabel: 'Paga',
      auditLabel: 'Despesa marcada como paga',
    },
  ])(
    'atualiza lista e detalhe após $action',
    async ({ action, initialStatus, finalStatus, statusLabel, auditLabel }) => {
      let currentStatus = initialStatus;
      responseFor = (url) => {
        if (url.pathname === '/api/expenses') {
          return {
            data: [{ ...EXPENSE_LIST_ITEM, status: currentStatus }],
            meta: {
              page: Number(url.searchParams.get('page') ?? '1'),
              limit: 20,
              total: 60,
              totalPages: 3,
            },
          };
        }
        if (url.pathname === `/api/expenses/${EXPENSE_LIST_ITEM.id}`) {
          return reviewDetail(currentStatus);
        }
        if (
          url.pathname === `/api/expenses/${EXPENSE_LIST_ITEM.id}/${action}`
        ) {
          currentStatus = finalStatus;
          return { ...EXPENSE_LIST_ITEM, status: currentStatus };
        }
        throw new Error(`URL inesperada: ${url.pathname}`);
      };
      renderTable('page=2&search=foo');

      fireEvent.click(
        await screen.findByRole('button', {
          name: `Conferir ${EXPENSE_LIST_ITEM.title}`,
        }),
      );
      const dialog = await screen.findByRole('dialog');
      if (action === 'reject') {
        fireEvent.click(
          await within(dialog).findByRole('button', { name: 'Rejeitar' }),
        );
        fireEvent.change(within(dialog).getByLabelText('Motivo da rejeição'), {
          target: { value: 'Fora da política' },
        });
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Confirmar rejeição' }),
        );
      } else {
        fireEvent.click(
          await within(dialog).findByRole('button', {
            name: action === 'approve' ? 'Aprovar' : 'Marcar como paga',
          }),
        );
      }

      expect(await within(dialog).findByText(auditLabel)).toBeTruthy();
      await waitFor(() => {
        const row = screen.getByRole('row', {
          name: new RegExp(EXPENSE_LIST_ITEM.title),
          hidden: true,
        });
        expect(within(row).getByText(statusLabel)).toBeTruthy();
      });

      const mutationCalls = fetchMock.mock.calls.filter(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      );
      expect(mutationCalls).toHaveLength(1);
      expect(String(mutationCalls[0]?.[0])).toContain(
        `/api/expenses/${EXPENSE_LIST_ITEM.id}/${action}`,
      );
      if (action === 'reject') {
        expect(
          JSON.parse(String((mutationCalls[0]?.[1] as RequestInit).body)),
        ).toEqual({ reason: 'Fora da política' });
      }

      const currentListRequests = fetchMock.mock.calls.filter((call) => {
        const url = new URL(String(call[0]), 'http://localhost');
        return (
          url.pathname === '/api/expenses' &&
          url.search === '?page=2&limit=20&search=foo'
        );
      });
      expect(currentListRequests.length).toBeGreaterThanOrEqual(2);
      expect(navigation.search).toBe('page=2&search=foo');
      expect(navigation.push).not.toHaveBeenCalled();
      expect(navigation.replace).not.toHaveBeenCalled();
    },
  );
});
