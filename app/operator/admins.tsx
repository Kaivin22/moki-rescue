import { Redirect } from 'expo-router';
export default function AdminAccessAlias() {
  return <Redirect href={{ pathname: '/operator/providers', params: { pane: 'permissions' } }} />;
}
