const RECEIPT_PATH = /^\/uploads\/receipts\/[^/?#]+\.(?:jpg|jpeg|png|webp)$/i;
const SAMPLE_RECEIPT_PATH =
  /^\/uploads\/sample-receipt\.(?:jpg|jpeg|png|webp)$/i;

/**
 * Extrai e valida o pathname de um comprovante permitido.
 *
 * Aplica a allowlist de pastas/extensões e recusa credenciais embutidas,
 * path traversal e caminhos fora de `/uploads/receipts` ou do comprovante de
 * demonstração. Não valida origem: quem grava a URL decide se exige a origem
 * atual de `API_PUBLIC_URL`, enquanto a leitura do arquivo já gravado aceita
 * qualquer origem desde que o pathname seja permitido.
 */
export function allowedReceiptPathname(receiptUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(receiptUrl);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }

  if (pathname.includes('..') || pathname.includes('\\')) {
    return null;
  }

  if (!RECEIPT_PATH.test(pathname) && !SAMPLE_RECEIPT_PATH.test(pathname)) {
    return null;
  }

  return pathname;
}
