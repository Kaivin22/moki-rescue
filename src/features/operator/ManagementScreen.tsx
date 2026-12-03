import type { ComponentProps } from 'react';
import { useRouter, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationCard, type NavigationTone } from '@/src/components/atoms/NavigationCard';
import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';
import { useFunctionNotices } from '@/src/features/communications/useFunctionNotices';
import type { NoticeSection } from '@/src/features/communications/functionNotices';
import { OperatorPage } from './OperatorPage';

type Item = [
  string,
  string,
  Href,
  ComponentProps<typeof NavigationCard>['icon'],
  NavigationTone,
  NoticeSection?,
];
const groups: { title: [string, string]; dotColor: string; items: Item[] }[] = [
  {
    title: ['Vận hành & xử lý sự cố', 'Operations & support'],
    dotColor: Colors.amber,
    items: [
      [
        'Ca cần chú ý',
        'Cases needing attention',
        '/operator/attention',
        'warning-outline',
        'warning',
        'attention',
      ],
      [
        'Khiếu nại & sự cố',
        'Complaints & incidents',
        '/operator/incidents',
        'flag-outline',
        'error',
        'incidents',
      ],
      [
        'Cảnh báo chất lượng',
        'Quality alerts',
        '/operator/quality-alerts',
        'alert-circle-outline',
        'warning',
        'quality',
      ],
      ['Phiếu hỗ trợ', 'Support tickets', '/support', 'chatbubbles-outline', 'primary', 'support'],
    ],
  },
  {
    title: ['Đối tác & dịch vụ', 'Partners & services'],
    dotColor: Colors.teal,
    items: [
      [
        'Duyệt đăng ký cửa hàng',
        'Shop applications',
        '/partnership/applications',
        'storefront-outline',
        'teal',
        'applications',
      ],
      ['Đội cứu hộ', 'Rescue teams', '/operator/teams', 'people-outline', 'primary', 'teams'],
      ['Danh mục dịch vụ', 'Service catalog', '/operator/services', 'construct-outline', 'success'],
    ],
  },
  {
    title: ['Người dùng & phân quyền', 'Users & permissions'],
    dotColor: Colors.indigo,
    items: [
      [
        'Tài khoản & phân quyền',
        'Accounts & permissions',
        '/operator/providers',
        'person-outline',
        'indigo',
        'accounts',
      ],
    ],
  },
  {
    title: ['Hệ thống & truyền thông', 'System & communications'],
    dotColor: Colors.primary,
    items: [
      [
        'Quản lý thông báo',
        'Announcements',
        '/operator/announcements',
        'megaphone-outline',
        'primary',
        'announcements',
      ],
      ['Đánh giá khách hàng', 'Customer reviews', '/operator/reviews', 'star-outline', 'warning', 'reviews'],
      ['Liên hệ hỗ trợ', 'Support contact', '/operator/support-contact', 'call-outline', 'teal'],
      ['Nhật ký vận hành', 'Operations audit log', '/operator/audit', 'document-text-outline', 'indigo'],
    ],
  },
];
export default function ManagementScreen() {
  const router = useRouter();
  const en = useI18n((s) => s.language === 'en');
  const { desktop } = useResponsiveLayout();
  const notices = useFunctionNotices();
  return (
    <OperatorPage title={en ? 'Management' : 'Quản lý'} hideBack width="wide">
      {groups.map((group) => (
        <View key={group.title[0]} style={styles.group}>
          <View style={styles.groupHeader}>
            <View style={[styles.groupDot, { backgroundColor: group.dotColor }]} />
            <Text accessibilityRole="header" style={styles.groupTitle}>
              {group.title[en ? 1 : 0]}
            </Text>
          </View>
          <View style={styles.grid}>
            {group.items.map(([vi, english, path, icon, tone, section]) => (
              <View key={vi} style={{ width: desktop ? '48%' : '100%', flexGrow: 1, minWidth: 0 }}>
                <NavigationCard
                  title={en ? english : vi}
                  icon={icon}
                  tone={tone}
                  badgeCount={section ? notices.data?.counts[section] : 0}
                  onPress={() => router.push(path)}
                />
              </View>
            ))}
          </View>
        </View>
      ))}
    </OperatorPage>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupDot: { width: 9, height: 9, borderRadius: Radius.full },
  groupTitle: { ...Typography.h3, color: Colors.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
