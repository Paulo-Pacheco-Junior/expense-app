/**
 * Limites e resolução de arquivo do comprovante, espelhando a validação
 * do endpoint `POST /uploads/receipt` (5 MB; JPEG, PNG ou WebP). As
 * checagens aqui são client-side: o servidor continua sendo a autoridade
 * (ex.: `fileSize` ausente segue para a API, que responde 413 se exceder).
 */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export const ALLOWED_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type ReceiptMimeType = (typeof ALLOWED_RECEIPT_MIME_TYPES)[number];

/** Asset bruto devolvido pelo `expo-image-picker` (subconjunto usado). */
export type ReceiptAsset = {
  uri: string;
  fileName?: string | null;
  fileSize?: number;
  mimeType?: string | null;
};

/** Descritor pronto para o `FormData` do upload. */
export type ReceiptFile = {
  uri: string;
  name: string;
  type: ReceiptMimeType;
};

export type ReceiptFileResult =
  { status: 'ok'; file: ReceiptFile } | { status: 'error'; message: string };

export const RECEIPT_UNSUPPORTED_TYPE_MESSAGE =
  'Formato não suportado. Use JPEG, PNG ou WebP.';
export const RECEIPT_TOO_LARGE_MESSAGE =
  'O comprovante deve ter no máximo 5 MB.';
export const RECEIPT_EMPTY_FILE_MESSAGE =
  'Arquivo inválido. Escolha outra imagem.';

const EXTENSION_BY_MIME: Record<ReceiptMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MIME_BY_EXTENSION: Record<string, ReceiptMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function extensionOf(value: string): string | null {
  const match = /\.([a-z0-9]+)$/i.exec(value.trim());
  return match ? match[1]!.toLowerCase() : null;
}

function sanitizeFileName(rawName: string | null | undefined): string {
  const baseName = (rawName ?? '').split(/[\\/]/).pop()?.trim();
  return baseName && baseName !== '.' ? baseName : '';
}

function hasCoherentExtension(name: string, type: ReceiptMimeType): boolean {
  const extension = extensionOf(name);
  if (!extension) {
    return false;
  }
  const mime = MIME_BY_EXTENSION[extension];
  if (!mime) {
    return false;
  }
  // `jpg` e `jpeg` já mapeiam ambos para `image/jpeg`.
  return mime === type;
}

/**
 * Resolve o asset do picker em um `ReceiptFile` válido ou uma mensagem de
 * erro amigável. MIME vem do `asset.mimeType` quando presente; sem MIME
 * conhecido, cai na extensão de `fileName`/`uri`. Nome sem extensão
 * coerente vira `comprovante.<ext>`.
 */
export function resolveReceiptFile(asset: ReceiptAsset): ReceiptFileResult {
  const reportedMime = (asset.mimeType ?? '').trim().toLowerCase();

  let type: ReceiptMimeType | null = null;
  if (
    (ALLOWED_RECEIPT_MIME_TYPES as readonly string[]).includes(reportedMime)
  ) {
    type = reportedMime as ReceiptMimeType;
  } else if (reportedMime === '') {
    // Sem MIME reportado (comum em alguns Androids), tenta a extensão.
    const extension =
      extensionOf(asset.fileName ?? '') ?? extensionOf(asset.uri);
    type = extension ? (MIME_BY_EXTENSION[extension] ?? null) : null;
  }

  if (!type) {
    return { status: 'error', message: RECEIPT_UNSUPPORTED_TYPE_MESSAGE };
  }

  if (asset.fileSize === 0) {
    return { status: 'error', message: RECEIPT_EMPTY_FILE_MESSAGE };
  }
  if (asset.fileSize !== undefined && asset.fileSize > MAX_RECEIPT_BYTES) {
    return { status: 'error', message: RECEIPT_TOO_LARGE_MESSAGE };
  }

  const sanitized = sanitizeFileName(asset.fileName);
  const name = hasCoherentExtension(sanitized, type)
    ? sanitized
    : `comprovante.${EXTENSION_BY_MIME[type]}`;

  return { status: 'ok', file: { uri: asset.uri, name, type } };
}
