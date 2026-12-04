import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export type ImagePickSource = 'library' | 'camera';

export interface ImageValidationOptions {
  minWidth?: number;
  minHeight?: number;
  maxBytes?: number;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const mimeFromName = (name: string | null | undefined): string => {
  const value = (name ?? '').toLowerCase();
  if (value.endsWith('.png')) return 'image/png';
  if (value.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
};

const assetMimeType = (asset: ImagePicker.ImagePickerAsset): string =>
  asset.mimeType ?? mimeFromName(asset.fileName ?? asset.uri);

const readWebImageSize = (uri: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve) => {
    const ImageCtor = (globalThis as { Image?: new () => HTMLImageElement }).Image;
    if (!ImageCtor) {
      resolve({ width: 0, height: 0 });
      return;
    }
    const image = new ImageCtor();
    image.onload = () => resolve({ width: image.width, height: image.height });
    image.onerror = () => resolve({ width: 0, height: 0 });
    image.src = uri;
  });

const pickWebImage = async (
  source: ImagePickSource,
): Promise<ImagePicker.ImagePickerAsset | null> => {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc) throw new Error('La seleccion de fotos no esta disponible en este navegador.');

  return new Promise((resolve, reject) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    if (source === 'camera') input.setAttribute('capture', 'environment');
    input.style.display = 'none';
    doc.body.appendChild(input);

    const cleanup = () => {
      input.remove();
    };

    input.addEventListener('change', () => {
      void (async () => {
        try {
          const file = input.files?.[0];
          if (!file) {
            cleanup();
            resolve(null);
            return;
          }
          const uri = URL.createObjectURL(file);
          const size = await readWebImageSize(uri);
          cleanup();
          resolve({
            uri,
            fileName: file.name || `foto-${Date.now()}.jpg`,
            mimeType: file.type || mimeFromName(file.name),
            fileSize: file.size,
            width: size.width,
            height: size.height,
            file,
          } as unknown as ImagePicker.ImagePickerAsset);
        } catch (error) {
          cleanup();
          reject(error);
        }
      })();
    });

    input.addEventListener('cancel', () => {
      cleanup();
      resolve(null);
    });

    input.click();
  });
};

export const validateImageAsset = (
  asset: ImagePicker.ImagePickerAsset,
  options: ImageValidationOptions = {},
): void => {
  const mimeType = assetMimeType(asset);
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
    throw new Error('Formato no permitido. Usa una imagen JPEG, PNG o WebP.');
  }
  const size = asset.file?.size ?? asset.fileSize ?? 0;
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
  if (size > maxBytes) {
    throw new Error(
      `La imagen supera el limite de ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    );
  }
  if (options.minWidth && asset.width > 0 && asset.width < options.minWidth) {
    throw new Error(
      `La imagen es muy pequena. Usa al menos ${options.minWidth} px de ancho.`,
    );
  }
  if (options.minHeight && asset.height > 0 && asset.height < options.minHeight) {
    throw new Error(
      `La imagen es muy pequena. Usa al menos ${options.minHeight} px de alto.`,
    );
  }
};

export const pickImage = async (
  source: ImagePickSource = 'library',
): Promise<ImagePicker.ImagePickerAsset | null> => {
  if (Platform.OS === 'web') {
    const asset = await pickWebImage(source);
    if (!asset) return null;
    validateImageAsset(asset);
    return asset;
  }

  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Necesitamos permiso para usar la camara.');
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets.length) return null;
    validateImageAsset(result.assets[0]);
    return result.assets[0];
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Necesitamos permiso para acceder a tus fotos.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.8,
    allowsEditing: false,
  });
  if (result.canceled || !result.assets.length) return null;
  validateImageAsset(result.assets[0]);
  return result.assets[0];
};

export const pickCameraImage = (): Promise<ImagePicker.ImagePickerAsset | null> =>
  pickImage('camera');

export const pickGalleryImage = (): Promise<ImagePicker.ImagePickerAsset | null> =>
  pickImage('library');

export const imageFormData = (
  asset: ImagePicker.ImagePickerAsset,
  field = 'file',
  extra: Record<string, string> = {},
): FormData => {
  const form = new FormData();
  Object.entries(extra).forEach(([key, value]) => form.append(key, value));
  const name = asset.fileName ?? `archivo-${Date.now()}.jpg`;
  const type = assetMimeType(asset);

  if (asset.file) {
    form.append(field, asset.file, name);
  } else {
    form.append(field, {
      uri: asset.uri,
      name,
      type,
    } as unknown as Blob);
  }
  return form;
};
