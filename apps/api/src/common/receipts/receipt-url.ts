const RECEIPT_PATH =
  /^\/uploads\/receipts\/[^/?#]+\.(?:jpg|jpeg|png|webp)$/i;
const SAMPLE_RECEIPT_PATH =
  /^\/uploads\/sample-receipt\.(?:jpg|jpeg|png|webp)$/i;

export function isAllowedReceiptUrl(
  receiptUrl: string,
  apiPublicUrl: string,
): boolean {
  let parsed: URL;
  let base: URL;

  try {
    parsed = new URL(receiptUrl);
    base = new URL(apiPublicUrl);
  } catch {
    return false;
  }

  if (parsed.origin !== base.origin) {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }

  if (pathname.includes('..') || pathname.includes('\\')) {
    return false;
  }

  return RECEIPT_PATH.test(pathname) || SAMPLE_RECEIPT_PATH.test(pathname);
}
