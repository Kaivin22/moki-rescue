import { Redirect, useLocalSearchParams } from 'expo-router';
export default function DispatchAlias() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/operator/team/[id]', params: { id, tab: 'members' } }} />;
}
