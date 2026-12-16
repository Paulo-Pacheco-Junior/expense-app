import { allowedReceiptPathname } from '@expenseapp/shared';

const RECEIPT_CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface ResolvedReceiptPath {
  /** Caminho validado dentro de `/uploads` (ex.: `/uploads/receipts/a.png`). */
  pathname: string;
  /** Content-Type real derivado da extensão permitida. */
  contentType: string;
}

function hasAllowedOrigin(receiptUrl: string, apiPublicUrl: string): boolean {
  let parsed: URL;
  let base: URL;

  try {
    parsed = new URL(receiptUrl);
    base = new URL(apiPublicUrl);
  } catch {
    return false;
  }

  return parsed.origin === base.origin;
}

/**
 * Valida o pathname do comprovante quando a URL usa a origem atual de
 * `API_PUBLIC_URL` (entrada de novos `receiptUrl` no create/upload).
 */
export function isAllowedReceiptUrl(
  receiptUrl: string,
  apiPublicUrl: string,
): boolean {
  return (
    hasAllowedOrigin(receiptUrl, apiPublicUrl) &&
    allowedReceiptPathname(receiptUrl) !== null
  );
}

/**
 * Valida o `receiptUrl` gravado e devolve o caminho autorizado a ser
 * resolvido no disco, com o Content-Type real do arquivo. A origem gravada
 * não precisa bater com `API_PUBLIC_URL` atual: o pathname é a única parte
 * usada para localizar o arquivo, dentro da allowlist e sem traversal.
 */
export function resolveReceiptPath(
  receiptUrl: string,
): ResolvedReceiptPath | null {
  const pathname = allowedReceiptPathname(receiptUrl);
  if (!pathname) {
    return null;
  }

  const extension = pathname.split('.').pop()?.toLowerCase();
  const contentType = extension
    ? RECEIPT_CONTENT_TYPE_BY_EXTENSION[extension]
    : undefined;

  if (!contentType) {
    return null;
  }

  return { pathname, contentType };
}
