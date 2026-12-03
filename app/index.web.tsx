import { Redirect } from 'expo-router';
import { useHasAppAccess } from '@/src/features/auth/access';
import { LandingPage } from '@/src/features/landing/LandingPage.web';
import { useAuthStore } from '@/src/stores/authStore';

export default function WebIndexScreen() {
  const user = useAuthStore((state) => state.user);
  const isLoading = useAuthStore((state) => state.isLoading);
  const hasAccess = useHasAppAccess();

  if (user && isLoading) return null;
  if (user && !hasAccess) return <Redirect href="/(auth)/login" />;
  return <LandingPage />;
}
