import { Directory, File, Paths } from 'expo-file-system';
import type {
  OfflineReceiptFile,
  OfflineReceiptMimeType,
} from './offlineQueue';

const DIRECTORY_NAME = 'offline-receipts';

const EXTENSION_BY_MIME: Record<OfflineReceiptMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Copia o comprovante para o document directory. A URI do picker vive em
 * cache e pode sumir antes do drain.
 */
export async function copyReceiptForQueue(
  source: OfflineReceiptFile,
  itemId: string,
): Promise<OfflineReceiptFile> {
  const directory = new Directory(Paths.document, DIRECTORY_NAME);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  const destination = new File(
    directory,
    `${itemId}.${EXTENSION_BY_MIME[source.mimeType]}`,
  );
  if (destination.exists) {
    destination.delete();
  }
  await new File(source.uri).copy(destination);
  return {
    uri: destination.uri,
    name: source.name,
    mimeType: source.mimeType,
  };
}

export function deleteQueuedReceipt(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch (error) {
    console.warn(
      'Não foi possível apagar o comprovante da fila offline.',
      error,
    );
  }
}
