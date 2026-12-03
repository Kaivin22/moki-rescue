import { ScreenHeader } from '@/src/components/atoms/ScreenHeader';
import { ProviderReviewsBrowser } from '@/src/features/reviews/ProviderReviewsBrowser';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';

export default function ReviewsScreen() {
  const english = useI18n((s) => s.language === 'en');
  const role = useAuthStore((s) => s.profile?.role);
  const title =
    role === 'provider'
      ? english
        ? 'My customer feedback'
        : 'Khách đánh giá tôi'
      : english
        ? 'Customer reviews'
        : 'Đánh giá từ khách hàng';
  return (
    <>
      <ScreenHeader title={title} />
      <ProviderReviewsBrowser adminMode={role === 'admin'} />
    </>
  );
}
