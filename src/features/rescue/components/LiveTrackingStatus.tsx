import { Text } from 'react-native';
import { useEffect, useState } from 'react';
import { useI18n } from '@/src/i18n';
import { Colors } from '@/src/constants/colors';
import { Typography } from '@/src/constants/spacing';
import type { ProviderTracking } from '@/src/types/rescue';

export function LiveTrackingStatus({ data, failed }: { data?: ProviderTracking; failed: boolean }) {
  const en = useI18n((s) => s.language === 'en');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);
  const fresh =
    !failed &&
    data?.status === 'live' &&
    Boolean(data.location) &&
    now - Date.parse(data.location!.recordedAt) <= 30_000;
  const time = data?.location
    ? new Date(data.location.recordedAt).toLocaleTimeString(en ? 'en-US' : 'vi-VN')
    : '';
  return (
    <Text style={{ ...Typography.caption, color: fresh ? Colors.success : Colors.textMuted }}>
      {fresh
        ? en
          ? `Provider location · ${time}`
          : `Vị trí cứu hộ viên · ${time}`
        : failed || data?.status === 'stale' || data?.location
          ? en
            ? 'Location updates interrupted. You can call the provider.'
            : 'Vị trí đang gián đoạn. Bạn có thể gọi cứu hộ viên.'
          : en
            ? 'Waiting for the provider to share their location.'
            : 'Đang chờ cứu hộ viên chia sẻ vị trí.'}
    </Text>
  );
}
