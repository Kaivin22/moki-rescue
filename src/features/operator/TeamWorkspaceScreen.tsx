import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rescueApi } from '@/src/features/rescue/api/rescueApi';
import { ApiClientError } from '@/src/features/rescue/api/client';
import { rescueKeys } from '@/src/features/rescue/hooks/useRescueQueries';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/src/components/atoms/AppButton';
import { appDialog, ContentDialog } from '@/src/components/atoms/ConfirmDialog';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useI18n } from '@/src/i18n';
import { OperatorPage } from './OperatorPage';
import { TeamManagementScreen } from './TeamManagementScreen';

export default function TeamWorkspaceScreen() {
  const { id, tab = 'details', add } = useLocalSearchParams<{ id: string; tab?: string; add?: string }>();
  const router = useRouter();
  const client = useQueryClient();
  const en = useI18n((s) => s.language === 'en');
  const [adding, setAdding] = useState(add === '1');
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverNotice, setHandoverNotice] = useState<string | null>(null);
  const teams = useQuery({ queryKey: rescueKeys.teams, queryFn: rescueApi.teams });
  const team = teams.data?.find((item) => item.id === id);
  const validId = Boolean(id && /^[0-9a-f-]{36}$/i.test(id));
  const representative = useQuery({
    queryKey: ['rescue', 'team-representative', id],
    queryFn: () => rescueApi.teamRepresentative(id),
    enabled: validId,
  });
  const members = useQuery({
    queryKey: ['rescue', 'team-providers', id],
    queryFn: () => rescueApi.providers(id),
    enabled: validId && handoverOpen,
  });
  const transfer = useMutation({
    mutationFn: (userId: string) => rescueApi.transferRepresentative(id, userId),
    onSuccess: (updated) => {
      client.setQueryData(['rescue', 'team-representative', id], updated);
      setHandoverOpen(false);
      setHandoverNotice(
        en
          ? `Representative transferred to ${updated.displayName ?? 'selected user'}.`
          : `Đã bàn giao quyền đại diện cho ${updated.displayName ?? 'tài khoản đã chọn'}.`,
      );
    },
    onError: (error) => {
      setHandoverNotice(
        error instanceof ApiClientError
          ? error.message
          : en
            ? 'Could not transfer representative.'
            : 'Không thể bàn giao người đại diện.',
      );
    },
  });
  if (!validId) return <Redirect href="/operator/teams" />;
  const tabs = [
    ['details', 'Thông tin & địa điểm', 'Details & location'],
    ['members', 'Nhân sự & điều phối', 'Members & dispatch'],
    ['services', 'Năng lực & lịch trực', 'Services & hours'],
    ['verification', 'Xác minh & chất lượng', 'Verification & quality'],
  ];
  const selected = tabs.some(([key]) => key === tab) ? tab : 'details';
  const eligibleMembers = (members.data ?? []).filter(
    (member) => member.status === 'active' && member.userId !== representative.data?.userId,
  );
  return (
    <OperatorPage
      title={team?.name ?? (en ? 'Shop workspace' : 'Quản lý cửa hàng')}
      fallback="/operator/teams"
      width="wide"
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
        {tabs.map(([key, vi, english]) => {
          const active = selected === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityLabel={en ? english : vi}
              accessibilityState={{ selected: active }}
              onPress={() => router.setParams({ tab: key })}
              style={[styles.tabPill, active && styles.tabPillActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{en ? english : vi}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {selected === 'details' && (
        <TeamManagementScreen key={id + 'details'} section="team" teamId={id} embedded />
      )}
      {selected === 'members' && (
        <>
          <View style={[styles.repCard, Shadow.card]}>
            <View style={styles.repHeader}>
              <View style={styles.repIconWrap}>
                <Ionicons name="ribbon-outline" size={22} color={Colors.teal} />
              </View>
              <View style={styles.repCopy}>
                <Text style={styles.repLabel}>{en ? 'Shop representative' : 'Người đại diện cửa hàng'}</Text>
                <Text style={styles.repName}>
                  {representative.isLoading
                    ? en
                      ? 'Loading…'
                      : 'Đang tải…'
                    : (representative.data?.displayName ??
                      (en ? 'No representative assigned' : 'Chưa gán người đại diện'))}
                </Text>
              </View>
              <AppButton
                title={en ? 'Handover' : 'Bàn giao'}
                size="sm"
                variant="outline"
                fullWidth={false}
                onPress={() => {
                  setHandoverNotice(null);
                  setHandoverOpen(true);
                }}
              />
            </View>
            {handoverNotice ? <Text style={styles.repNotice}>{handoverNotice}</Text> : null}
          </View>
          <AppButton
            title={en ? 'Add member' : 'Thêm nhân sự'}
            leftIcon="person-add-outline"
            fullWidth={false}
            onPress={() => setAdding(true)}
          />
          <TeamManagementScreen key={id + 'members'} section="providers" teamId={id} embedded />
        </>
      )}
      {selected === 'services' && (
        <View style={{ gap: 24 }}>
          <TeamManagementScreen key={id + ':capabilities'} section="capabilities" teamId={id} embedded />
          <TeamManagementScreen key={id + ':working-hours'} section="working-hours" teamId={id} embedded />
        </View>
      )}
      {selected === 'verification' && (
        <View style={{ gap: 24 }}>
          <TeamManagementScreen key={id + ':verification'} section="verification" teamId={id} embedded />
          <TeamManagementScreen key={id + ':quality'} section="quality" teamId={id} embedded />
        </View>
      )}
      {(adding || add === '1') && (
        <ContentDialog
          visible
          title={en ? 'Add member' : 'Thêm nhân sự'}
          onClose={() => {
            setAdding(false);
            router.setParams({ add: undefined });
          }}
        >
          <TeamManagementScreen
            key={id + ':add-provider'}
            section="add-provider"
            teamId={id}
            embedded
            onDone={() => {
              setAdding(false);
              router.setParams({ add: undefined });
            }}
          />
        </ContentDialog>
      )}
      {handoverOpen && (
        <ContentDialog
          visible
          title={en ? 'Transfer shop representative' : 'Bàn giao quyền đại diện'}
          onClose={() => setHandoverOpen(false)}
        >
          <View style={styles.handoverList}>
            <Text style={styles.handoverHint}>
              {en
                ? 'Choose an active team member to become the new representative of this shop.'
                : 'Chọn một thành viên đang hoạt động trong đội để nhận quyền đại diện cửa hàng.'}
            </Text>
            {members.isLoading ? (
              <Text style={styles.handoverHint}>{en ? 'Loading members…' : 'Đang tải nhân sự…'}</Text>
            ) : eligibleMembers.length === 0 ? (
              <Text style={styles.handoverHint}>
                {en
                  ? 'No other active members available for handover.'
                  : 'Chưa có thành viên đang hoạt động khác để bàn giao.'}
              </Text>
            ) : (
              eligibleMembers.map((member) => (
                <View key={member.userId} style={styles.memberRow}>
                  <View style={styles.repCopy}>
                    <Text style={styles.repName}>{member.displayName}</Text>
                    <Text style={styles.handoverHint}>{member.contactPhone}</Text>
                  </View>
                  <AppButton
                    title={en ? 'Assign' : 'Chọn'}
                    size="sm"
                    variant="brand"
                    fullWidth={false}
                    loading={transfer.isPending}
                    onPress={() =>
                      appDialog.alert(
                        en ? 'Confirm handover?' : 'Xác nhận bàn giao?',
                        en
                          ? `Transfer shop representative role to ${member.displayName}?`
                          : `Chuyển quyền đại diện cửa hàng sang cho ${member.displayName}?`,
                        [
                          { text: en ? 'Cancel' : 'Hủy', style: 'cancel' },
                          {
                            text: en ? 'Confirm' : 'Xác nhận',
                            onPress: () => void transfer.mutateAsync(member.userId),
                          },
                        ],
                      )
                    }
                  />
                </View>
              ))
            )}
          </View>
        </ContentDialog>
      )}
    </OperatorPage>
  );
}

const styles = StyleSheet.create({
  tabsRow: { gap: Spacing.sm, paddingVertical: 2 },
  tabPill: {
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: Radius.full,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabPillActive: {
    backgroundColor: Colors.primaryDeep,
    borderColor: Colors.primaryDeep,
  },
  tabText: { ...Typography.bodyBold, color: Colors.textSecondary },
  tabTextActive: { color: Colors.white },
  repCard: {
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: Spacing.sm,
  },
  repHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flexWrap: 'wrap' },
  repIconWrap: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repCopy: { flex: 1, minWidth: 140, gap: 2 },
  repLabel: { ...Typography.caption, color: Colors.textSecondary },
  repName: { ...Typography.bodyBold, color: Colors.textPrimary },
  repNotice: { ...Typography.caption, color: Colors.primary },
  handoverList: { gap: Spacing.md },
  handoverHint: { ...Typography.caption, color: Colors.textSecondary },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
