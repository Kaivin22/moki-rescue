import { Redirect, useLocalSearchParams } from 'expo-router';
export default function CasePanelAlias() {
  const { id, incidentId } = useLocalSearchParams<{ id: string; incidentId?: string }>();
  return (
    <Redirect
      href={{
        pathname: '/rescue/[id]',
        params: { id, panel: 'incident-new', ...(incidentId ? { reportId: incidentId } : {}) },
      }}
    />
  );
}
