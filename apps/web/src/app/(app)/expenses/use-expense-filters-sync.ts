'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  canonicalizeExpenseSearchParams,
  parseExpenseFilters,
  serializeExpenseFilters,
} from '@/app/(app)/expenses/expense-filters';
import type { ExpenseListFilters } from '@/app/(app)/expenses/expense-filters';

export const SEARCH_DEBOUNCE_MS = 350;

export type NavigationMode = 'push' | 'replace';

export type ExpenseFiltersSync = {
  filters: ExpenseListFilters;
  searchDraft: string;
  setSearchDraft: (value: string) => void;
  applyFilters: (
    patch: Partial<ExpenseListFilters>,
    mode: NavigationMode,
  ) => void;
  clearFilters: () => void;
  goToPage: (delta: number, totalPages: number) => void;
};

function sameFilters(
  left: ExpenseListFilters,
  right: ExpenseListFilters,
): boolean {
  return (
    left.page === right.page &&
    left.status === right.status &&
    left.costCenterId === right.costCenterId &&
    left.search === right.search
  );
}

/**
 * Mantém os filtros de despesas em sincronia com a URL.
 *
 * A URL é a fonte da verdade: sempre que ela muda (navegação própria, voltar ou
 * avançar do histórico) o estado é reconciliado com os filtros parseados. As
 * intenções pendentes servem apenas para saber se a mudança partiu da tela e,
 * assim, preservar o rascunho da busca enquanto a digitação ainda não foi
 * aplicada. Como o estado sempre converge para a URL, uma intenção descartada
 * nunca deixa a fila obsoleta nem bloqueia novas navegações.
 */
export function useExpenseFiltersSync(): ExpenseFiltersSync {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();

  const [filters, setFilters] = useState<ExpenseListFilters>(() =>
    parseExpenseFilters(new URLSearchParams(searchParamsString)),
  );
  const [searchDraft, setSearchDraftState] = useState(
    () => filters.search ?? '',
  );

  const routerRef = useRef(router);
  const pathnameRef = useRef(pathname);
  const urlRef = useRef(searchParamsString);
  const filtersRef = useRef(filters);
  const ownNavigationCanonicalsRef = useRef(new Set<string>());
  const latestIntentRef = useRef<string | null>(null);

  useEffect(() => {
    routerRef.current = router;
    pathnameRef.current = pathname;
  }, [router, pathname]);

  const navigate = useCallback(
    (next: ExpenseListFilters, mode: NavigationMode) => {
      const currentUrl = urlRef.current;
      const requestedUrl = latestIntentRef.current ?? currentUrl;
      const canonical = serializeExpenseFilters(next, currentUrl);
      if (canonical === requestedUrl) {
        return;
      }
      latestIntentRef.current = canonical;
      ownNavigationCanonicalsRef.current.add(canonical);
      const href = canonical
        ? `${pathnameRef.current}?${canonical}`
        : pathnameRef.current;
      const currentRouter = routerRef.current;
      startTransition(() => {
        if (mode === 'replace') {
          currentRouter.replace(href, { scroll: false });
        } else {
          currentRouter.push(href, { scroll: false });
        }
      });
    },
    [],
  );

  const applyFilters = useCallback(
    (patch: Partial<ExpenseListFilters>, mode: NavigationMode) => {
      const next: ExpenseListFilters = { ...filtersRef.current, ...patch };
      filtersRef.current = next;
      setFilters(next);
      navigate(next, mode);
    },
    [navigate],
  );

  const setSearchDraft = useCallback((value: string) => {
    setSearchDraftState(value);
  }, []);

  const clearFilters = useCallback(() => {
    setSearchDraftState('');
    applyFilters(
      {
        status: undefined,
        costCenterId: undefined,
        search: undefined,
        page: 1,
      },
      'push',
    );
  }, [applyFilters]);

  const goToPage = useCallback(
    (delta: number, totalPages: number) => {
      const next = filtersRef.current.page + delta;
      if (next < 1) {
        return;
      }
      if (delta > 0 && totalPages < 1) {
        return;
      }
      if (delta > 0 && next > totalPages) {
        return;
      }
      applyFilters({ page: next }, 'push');
    },
    [applyFilters],
  );

  useEffect(() => {
    const url = searchParamsString;
    const parsed = parseExpenseFilters(new URLSearchParams(url));
    const canonical = canonicalizeExpenseSearchParams(url);
    const previousSearch = parseExpenseFilters(
      new URLSearchParams(urlRef.current),
    ).search;

    const isOwnNavigation = ownNavigationCanonicalsRef.current.has(url);
    if (isOwnNavigation) {
      if (latestIntentRef.current === url) {
        ownNavigationCanonicalsRef.current.clear();
        latestIntentRef.current = null;
      } else {
        ownNavigationCanonicalsRef.current.delete(url);
        // O commit intermediário pode ter coalescido ou abandonado a última
        // intenção. Ela não pode continuar bloqueando uma nova navegação.
        latestIntentRef.current = null;
      }
    } else {
      ownNavigationCanonicalsRef.current.clear();
      latestIntentRef.current = null;
    }

    urlRef.current = url;
    filtersRef.current = parsed;
    setFilters((previous) =>
      sameFilters(previous, parsed) ? previous : parsed,
    );

    if (!isOwnNavigation && parsed.search !== previousSearch) {
      setSearchDraftState(parsed.search ?? '');
    }

    if (canonical !== url) {
      navigate(parsed, 'replace');
    }
  }, [navigate, searchParamsString]);

  useEffect(() => {
    const next = searchDraft.trim();
    if (next === (filters.search ?? '')) {
      return;
    }
    const timeout = window.setTimeout(() => {
      if (next === (filtersRef.current.search ?? '')) {
        return;
      }
      applyFilters(
        {
          search: next.length > 0 ? next : undefined,
          page: 1,
        },
        'replace',
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timeout);
    };
  }, [applyFilters, filters.search, searchDraft]);

  return {
    filters,
    searchDraft,
    setSearchDraft,
    applyFilters,
    clearFilters,
    goToPage,
  };
}
