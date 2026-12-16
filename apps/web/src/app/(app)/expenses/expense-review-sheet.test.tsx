import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ExpenseDetailDTO, ExpenseStatus } from '@expenseapp/shared';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpenseReviewSheet } from './expense-review-sheet';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const IDS = {
  org: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  user: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
  costCenter: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
  expense: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10',
} as const;

const USER = {
  id: IDS.user,
  name: 'Ana A',
  email: 'ana@expenseapp.test',
  role: 'EMPLOYEE' as const,
};

function auditLog(
  id: string,
  action: 'CREATED' | 'APPROVED' | 'REJECTED' | 'PAID',
  toStatus: ExpenseStatus,
  fromStatus: ExpenseStatus | null,
) {
  return {
    id,
    organizationId: IDS.org,
    expenseId: IDS.expense,
    actorId: IDS.user,
    action,
    fromStatus,
    toStatus,
    note: action === 'REJECTED' ? 'Fora da política' : null,
    createdAt: '2026-12-01T13:00:00.000Z',
    actor: USER,
  };
}

function makeDetail(status: ExpenseStatus): ExpenseDetailDTO {
  const auditLogs = [
    auditLog(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11',
      'CREATED',
      'PENDING',
      null,
    ),
  ];
  if (status === 'APPROVED' || status === 'PAID') {
    auditLogs.push(
      auditLog(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12',
        'APPROVED',
        'APPROVED',
        'PENDING',
      ),
    );
  }
  if (status === 'REJECTED') {
    auditLogs.push(
      auditLog(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa13',
        'REJECTED',
        'REJECTED',
        'PENDING',
      ),
    );
  }
  if (status === 'PAID') {
    auditLogs.push(
      auditLog(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa14',
        'PAID',
        'PAID',
        'APPROVED',
      ),
    );
  }

  return {
    id: IDS.expense,
    organizationId: IDS.org,
    userId: IDS.user,
    costCenterId: IDS.costCenter,
    title: 'Almoço com cliente',
    description: 'Reunião comercial',
    amountCents: 8550,
    category: 'FOOD',
    status,
    expenseDate: '2026-12-01T12:00:00.000Z',
    receiptUrl: 'http://localhost:3333/uploads/receipts/recibo.png',
    rejectionReason: status === 'REJECTED' ? 'Fora da política' : null,
    createdAt: '2026-12-01T13:00:00.000Z',
    updatedAt: '2026-12-01T13:00:00.000Z',
    costCenter: {
      id: IDS.costCenter,
      organizationId: IDS.org,
      name: 'Comercial A',
      code: 'CC-A',
      monthlyBudgetCents: 500_000,
      active: true,
      createdAt: '2026-12-01T12:00:00.000Z',
    },
    user: USER,
    auditLogs,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let detail: ExpenseDetailDTO;
let fetchMock: ReturnType<typeof vi.fn>;

function renderSheet() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const onClose = vi.fn();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ExpenseReviewSheet expenseId={IDS.expense} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...view, onClose };
}

