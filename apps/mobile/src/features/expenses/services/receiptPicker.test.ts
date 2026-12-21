import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import { openSettings, pickFromLibrary, takePhoto } from './receiptPicker';

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: {
    Automatic: 'automatic',
    Compatible: 'compatible',
    Current: 'current',
  },
}));

jest.mock('react-native', () => ({
  Linking: { openSettings: jest.fn() },
}));

const mockImagePicker = jest.mocked(ImagePicker);
const mockLinking = jest.mocked(Linking);

const ASSET = {
  uri: 'file:///cache/foto.jpg',
  fileName: 'foto.jpg',
  fileSize: 2048,
  mimeType: 'image/jpeg',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('takePhoto', () => {
  it('pede permissão de câmera antes do launch', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [ASSET],
    } as never);

    const outcome = await takePhoto();

    expect(outcome).toEqual({ status: 'picked', asset: ASSET });
    expect(mockImagePicker.requestCameraPermissionsAsync).toHaveBeenCalledTimes(
      1,
    );
    const options = mockImagePicker.launchCameraAsync.mock.calls[0]![0]!;
    expect(options).toEqual({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.6,
      base64: false,
      exif: false,
    });
  });

  it('devolve permission-denied com canAskAgain quando negada', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);

    expect(await takePhoto()).toEqual({
      status: 'permission-denied',
      source: 'camera',
      canAskAgain: true,
    });
    expect(mockImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('devolve canAskAgain false na negação definitiva', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);

    expect(await takePhoto()).toEqual({
      status: 'permission-denied',
      source: 'camera',
      canAskAgain: false,
    });
  });

  it('trata cancelamento sem alterar nada', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchCameraAsync.mockResolvedValue({
      canceled: true,
      assets: null,
    } as never);

    expect(await takePhoto()).toEqual({ status: 'canceled' });
  });

  it('converte exceção do módulo em error com mensagem de câmera', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchCameraAsync.mockRejectedValue(new Error('boom'));

    expect(await takePhoto()).toEqual({
      status: 'error',
      message: 'Não foi possível abrir a câmera. Tente novamente.',
    });
  });

  it('converte rejeição da permissão de câmera em error, sem launch', async () => {
    mockImagePicker.requestCameraPermissionsAsync.mockRejectedValue(
      new Error('permissão falhou'),
    );

    expect(await takePhoto()).toEqual({
      status: 'error',
      message: 'Não foi possível abrir a câmera. Tente novamente.',
    });
    expect(mockImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });
});

describe('pickFromLibrary', () => {
  it('pede permissão de galeria antes do launch e usa representação compatível', async () => {
    mockImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [ASSET],
    } as never);

    const outcome = await pickFromLibrary();

    expect(outcome).toEqual({ status: 'picked', asset: ASSET });
    const options = mockImagePicker.launchImageLibraryAsync.mock.calls[0]![0]!;
    expect(options).toEqual({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.6,
      base64: false,
      exif: false,
      preferredAssetRepresentationMode: 'compatible',
    });
  });

  it('devolve permission-denied quando a galeria é negada', async () => {
    mockImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);

    expect(await pickFromLibrary()).toEqual({
      status: 'permission-denied',
      source: 'library',
      canAskAgain: true,
    });
    expect(mockImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('converte exceção do módulo em error com mensagem de galeria', async () => {
    mockImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchImageLibraryAsync.mockRejectedValue(new Error('x'));

    expect(await pickFromLibrary()).toEqual({
      status: 'error',
      message: 'Não foi possível abrir a galeria. Tente novamente.',
    });
  });

  it('mapeia resultado sem assets para error', async () => {
    mockImagePicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    mockImagePicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [],
    } as never);

    expect(await pickFromLibrary()).toEqual({
      status: 'error',
      message: 'Não foi possível abrir a galeria. Tente novamente.',
    });
  });

  it('converte rejeição da permissão da galeria em error, sem launch', async () => {
    mockImagePicker.requestMediaLibraryPermissionsAsync.mockRejectedValue(
      new Error('permissão falhou'),
    );

    expect(await pickFromLibrary()).toEqual({
      status: 'error',
      message: 'Não foi possível abrir a galeria. Tente novamente.',
    });
    expect(mockImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });
});

describe('openSettings', () => {
  it('abre as configurações do sistema via Linking', async () => {
    mockLinking.openSettings.mockResolvedValue(undefined);

    await openSettings();

    expect(mockLinking.openSettings).toHaveBeenCalledTimes(1);
  });

  it('resolve sem lançar quando Linking.openSettings rejeita', async () => {
    mockLinking.openSettings.mockRejectedValueOnce(
      new Error('settings indisponível'),
    );

    await expect(openSettings()).resolves.toBeUndefined();
    expect(mockLinking.openSettings).toHaveBeenCalledTimes(1);
  });
});
