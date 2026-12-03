import { Redirect } from 'expo-router';
import { Platform } from 'react-native';
import { AdminDashboard } from '@/src/features/operator/AdminDashboard';
import { OperationsWorkspace } from '@/src/features/rescue/screens/OperationsWorkspace';
import { useAuthStore } from '@/src/stores/authStore';

export default function WorkspaceOverview() {
  const role = useAuthStore((state) => state.profile?.role);
  if (Platform.OS !== 'web') return <Redirect href="/(tabs)" />;
  if (role === 'admin') return <AdminDashboard />;
  if (role === 'provider') return <OperationsWorkspace />;
  return <Redirect href="/" />;
}