function patchCalls() {
  return fetchMock.mock.calls.filter(
    (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
  );
}

beforeEach(() => {
  detail = makeDetail('PENDING');
  fetchMock = vi.fn(async () => jsonResponse(detail));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ExpenseReviewSheet', () => {
  it('exibe dados em BRL, comprovante same-origin e AuditLog', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByText('Almoço com cliente')).toBeTruthy();
    expect(within(dialog).getByText(/85,50/)).toBeTruthy();
    expect(within(dialog).getByText('Reunião comercial')).toBeTruthy();
    expect(within(dialog).getByText('Despesa criada')).toBeTruthy();
    expect(within(dialog).getAllByText(/Ana A/).length).toBeGreaterThan(0);

    const image = within(dialog).getByRole('img', {
      name: 'Comprovante da despesa Almoço com cliente',
    }) as HTMLImageElement;
    expect(image.src).toContain(`/api/expenses/${IDS.expense}/receipt`);
    const openReceipt = within(dialog).getByRole('link', {
      name: 'Abrir comprovante em tela cheia',
    });
    expect(openReceipt.getAttribute('href')).toBe(
      `/api/expenses/${IDS.expense}/receipt`,
    );
    expect(openReceipt.getAttribute('target')).toBe('_blank');
    expect(openReceipt.getAttribute('rel')).toBe('noopener noreferrer');
    expect(
      within(dialog).getByRole('button', { name: 'Ampliar comprovante' }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Aprovar' }),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole('button', { name: 'Rejeitar' }),
    ).toBeTruthy();
  });

  it.each([
    [
      'recibo de demonstração do seed em png',
      'http://localhost:3333/uploads/sample-receipt.png',
    ],
    [
      'recibo de demonstração do seed em jpg',
      'http://localhost:3333/uploads/sample-receipt.jpg',
    ],
    [
      'recibo enviado em png',
      'http://localhost:3333/uploads/receipts/recibo.png',
    ],
    [
      'recibo enviado em jpeg',
      'http://localhost:3333/uploads/receipts/recibo.jpeg',
    ],
    [
      'recibo enviado em webp',
      'http://localhost:3333/uploads/receipts/recibo.webp',
    ],
  ])('renderiza a rota por despesa para %s', async (_label, receiptUrl) => {
    detail = { ...makeDetail('PENDING'), receiptUrl };
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    const image = (await within(dialog).findByRole('img', {
      name: 'Comprovante da despesa Almoço com cliente',
    })) as HTMLImageElement;
    expect(image.src).toContain(`/api/expenses/${IDS.expense}/receipt`);

    const openReceipt = within(dialog).getByRole('link', {
      name: 'Abrir comprovante em tela cheia',
    });
    expect(openReceipt.getAttribute('href')).toBe(
      `/api/expenses/${IDS.expense}/receipt`,
    );
    expect(within(dialog).queryByText('Comprovante indisponível.')).toBeNull();
  });

  it.each([
    [
      'pdf fora das extensões permitidas',
      'http://localhost:3333/uploads/receipts/recibo.pdf',
    ],
    ['arquivo fora de uploads', 'http://localhost:3333/outra/recibo.png'],
    [
      'subdiretório dentro de receipts',
      'http://localhost:3333/uploads/receipts/sub/recibo.png',
    ],
    [
      'traversal no pathname',
      'http://localhost:3333/uploads/receipts/../segredo.png',
    ],
    [
      'credenciais embutidas na URL',
      'http://user:secret@localhost:3333/uploads/receipts/recibo.png',
    ],
    ['caminho relativo sem origem', '/uploads/receipts/recibo.png'],
  ])(
    'mantém o comprovante indisponível para %s',
    async (_label, receiptUrl) => {
      detail = { ...makeDetail('PENDING'), receiptUrl };
      renderSheet();
      const dialog = await screen.findByRole('dialog');

      expect(
        await within(dialog).findByText('Comprovante indisponível.'),
      ).toBeTruthy();
      expect(within(dialog).queryByRole('img')).toBeNull();
      expect(
        within(dialog).queryByRole('link', {
          name: 'Abrir comprovante em tela cheia',
        }),
      ).toBeNull();
      expect(
        within(dialog).queryByRole('button', {
          name: 'Ampliar comprovante',
        }),
      ).toBeNull();
    },
  );

  it('trata falha de carregamento do comprovante exibindo indisponibilidade', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    const image = (await within(dialog).findByRole('img', {
      name: 'Comprovante da despesa Almoço com cliente',
    })) as HTMLImageElement;
    fireEvent.error(image);

    expect(
      await within(dialog).findByText('Comprovante indisponível.'),
    ).toBeTruthy();
    expect(within(dialog).queryByRole('img')).toBeNull();
    expect(
      within(dialog).queryByRole('link', {
        name: 'Abrir comprovante em tela cheia',
      }),
    ).toBeNull();
    expect(
      within(dialog).queryByRole('button', { name: 'Ampliar comprovante' }),
    ).toBeNull();
  });

  it.each(['REJECTED', 'PAID'] as const)(
    'não oferece transições para despesa %s',
    async (status) => {
      detail = makeDetail(status);
      renderSheet();
      const dialog = await screen.findByRole('dialog');

      expect(
        await within(dialog).findByText(
          'Nenhuma transição disponível para esta despesa.',
        ),
      ).toBeTruthy();
      expect(
        within(dialog).queryByRole('button', { name: 'Aprovar' }),
      ).toBeNull();
      expect(
        within(dialog).queryByRole('button', { name: 'Rejeitar' }),
      ).toBeNull();
      expect(
        within(dialog).queryByRole('button', { name: 'Marcar como paga' }),
      ).toBeNull();
    },
  );

  it('exige motivo válido antes de rejeitar', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'Rejeitar' }),
    );
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirmar rejeição' }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveProperty(
      'textContent',
      'O motivo da rejeição deve ter no mínimo 5 caracteres',
    );
    expect(
      fetchMock.mock.calls.filter(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toHaveLength(0);
  });

  it('mostra erro de transição inválida e sincroniza o estado atual', async () => {
    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          detail = makeDetail('APPROVED');
          return jsonResponse(
            {
              code: 'INVALID_STATUS_TRANSITION',
              message: 'Transição de status inválida',
            },
            409,
          );
        }
        return jsonResponse(detail);
      },
    );
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'Aprovar' }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveProperty(
      'textContent',
      'Transição de status inválida',
    );
    expect(
      await within(dialog).findByRole('button', { name: 'Marcar como paga' }),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      ),
    ).toHaveLength(1);
  });

  it('amplia o comprovante com a mesma imagem e inicia em 100%', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');

    const enlarge = await within(dialog).findByRole('button', {
      name: 'Ampliar comprovante',
    });
    expect((enlarge as HTMLButtonElement).disabled).toBe(false);
    const thumbnail = within(dialog).getByRole('img', {
      name: 'Comprovante da despesa Almoço com cliente',
    }) as HTMLImageElement;
    fireEvent.click(enlarge);

    const zoom = screen.getByRole('dialog', { name: 'Comprovante ampliado' });
    const enlarged = within(zoom).getByRole('img', {
      name: 'Comprovante da despesa Almoço com cliente',
    }) as HTMLImageElement;
    expect(enlarged.src).toBe(thumbnail.src);

    const zoomLevel = within(zoom).getByText('100%');
    expect(zoomLevel.getAttribute('aria-live')).toBe('polite');
  });

  it('controla o zoom entre 100% e 300%', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      await within(dialog).findByRole('button', {
        name: 'Ampliar comprovante',
      }),
    );
    const zoom = screen.getByRole('dialog', { name: 'Comprovante ampliado' });

    const decrease = within(zoom).getByRole('button', {
      name: 'Diminuir zoom',
    }) as HTMLButtonElement;
    const increase = within(zoom).getByRole('button', {
      name: 'Aumentar zoom',
    }) as HTMLButtonElement;
    const originalSize = within(zoom).getByRole('button', {
      name: 'Tamanho original',
    }) as HTMLButtonElement;

    expect(decrease.disabled).toBe(true);
    expect(originalSize.disabled).toBe(true);
    expect(increase.disabled).toBe(false);
    fireEvent.click(decrease);
    expect(within(zoom).getByText('100%')).toBeTruthy();

    fireEvent.click(increase);
    expect(within(zoom).getByText('125%')).toBeTruthy();
    expect(decrease.disabled).toBe(false);
    expect(originalSize.disabled).toBe(false);
    expect(increase.disabled).toBe(false);

    fireEvent.click(originalSize);
    expect(within(zoom).getByText('100%')).toBeTruthy();
    expect(decrease.disabled).toBe(true);
    expect(originalSize.disabled).toBe(true);

    for (let i = 0; i < 8; i += 1) {
      fireEvent.click(increase);
    }
    expect(within(zoom).getByText('300%')).toBeTruthy();
    expect(increase.disabled).toBe(true);
    fireEvent.click(increase);
    expect(within(zoom).getByText('300%')).toBeTruthy();

    for (let i = 0; i < 4; i += 1) {
      fireEvent.click(decrease);
    }
    expect(within(zoom).getByText('200%')).toBeTruthy();
    expect(decrease.disabled).toBe(false);
    expect(increase.disabled).toBe(false);
    expect(originalSize.disabled).toBe(false);
  });

  it('fecha apenas o zoom por Fechar, Esc e clique no backdrop e reabre em 100%', async () => {
    const { onClose } = renderSheet();
    const dialog = await screen.findByRole('dialog');
    const enlarge = await within(dialog).findByRole('button', {
      name: 'Ampliar comprovante',
    });

    const openZoom = () => {
      fireEvent.click(enlarge);
      return screen.getByRole('dialog', { name: 'Comprovante ampliado' });
    };
    const expectSheetStillOpen = () => {
      expect(
        screen.getByRole('dialog', { name: 'Almoço com cliente' }),
      ).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    };

    let zoom = openZoom();
    fireEvent.click(
      within(zoom).getByRole('button', { name: 'Aumentar zoom' }),
    );
    expect(within(zoom).getByText('125%')).toBeTruthy();
    fireEvent.click(within(zoom).getByRole('button', { name: 'Fechar' }));
    expect(
      screen.queryByRole('dialog', { name: 'Comprovante ampliado' }),
    ).toBeNull();
    expectSheetStillOpen();
    zoom = openZoom();
    expect(within(zoom).getByText('100%')).toBeTruthy();

    fireEvent.click(
      within(zoom).getByRole('button', { name: 'Aumentar zoom' }),
    );
    expect(within(zoom).getByText('125%')).toBeTruthy();
    fireEvent.keyDown(zoom, { key: 'Escape', code: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Comprovante ampliado' }),
    ).toBeNull();
    expectSheetStillOpen();
    zoom = openZoom();
    expect(within(zoom).getByText('100%')).toBeTruthy();

    fireEvent.click(
      within(zoom).getByRole('button', { name: 'Aumentar zoom' }),
    );
    expect(within(zoom).getByText('125%')).toBeTruthy();
    const zoomBackdrop = document.querySelector<HTMLElement>(
      '[data-slot="receipt-zoom-backdrop"]',
    );
    expect(zoomBackdrop).toBeTruthy();
    if (!zoomBackdrop) {
      throw new Error('Backdrop do zoom não encontrado');
    }
    fireEvent.pointerDown(zoomBackdrop, {
      pointerType: 'mouse',
      button: 0,
    });
    fireEvent.click(zoomBackdrop);
    expect(
      screen.queryByRole('dialog', { name: 'Comprovante ampliado' }),
    ).toBeNull();
    expectSheetStillOpen();
    zoom = openZoom();
    expect(within(zoom).getByText('100%')).toBeTruthy();

    fireEvent.click(within(zoom).getByRole('button', { name: 'Fechar' }));
    expect(patchCalls()).toHaveLength(0);
  });

  it('mantém o Sheet inerte e o foco preso no zoom enquanto ampliado', async () => {
    renderSheet();
    const sheet = await screen.findByRole('dialog');
    const approve = await within(sheet).findByRole('button', {
      name: 'Aprovar',
    });
    const reject = within(sheet).getByRole('button', { name: 'Rejeitar' });

    fireEvent.click(
      within(sheet).getByRole('button', { name: 'Ampliar comprovante' }),
    );
    const zoom = screen.getByRole('dialog', { name: 'Comprovante ampliado' });

    expect(sheet.getAttribute('aria-hidden')).toBe('true');
    expect(sheet.hasAttribute('data-base-ui-inert')).toBe(true);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(within(sheet).queryByRole('button', { name: 'Aprovar' })).toBeNull();
    expect(
      within(sheet).queryByRole('button', { name: 'Rejeitar' }),
    ).toBeNull();
    expect(approve.isConnected).toBe(true);
    expect(reject.isConnected).toBe(true);

    fireEvent.keyDown(zoom, { key: 'Escape', code: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Comprovante ampliado' }),
    ).toBeNull();
    expect(
      screen.getByRole('dialog', { name: 'Almoço com cliente' }),
    ).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Aprovar' })).toBeTruthy();
  });

  it('desabilita Ampliar comprovante e não abre o zoom enquanto aprova', async () => {
    let resolvePatch: (response: Response) => void = () => {};
    const patchResponse = new Promise<Response>((resolve) => {
      resolvePatch = resolve;
    });
    fetchMock.mockImplementation(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PATCH') {
          return patchResponse;
        }
        return jsonResponse(detail);
      },
    );

    renderSheet();
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      await within(dialog).findByRole('button', { name: 'Aprovar' }),
    );
    expect(
      await within(dialog).findByRole('button', { name: 'Aprovando…' }),
    ).toBeTruthy();

    const enlarge = within(dialog).getByRole('button', {
      name: 'Ampliar comprovante',
    }) as HTMLButtonElement;
    expect(enlarge.disabled).toBe(true);
    const callsBeforeClick = fetchMock.mock.calls.length;
    fireEvent.click(enlarge);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeClick);
    expect(
      screen.queryByRole('dialog', { name: 'Comprovante ampliado' }),
    ).toBeNull();
    expect(
      within(dialog).getByRole('button', { name: 'Aprovando…' }),
    ).toBeTruthy();
    expect(patchCalls()).toHaveLength(1);

    resolvePatch(jsonResponse(detail));
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: 'Aprovar' }),
      ).toBeTruthy();
    });
  });
});
