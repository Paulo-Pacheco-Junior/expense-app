import { allowedReceiptPathname } from '@expenseapp/shared';
import type { ImageSourcePropType } from 'react-native';

export type ReceiptImageSource = ImageSourcePropType;

type BuildReceiptSourceInput = {
  expenseId: string;
  /** URL gravada na despesa; serve apenas de allowlist, nunca é carregada. */
  receiptUrl: string;
  accessToken: string | null;
  apiUrl: string;
};

/**
 * Monta a fonte autenticada do comprovante para `<Image>`.
 *
 * O `receiptUrl` gravado na despesa nunca é usado como imagem: ele só
 * passa pela allowlist `allowedReceiptPathname`. A imagem sai sempre do
 * endpoint autenticado `GET /expenses/:id/receipt`, com o token no
 * header `Authorization`. Retorna `null` quando não há token, quando a
 * URL não é permitida ou quando falta a origem da API.
 */
export function buildReceiptSource({
  expenseId,
  receiptUrl,
  accessToken,
  apiUrl,
}: BuildReceiptSourceInput): ReceiptImageSource | null {
  if (!accessToken || !apiUrl) {
    return null;
  }

  if (allowedReceiptPathname(receiptUrl) === null) {
    return null;
  }

  return {
    uri: `${apiUrl}/expenses/${expenseId}/receipt`,
    headers: { Authorization: `Bearer ${accessToken}` },
  };
}
