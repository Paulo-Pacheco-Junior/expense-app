import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import type { ReceiptAsset } from '../models/receipt-upload';

/**
 * Encapsula o `expo-image-picker` e o deep link para as configurações
 * do sistema. A View e a ViewModel nunca importam o módulo nativo
 * diretamente — aqui é o único ponto com permissões e launches, o que
 * facilita mockar em teste e trocar comportamento por plataforma.
 */

export type ReceiptPickerSource = 'camera' | 'library';

export type ReceiptPickerOutcome =
  | { status: 'picked'; asset: ReceiptAsset }
  | { status: 'canceled' }
  | {
      status: 'permission-denied';
      source: ReceiptPickerSource;
      canAskAgain: boolean;
    }
  | { status: 'error'; message: string };

export type ReceiptPickerService = {
  takePhoto(): Promise<ReceiptPickerOutcome>;
  pickFromLibrary(): Promise<ReceiptPickerOutcome>;
  openSettings(): Promise<void>;
};

export const RECEIPT_CAMERA_FAILURE_MESSAGE =
  'Não foi possível abrir a câmera. Tente novamente.';
export const RECEIPT_LIBRARY_FAILURE_MESSAGE =
  'Não foi possível abrir a galeria. Tente novamente.';

/** `mediaTypes: ['images']` só interessa a imagens; sem edição, sem base64/EXIF. */
const BASE_LAUNCH_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  quality: 0.6,
  base64: false,
  exif: false,
};

function toAsset(asset: ImagePicker.ImagePickerAsset): ReceiptAsset {
  return {
    uri: asset.uri,
    fileName: asset.fileName,
    fileSize: asset.fileSize,
    mimeType: asset.mimeType,
  };
}

function toOutcome(
  result: ImagePicker.ImagePickerResult,
  failureMessage: string,
): ReceiptPickerOutcome {
  if (result.canceled) {
    return { status: 'canceled' };
  }
  const asset = result.assets[0];
  if (!asset) {
    return { status: 'error', message: failureMessage };
  }
  return { status: 'picked', asset: toAsset(asset) };
}

/**
 * Câmera exige permissão; qualquer falha (permissão ou launch) vira
 * `{ status: 'error' }` — esta função nunca rejeita.
 */
export async function takePhoto(): Promise<ReceiptPickerOutcome> {
  try {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      return {
        status: 'permission-denied',
        source: 'camera',
        canAskAgain: permission.canAskAgain,
      };
    }

    const result = await ImagePicker.launchCameraAsync(BASE_LAUNCH_OPTIONS);
    return toOutcome(result, RECEIPT_CAMERA_FAILURE_MESSAGE);
  } catch {
    return { status: 'error', message: RECEIPT_CAMERA_FAILURE_MESSAGE };
  }
}

/**
 * Permissão da galeria antes do launch (evita o diálogo pós-seleção no
 * iOS); qualquer falha vira `{ status: 'error' }` — nunca rejeita.
 */
export async function pickFromLibrary(): Promise<ReceiptPickerOutcome> {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return {
        status: 'permission-denied',
        source: 'library',
        canAskAgain: permission.canAskAgain,
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      ...BASE_LAUNCH_OPTIONS,
      // iOS: favorece a representação mais compatível (JPEG) em vez
      // de devolver HEIC direto da galeria.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    return toOutcome(result, RECEIPT_LIBRARY_FAILURE_MESSAGE);
  } catch {
    return { status: 'error', message: RECEIPT_LIBRARY_FAILURE_MESSAGE };
  }
}

export async function openSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch {
    // Abrir as configurações pode falhar em alguns ambientes; o botão
    // apenas não faz nada, sem rejeitar a promise do serviço.
  }
}

export const receiptPickerService: ReceiptPickerService = {
  takePhoto,
  pickFromLibrary,
  openSettings,
};
