import { Linking, Platform } from 'react-native';
import { appDialog } from '@/src/components/atoms/ConfirmDialog';

export function browserLocationGuidance(english: boolean) {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return english
      ? 'Location requires HTTPS or localhost. On this PC, open the app through localhost; for another device use HTTPS. You can also select your location on the map.'
      : 'Trình duyệt chỉ cho lấy vị trí qua HTTPS hoặc localhost. Trên PC này, hãy mở app bằng localhost; thiết bị khác cần HTTPS. Bạn vẫn có thể chọn vị trí trực tiếp trên bản đồ.';
  }
  return english
    ? 'Open the site controls beside the address bar, allow Location, then try again. If still blocked, check your browser and computer location permissions. You can also select your location on the map.'
    : 'Mở cài đặt trang web ở biểu tượng cạnh thanh địa chỉ, cho phép Vị trí rồi thử lại. Nếu vẫn bị chặn, kiểm tra quyền vị trí của trình duyệt và máy tính. Bạn cũng có thể chọn vị trí trực tiếp trên bản đồ.';
}

export async function openLocationSettings(english: boolean) {
  if (Platform.OS === 'web') {
    appDialog.alert(english ? 'Allow location' : 'Hướng dẫn bật vị trí', browserLocationGuidance(english));
    return;
  }
  try {
    await Linking.openSettings();
  } catch {
    appDialog.alert(
      english ? 'Location settings' : 'Cài đặt vị trí',
      english
        ? 'Could not open settings. Open your device settings and allow location for Moki Rescue.'
        : 'Không mở được cài đặt. Hãy vào cài đặt thiết bị và cho phép Moki Rescue dùng vị trí.',
    );
  }
}
