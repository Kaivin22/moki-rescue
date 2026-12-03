import { Platform } from 'react-native';

export interface PickedChatImage {
  base64: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  previewUri: string;
}

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;
const MAX_UPLOAD_BYTES = 1_900_000;

async function compressWebImage(file: File): Promise<PickedChatImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    return { base64, contentType: 'image/jpeg', previewUri: dataUrl };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Tệp không phải hình ảnh hợp lệ.'));
    el.src = dataUrl;
  });

  let { width, height } = img;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    return { base64, contentType: 'image/jpeg', previewUri: dataUrl };
  }
  ctx.drawImage(img, 0, 0, width, height);

  let quality = JPEG_QUALITY;
  let outputUrl = canvas.toDataURL('image/jpeg', quality);
  let base64 = outputUrl.split(',')[1] ?? '';
  while (base64.length * 0.75 > MAX_UPLOAD_BYTES && quality > 0.4) {
    quality -= 0.12;
    outputUrl = canvas.toDataURL('image/jpeg', quality);
    base64 = outputUrl.split(',')[1] ?? '';
  }

  return {
    base64,
    contentType: 'image/jpeg',
    previewUri: outputUrl,
  };
}

function pickWebImage(): Promise<PickedChatImage | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp,image/*';
    input.style.display = 'none';

    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };

    input.onchange = () => {
      const file = input.files?.[0];
      cleanup();
      if (!file) {
        resolve(null);
        return;
      }
      compressWebImage(file).then(resolve, reject);
    };

    input.oncancel = () => {
      cleanup();
      resolve(null);
    };

    document.body.appendChild(input);
    input.click();
  });
}

async function pickNativeImage(): Promise<PickedChatImage | null> {
  const ImagePicker = await import('expo-image-picker');
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Vui lòng cấp quyền truy cập thư viện ảnh để gửi hình.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.72,
    base64: true,
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const asset = result.assets[0];
  if (!asset.base64) {
    throw new Error('Không thể đọc dữ liệu ảnh vừa chọn.');
  }

  const rawMime = (asset.mimeType ?? 'image/jpeg').toLowerCase();
  const contentType: PickedChatImage['contentType'] =
    rawMime === 'image/png' ? 'image/png' : rawMime === 'image/webp' ? 'image/webp' : 'image/jpeg';

  return {
    base64: asset.base64,
    contentType,
    previewUri: asset.uri || `data:${contentType};base64,${asset.base64}`,
  };
}

export async function pickChatImage(): Promise<PickedChatImage | null> {
  if (Platform.OS === 'web') {
    return pickWebImage();
  }
  return pickNativeImage();
}
