import { Redirect } from 'expo-router';
import ManagementScreen from '@/src/features/operator/ManagementScreen';
import { useAuthStore } from '@/src/stores/authStore';

export default function ManagementTab() {
  const role = useAuthStore((s) => s.profile?.role);
  if (role !== 'admin') return <Redirect href="/(tabs)" />;
  return <ManagementScreen />;
}
