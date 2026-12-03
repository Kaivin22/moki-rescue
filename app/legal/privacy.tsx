import { PageWidths, useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { Colors } from '@/src/constants/colors';
import { Spacing, Typography } from '@/src/constants/spacing';
import { LEGAL_VERSION } from '@/src/features/legal/constants';
import { useCopy } from '@/src/i18n';

const COPY = {
  vi: {
    header: 'Quyền riêng tư',
    title: 'Chính sách quyền riêng tư',
    version: 'Phiên bản',
    sections: [
      [
        'Dữ liệu tối thiểu',
        'Hồ sơ ứng dụng chỉ lưu tên hiển thị, vai trò, ngôn ngữ và trạng thái tài khoản. Số điện thoại nằm trong Supabase Auth để xác minh OTP. Khách hàng không phải cung cấp CCCD, giấy phép lái xe, danh bạ hoặc thông tin thanh toán.',
      ],
      [
        'Vị trí',
        'Vị trí khách được gửi khi khách chủ động xác nhận điểm cứu hộ hoặc điểm giao xe. Cứu hộ viên có thể xuất phát từ cửa hàng hoặc chia sẻ GPS một lần. Hệ thống lưu điểm xuất phát khi gửi lời mời để tính thời gian đến và hiển thị tuyến của ca được nhận. GPS cá nhân không xuất hiện trên bản đồ cửa hàng. Khi cứu hộ viên cho phép, app chia sẻ vị trí đang di chuyển với khách và có thể cập nhật trong nền khi mở ứng dụng dẫn đường. Chỉ lưu điểm mới nhất; chia sẻ dừng khi đã gặp khách hoặc ca kết thúc. Chỉ người tham gia ca và quản trị viên vận hành xem được vị trí tương ứng. Điểm xuất phát đã lưu bị xóa khỏi ca khi ca đóng hoặc thu hồi phân công.',
      ],
      [
        'Đối tác cứu hộ',
        'Đơn vị vận hành xác minh quan hệ đối tác và nhân sự ngoại tuyến. Database chỉ lưu mã hồ sơ đối tác nội bộ, kết quả checklist, người/thời điểm xác minh, đội, năng lực, trạng thái và số liên hệ công việc đã duyệt; không lưu tài liệu pháp lý, số hoặc ảnh giấy tờ cá nhân. Số công việc chỉ hiển thị trong ca đang hoạt động.',
      ],
      [
        'Mục đích và bên xử lý',
        'Dữ liệu dùng để xác thực, ghép ca, định tuyến, cập nhật trạng thái, báo giá và giải quyết tranh chấp. Supabase xử lý xác thực/dữ liệu; OSRM nhận tọa độ tính tuyến. Nhà cung cấp tile nhận yêu cầu tải khu vực đang xem và địa chỉ mạng. Khi bấm dẫn đường, điểm đích được gửi cho Google Maps; quyền vị trí và dữ liệu trong Google Maps do dịch vụ đó xử lý.',
      ],
      [
        'Trợ lý Moki Rescue',
        'Khi bạn hỏi cách dùng ứng dụng hoặc quy trình cứu hộ, backend gửi câu hỏi tới Gemini để tạo câu trả lời. Câu ngoài phạm vi, chẩn đoán xe và tình huống khẩn cấp được xử lý cục bộ trước khi gọi Gemini. Moki Rescue không lưu câu hỏi, câu trả lời hoặc lịch sử ChatBox; chỉ lưu mã tài khoản và thời điểm dùng quota tối đa 2 ngày.',
      ],
      [
        'Chia sẻ',
        'Vị trí và nội dung ca không công khai. Đội chỉ thấy khu vực gần đúng trước khi nhận; cứu hộ viên trúng ca mới nhận vị trí chính xác. Moki Rescue không bán dữ liệu cá nhân hoặc dùng hồ sơ cứu hộ để quảng cáo.',
      ],
      [
        'Lưu giữ và xóa',
        'Vết vị trí tạm thời được xóa theo job lưu giữ. Yêu cầu đã đóng được giảm chi tiết hoặc ẩn danh sau thời hạn giải quyết khiếu nại. Bạn có thể yêu cầu xóa tài khoản trong Cài đặt khi không còn ca hoạt động; audit tối thiểu có thể được giữ để chống gian lận hoặc tuân thủ pháp luật.',
      ],
      [
        'Quyền của bạn',
        'Bạn có thể xem và sửa tên hiển thị, thu hồi quyền vị trí trong cài đặt hệ thống, xem lịch sử ca và yêu cầu xóa tài khoản. Thu hồi vị trí sẽ làm chức năng tạo/nhận cứu hộ không hoạt động.',
      ],
    ],
  },
  en: {
    header: 'Privacy',
    title: 'Privacy policy',
    version: 'Version',
    sections: [
      [
        'Minimal data',
        'The app profile stores only a display name, role, language, and account status. The phone number stays in Supabase Auth for OTP verification. Customers do not provide a national ID, driver license, contacts, or payment information.',
      ],
      [
        'Location',
        'Customer coordinates are submitted when they confirm a pickup or drop-off. Providers may depart from their shop or share a one-time GPS fix. Each offer saves its departure point for the arrival estimate and the assigned route. Personal GPS does not appear in the shop directory. When a provider enables sharing while travelling to the pickup, the app updates GPS and may continue in the background with permission. Sharing ends on arrival or case closure; only the latest point is kept. Only request participants and operations administrators can view the corresponding location. Saved departure points are cleared from the case when it closes or the assignment is withdrawn; legacy data follows the retention policy.',
      ],
      [
        'Rescue partners',
        'The operator verifies partnership and personnel offline. The database stores only an internal partner file code, checklist results, verifier/time, team, capabilities, status, and an approved work number; it stores no legal document, identity-document number, or document image. The work number is visible only during an active request.',
      ],
      [
        'Purpose and processors',
        'Data supports authentication, matching, routing, status, quotes and disputes. Supabase processes authentication/data; OSRM receives route coordinates. Tile providers receive requests for the viewed area and network addresses. Tapping navigation sends the destination to Google Maps; location permissions and data within Google Maps are handled by that service.',
      ],
      [
        'Moki Rescue assistant',
        'When you ask how to use the app or its rescue process, the backend sends the question to Gemini to generate a reply. Off-topic questions, vehicle diagnosis requests, and emergencies are handled locally before any Gemini call. Moki Rescue does not store questions, replies, or ChatBox history; only the account ID and quota-use timestamp are retained for at most two days.',
      ],
      [
        'Sharing',
        'Request location and content are not public. Teams see only an approximate area before acceptance; only the assigned provider receives the exact location. Moki Rescue does not sell personal data or use rescue profiles for advertising.',
      ],
      [
        'Retention and deletion',
        'Temporary location traces are removed by retention jobs. Closed requests are minimized or anonymized after the dispute period. You may request account deletion in Settings when no request is active. Minimal audit records may be retained to prevent fraud or comply with law.',
      ],
      [
        'Your controls',
        'You can view and edit your display name, revoke location permission in system settings, view request history, and request account deletion. Revoking location disables creating or accepting rescue requests.',
      ],
    ],
  },
} as const;

export default function PrivacyScreen() {
  const { desktop } = useResponsiveLayout();
  const c = useCopy(COPY);
  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <ScreenHeader title={c.header} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          desktop && { width: '100%', maxWidth: PageWidths.standard, alignSelf: 'center', padding: 32 },
        ]}
      >
        <Text style={styles.title}>{c.title}</Text>
        <Text style={styles.meta}>
          {c.version} {LEGAL_VERSION}
        </Text>
        {c.sections.map(([title, body]) => (
          <Section key={title} title={title}>
            {body}
          </Section>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.body}>{children}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  title: { ...Typography.h1, color: Colors.textPrimary },
  meta: { ...Typography.caption, color: Colors.textMuted, marginTop: 4, marginBottom: Spacing.md },
  heading: { ...Typography.h3, color: Colors.primary, marginTop: Spacing.md },
  body: { ...Typography.body, color: Colors.textSecondary, marginTop: 4 },
});
