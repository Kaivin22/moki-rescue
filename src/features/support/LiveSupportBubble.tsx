import { useResponsiveLayout } from '@/src/components/layout/useResponsiveLayout';
import { Colors } from '@/src/constants/colors';
import { Radius, Shadow, Spacing, Typography } from '@/src/constants/spacing';
import { useHasAppAccess } from '@/src/features/auth/access';
import { communicationApi, type Message, type Ticket } from '@/src/features/communications/api';
import { resolveApiUrl } from '@/src/features/rescue/api/client';
import { useReduceMotion } from '@/src/hooks/useReduceMotion';
import { useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickChatImage, type PickedChatImage } from './chatImagePicker';
import { useSupportContact } from './supportContact';

const ZALO_BLUE = Colors.liveChatBlue;
const ZALO_BLUE_DARK = Colors.liveChatBlueDark;
const ZALO_BLUE_SOFT = Colors.liveChatSoft;
const LIVE_GREEN = Colors.liveOnline;

interface LocalFaqMessage {
  id: string;
  authorRole: 'system' | 'customer' | 'admin';
  authorName: string;
  body: string;
  createdAt: string;
  attachmentUrl?: string | null;
  isFaq?: boolean;
}

const QUICK_FAQS = {
  vi: [
    {
      label: 'Cách gọi cứu hộ nhanh?',
      answer:
        'Bạn vào mục "Gọi cứu hộ", bật định vị GPS (hoặc chọn điểm trên bản đồ), chọn loại sự cố xe máy xăng rồi bấm gửi. Hệ thống sẽ tự động điều phối cứu hộ viên gần nhất cho bạn.',
    },
    {
      label: 'Báo giá & chi phí tính sao?',
      answer:
        'Khi cứu hộ viên đến kiểm tra xe, họ sẽ gửi báo giá trực tiếp trên ứng dụng. Bạn xem chi tiết và chỉ thanh toán sau khi đồng ý báo giá và hoàn tất cứu hộ.',
    },
    {
      label: 'Gặp nhân viên trực / gửi ảnh sự cố',
      answer:
        'Bạn chỉ cần nhập tin nhắn hoặc bấm biểu tượng Ảnh bên dưới để gửi hình xe hỏng / sự cố. Nhân viên trực tổng đài Moki Rescue sẽ nhận được ngay và phản hồi trực tiếp tại đây.',
    },
  ],
  en: [
    {
      label: 'How to request rescue?',
      answer:
        'Open "Request rescue", confirm your GPS location on the map, pick the motorcycle issue, and submit. The system automatically dispatches the nearest available rescuer.',
    },
    {
      label: 'How do quotes & pricing work?',
      answer:
        'After arriving and inspecting your bike, the rescuer sends an in-app quote. You review and approve it before any repair or transport starts.',
    },
    {
      label: 'Talk to live support / send photo',
      answer:
        'Type your message or tap the Photo icon below to attach a photo of the issue. Our live Moki Rescue support staff will see it immediately and reply right here.',
    },
  ],
} as const;

function formatClock(iso: string, en: boolean): string {
  try {
    return new Date(iso).toLocaleTimeString(en ? 'en-US' : 'vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function isHiddenRoute(path: string): boolean {
  if (!path) return false;
  if (
    /^\/(?:login|register|forgot-password|reset-password|complete-profile|onboarding|auth-callback|test-login|sms-login)(?:\/|$)/.test(
      path,
    )
  ) {
    return true;
  }
  if (/^\/rescue\/[^/]+\/map(?:\/|$)/.test(path)) {
    return true;
  }
  return false;
}

export function LiveSupportBubble() {
  const profileId = useAuthStore((state) => state.profile?.id ?? 'anon');
  return <LiveSupportBubbleInner key={profileId} />;
}

function LiveSupportBubbleInner() {
  const { desktop } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const path = usePathname();
  const reduceMotion = useReduceMotion();
  const queryClient = useQueryClient();
  const en = useI18n((state) => state.language === 'en');
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const hasAccess = useHasAppAccess();
  const contact = useSupportContact();

  const isAdmin = profile?.role === 'admin';
  const visibleOnRoute = Boolean(user && profile && hasAccess && !isHiddenRoute(path));

  const [open, setOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [pendingDeleteTicket, setPendingDeleteTicket] = useState<Ticket | null>(null);
  const [input, setInput] = useState('');
  const [pickedImage, setPickedImage] = useState<PickedChatImage | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [localFaqs, setLocalFaqs] = useState<LocalFaqMessage[]>([]);
  const listRef = useRef<FlatList<Message | LocalFaqMessage>>(null);
  const pulseAnim = useState(() => new Animated.Value(0))[0];

  // Background ticket list query for badge counts (and Admin inbox list).
  const ticketsQuery = useQuery({
    queryKey: ['live-support', profile?.id, isAdmin ? 'admin-list' : 'user-list'],
    queryFn: () => communicationApi.tickets('all'),
    enabled: visibleOnRoute,
    refetchInterval: open ? 3000 : 12000,
  });

  const activeChats = useMemo(() => {
    const items = ticketsQuery.data?.items ?? [];
    return items
      .filter((t) => t.status === 'open' || t.status === 'waiting_user')
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [ticketsQuery.data?.items]);

  const badgeCount = useMemo(() => {
    if (isAdmin) {
      return activeChats.filter((t) => t.status === 'open').length;
    }
    return activeChats.filter((t) => t.status === 'waiting_user' && !t.incidentId).length;
  }, [activeChats, isAdmin]);

  const effectiveTicketId = useMemo(() => {
    if (isAdmin) return selectedTicketId;
    if (selectedTicketId && activeChats.some((t) => t.id === selectedTicketId)) {
      return selectedTicketId;
    }
    return activeChats.find((t) => !t.incidentId)?.id ?? null;
  }, [activeChats, isAdmin, selectedTicketId]);

  const deleteTicketMutation = useMutation({
    mutationFn: (ticketId: string) => communicationApi.deleteTicket(ticketId),
    onSuccess: (_data, deletedId) => {
      setPendingDeleteTicket(null);
      if (selectedTicketId === deletedId) {
        setSelectedTicketId(null);
        setInput('');
        setPickedImage(null);
      }
      void queryClient.invalidateQueries({ queryKey: ['live-support'] });
      void queryClient.invalidateQueries({ queryKey: ['communication'] });
    },
  });

  // Subtle pulse animation when there is an unread reply or waiting customer.
  useEffect(() => {
    if (reduceMotion || badgeCount === 0) {
      pulseAnim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [badgeCount, pulseAnim, reduceMotion]);

  const selectedTicket: Ticket | null = useMemo(
    () => activeChats.find((t) => t.id === effectiveTicketId) ?? null,
    [activeChats, effectiveTicketId],
  );

  const messagesQuery = useQuery({
    queryKey: ['live-support', profile?.id, 'messages', effectiveTicketId],
    queryFn: () => communicationApi.messages(effectiveTicketId!),
    enabled: visibleOnRoute && open && Boolean(effectiveTicketId),
    refetchInterval: open && Boolean(effectiveTicketId) ? 3000 : false,
  });

  const chronologicalMessages = useMemo(() => {
    const persisted = [...(messagesQuery.data?.items ?? [])].reverse();
    if (isAdmin) return persisted;
    return [...persisted, ...localFaqs];
  }, [isAdmin, localFaqs, messagesQuery.data?.items]);

  useEffect(() => {
    if (!open || chronologicalMessages.length === 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: !reduceMotion });
    }, 60);
    return () => clearTimeout(timer);
  }, [chronologicalMessages.length, open, reduceMotion]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      let targetTicketId = effectiveTicketId;
      if (!targetTicketId && !isAdmin) {
        const session = await communicationApi.openLiveChat();
        targetTicketId = session.id;
        setSelectedTicketId(session.id);
      }
      if (!targetTicketId) {
        throw new Error(en ? 'Select a conversation first.' : 'Vui lòng chọn hội thoại trước.');
      }
      await communicationApi.reply(targetTicketId, {
        id: randomUUID(),
        body: input.trim(),
        internal: false,
        imageBase64: pickedImage?.base64 ?? null,
        imageContentType: pickedImage?.contentType ?? null,
      });
    },
    onSuccess: () => {
      setInput('');
      setPickedImage(null);
      setPickError(null);
      void queryClient.invalidateQueries({ queryKey: ['live-support'] });
      void queryClient.invalidateQueries({ queryKey: ['communication'] });
    },
  });

  const handlePickImage = async () => {
    setPickError(null);
    try {
      const result = await pickChatImage();
      if (result) {
        setPickedImage(result);
      }
    } catch (error) {
      setPickError(
        error instanceof Error
          ? error.message
          : en
            ? 'Could not select image.'
            : 'Không thể chọn ảnh, vui lòng thử lại.',
      );
    }
  };

  const handleQuickFaq = (label: string, answer: string) => {
    const now = new Date().toISOString();
    setLocalFaqs((prev) => [
      ...prev,
      {
        id: `faq-q-${Date.now()}-${Math.random()}`,
        authorRole: 'customer',
        authorName: profile?.display_name ?? (en ? 'You' : 'Bạn'),
        body: label,
        createdAt: now,
        isFaq: true,
      },
      {
        id: `faq-a-${Date.now() + 1}-${Math.random()}`,
        authorRole: 'admin',
        authorName: en ? 'Moki Rescue Support' : 'Tổng đài Moki Rescue',
        body: answer,
        createdAt: now,
        isFaq: true,
      },
    ]);
  };

  const handleSend = () => {
    if (sendMutation.isPending) return;
    if (!input.trim() && !pickedImage) return;
    sendMutation.mutate();
  };

  if (!visibleOnRoute) return null;

  const faqs = en ? QUICK_FAQS.en : QUICK_FAQS.vi;
  const hotline = contact.data?.phone ?? '';
  const showConversation = !isAdmin || Boolean(selectedTicketId);
  const pulseScale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.32] });
  const pulseOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  const renderMessage = ({ item }: { item: Message | LocalFaqMessage }) => {
    const isMine = isAdmin
      ? item.authorRole === 'admin'
      : item.authorRole !== 'admin' && item.authorRole !== 'system';
    const isSystem = item.authorRole === 'system';
    const imageUri = item.attachmentUrl ? resolveApiUrl(item.attachmentUrl) : null;

    if (isSystem) {
      return (
        <View style={s.systemRow}>
          <Text style={s.systemText}>{item.body}</Text>
        </View>
      );
    }

    return (
      <View style={[s.msgWrap, isMine ? s.msgWrapMine : s.msgWrapOther]}>
        {!isMine && (
          <Text style={s.senderLabel}>
            {item.authorRole === 'admin'
              ? en
                ? 'Moki Rescue Staff'
                : 'Nhân viên hỗ trợ · Moki'
              : item.authorName || (en ? 'User' : 'Khách hàng')}
          </Text>
        )}
        <View
          style={[s.msgBubble, isMine ? s.msgMine : s.msgOther, imageUri && !item.body && s.msgImageOnly]}
        >
          {imageUri ? (
            <Pressable
              onPress={() => setZoomUri(imageUri)}
              accessibilityRole="button"
              accessibilityLabel={en ? 'View attached photo' : 'Xem phóng to ảnh đính kèm'}
            >
              <Image source={{ uri: imageUri }} style={s.msgImage} resizeMode="cover" />
            </Pressable>
          ) : null}
          {item.body ? (
            <Text style={[s.msgText, isMine && s.msgTextMine, imageUri && s.msgCaption]}>{item.body}</Text>
          ) : null}
          <Text style={[s.msgTime, isMine && s.msgTimeMine]}>{formatClock(item.createdAt, en)}</Text>
        </View>
      </View>
    );
  };

  return (
    <>
      {/* Floating Zalo-style Support Bubble */}
      <View
        pointerEvents="box-none"
        style={[
          s.floatingAnchor,
          {
            bottom: desktop ? 24 : insets.bottom + 82,
            right: desktop ? 24 : 16,
          },
        ]}
      >
        {badgeCount > 0 && !reduceMotion ? (
          <Animated.View
            pointerEvents="none"
            style={[s.pulseRing, { transform: [{ scale: pulseScale }], opacity: pulseOpacity }]}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isAdmin
              ? en
                ? 'Open live support inbox'
                : 'Mở hộp thư chat hỗ trợ trực tuyến'
              : en
                ? 'Open live support chat'
                : 'Mở chat hỗ trợ trực tuyến Moki Rescue'
          }
          onPress={() => setOpen(true)}
          style={({ pressed }) => [s.bubbleButton, pressed && s.pressed]}
        >
          <Ionicons name="chatbubble-ellipses" size={26} color={Colors.white} />
          <View style={s.onlineDot} />
          {badgeCount > 0 ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
            </View>
          ) : null}
        </Pressable>
        {desktop ? (
          <Text style={s.bubbleHint}>
            {isAdmin ? (en ? 'Live inbox' : 'Chat trực tuyến') : en ? 'Live chat' : 'Chat hỗ trợ'}
          </Text>
        ) : null}
      </View>

      {/* Zalo-style Chat Popup / Sheet */}
      <Modal
        transparent
        visible={open}
        animationType={reduceMotion ? 'none' : desktop ? 'fade' : 'slide'}
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[s.modalRoot, desktop && s.modalRootDesktop]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={en ? 'Close chat' : 'Đóng khung chat'}
            style={[s.scrim, desktop && s.scrimDesktop]}
            onPress={() => {
              Keyboard.dismiss();
              setOpen(false);
            }}
          />

          <View
            style={[
              s.window,
              desktop ? s.windowDesktop : { height: '84%', paddingBottom: Math.max(insets.bottom, 8) },
            ]}
          >
            {/* Header */}
            <View style={s.header}>
              {isAdmin && selectedTicketId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={en ? 'Back to inbox' : 'Quay lại danh sách'}
                  onPress={() => {
                    setSelectedTicketId(null);
                    setPickedImage(null);
                    setInput('');
                  }}
                  style={s.headerAction}
                >
                  <Ionicons name="arrow-back" size={22} color={Colors.white} />
                </Pressable>
              ) : (
                <View style={s.headerAvatar}>
                  <Ionicons name="headset" size={20} color={ZALO_BLUE} />
                  <View style={s.headerOnlineDot} />
                </View>
              )}

              <View style={s.headerCopy}>
                <Text numberOfLines={1} style={s.headerTitle}>
                  {isAdmin
                    ? selectedTicket
                      ? selectedTicket.ownerName
                      : en
                        ? 'Live Support Inbox'
                        : 'Chat hỗ trợ trực tuyến'
                    : en
                      ? 'Moki Rescue Support'
                      : 'Tổng đài Moki Rescue'}
                </Text>
                <Text numberOfLines={1} style={s.headerSub}>
                  {isAdmin
                    ? selectedTicket
                      ? selectedTicket.subject
                      : en
                        ? `${activeChats.length} active conversations`
                        : `${activeChats.length} hội thoại đang mở`
                    : en
                      ? 'Live staff · Send text & photos'
                      : 'Nhân viên trực · Gửi tin nhắn & hình ảnh'}
                </Text>
              </View>

              {!isAdmin && hotline ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={en ? 'Call hotline' : 'Gọi tổng đài'}
                  onPress={() => void Linking.openURL(`tel:${hotline}`)}
                  style={s.headerAction}
                >
                  <Ionicons name="call" size={20} color={Colors.white} />
                </Pressable>
              ) : null}

              {isAdmin && selectedTicket && !selectedTicket.incidentId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={en ? 'Delete conversation' : 'Xóa hội thoại'}
                  onPress={() => setPendingDeleteTicket(selectedTicket)}
                  style={s.headerAction}
                >
                  <Ionicons name="trash-outline" size={20} color={Colors.white} />
                </Pressable>
              ) : null}

              {isAdmin && selectedTicketId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={en ? 'Open full ticket' : 'Mở trang quản lý phiếu'}
                  onPress={() => {
                    setOpen(false);
                    router.push(`/support/${selectedTicketId}` as Href);
                  }}
                  style={s.headerAction}
                >
                  <Ionicons name="open-outline" size={20} color={Colors.white} />
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={en ? 'Close' : 'Đóng'}
                onPress={() => {
                  setPendingDeleteTicket(null);
                  setOpen(false);
                }}
                style={s.headerAction}
              >
                <Ionicons name="close" size={23} color={Colors.white} />
              </Pressable>
            </View>

            {/* Inline delete confirmation banner for Admin */}
            {isAdmin && pendingDeleteTicket ? (
              <View style={s.deleteConfirmBar}>
                <View style={s.deleteConfirmCopy}>
                  <Text style={s.deleteConfirmTitle}>
                    {en
                      ? `Delete chat with ${pendingDeleteTicket.ownerName}?`
                      : `Xóa hội thoại với ${pendingDeleteTicket.ownerName}?`}
                  </Text>
                  <Text style={s.deleteConfirmBody}>
                    {en
                      ? 'All messages and photos in this conversation will be permanently removed.'
                      : 'Toàn bộ tin nhắn và ảnh đính kèm trong hội thoại này sẽ bị xóa vĩnh viễn.'}
                  </Text>
                  {deleteTicketMutation.isError ? (
                    <Text style={s.deleteConfirmError}>
                      {deleteTicketMutation.error instanceof Error
                        ? deleteTicketMutation.error.message
                        : en
                          ? 'Could not delete conversation.'
                          : 'Không xóa được hội thoại.'}
                    </Text>
                  ) : null}
                </View>
                <View style={s.deleteConfirmActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={en ? 'Cancel deletion' : 'Hủy xóa hội thoại'}
                    disabled={deleteTicketMutation.isPending}
                    onPress={() => setPendingDeleteTicket(null)}
                    style={s.deleteCancelBtn}
                  >
                    <Text style={s.deleteCancelText}>{en ? 'Cancel' : 'Hủy'}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={en ? 'Confirm delete conversation' : 'Xác nhận xóa hội thoại'}
                    disabled={deleteTicketMutation.isPending}
                    onPress={() => deleteTicketMutation.mutate(pendingDeleteTicket.id)}
                    style={s.deleteConfirmBtn}
                  >
                    {deleteTicketMutation.isPending ? (
                      <ActivityIndicator size="small" color={Colors.white} />
                    ) : (
                      <Text style={s.deleteConfirmText}>{en ? 'Delete' : 'Xóa'}</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* Body: Admin Inbox List OR Conversation */}
            {!showConversation ? (
              <ScrollView style={s.inboxScroll} contentContainerStyle={s.inboxContent}>
                {ticketsQuery.isLoading ? (
                  <View style={s.centerPad}>
                    <ActivityIndicator color={ZALO_BLUE} />
                  </View>
                ) : activeChats.length === 0 ? (
                  <View style={s.centerPad}>
                    <Ionicons name="chatbubbles-outline" size={40} color={Colors.textMuted} />
                    <Text style={s.emptyTitle}>
                      {en ? 'No active support chats' : 'Chưa có khách nhắn hỗ trợ'}
                    </Text>
                    <Text style={s.emptyBody}>
                      {en
                        ? 'New customer messages and photos will appear here automatically.'
                        : 'Tin nhắn và hình ảnh mới từ khách hàng sẽ hiện tại đây tự động mỗi 3 giây.'}
                    </Text>
                  </View>
                ) : (
                  activeChats.map((ticket) => {
                    const waitingAdmin = ticket.status === 'open';
                    return (
                      <Pressable
                        key={ticket.id}
                        accessibilityRole="button"
                        accessibilityLabel={
                          en ? `Open chat with ${ticket.ownerName}` : `Mở hội thoại với ${ticket.ownerName}`
                        }
                        onPress={() => setSelectedTicketId(ticket.id)}
                        style={({ pressed }) => [
                          s.inboxRow,
                          waitingAdmin && s.inboxRowUnread,
                          pressed && s.pressed,
                        ]}
                      >
                        <View style={s.inboxAvatar}>
                          <Text style={s.inboxAvatarText}>
                            {(ticket.ownerName || 'K').slice(0, 1).toUpperCase()}
                          </Text>
                          {waitingAdmin ? <View style={s.inboxUnreadDot} /> : null}
                        </View>
                        <View style={s.inboxMeta}>
                          <View style={s.inboxTopLine}>
                            <Text numberOfLines={1} style={s.inboxName}>
                              {ticket.ownerName}
                            </Text>
                            <Text style={s.inboxTime}>{formatClock(ticket.updatedAt, en)}</Text>
                          </View>
                          <Text numberOfLines={1} style={s.inboxSubject}>
                            {ticket.subject}
                          </Text>
                          <Text style={[s.inboxStatus, waitingAdmin && s.inboxStatusUrgent]}>
                            {waitingAdmin
                              ? en
                                ? 'Waiting for staff reply'
                                : 'Đang chờ nhân viên trả lời'
                              : en
                                ? 'Replied · waiting customer'
                                : 'Đã phản hồi'}
                          </Text>
                        </View>
                        <View style={s.inboxRowRight}>
                          {!ticket.incidentId ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={
                                en
                                  ? `Delete chat with ${ticket.ownerName}`
                                  : `Xóa hội thoại với ${ticket.ownerName}`
                              }
                              onPress={(e) => {
                                e.stopPropagation?.();
                                setPendingDeleteTicket(ticket);
                              }}
                              style={({ pressed }) => [s.inboxDeleteBtn, pressed && s.pressed]}
                            >
                              <Ionicons name="trash-outline" size={17} color={Colors.error} />
                            </Pressable>
                          ) : null}
                          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                        </View>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <>
                <FlatList
                  ref={listRef}
                  style={s.thread}
                  data={chronologicalMessages}
                  keyExtractor={(item) => item.id}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={s.threadContent}
                  ListHeaderComponent={
                    !isAdmin ? (
                      <View style={s.welcomeCard}>
                        <Text style={s.welcomeTitle}>
                          {en ? 'Xin chào! How can we help?' : 'Xin chào! Moki Rescue có thể giúp gì?'}
                        </Text>
                        <Text style={s.welcomeBody}>
                          {en
                            ? 'Send a message or attach a photo of your bike issue. Our support team replies live.'
                            : 'Bạn có thể nhắn tin trực tiếp hoặc gửi kèm hình ảnh xe hỏng. Nhân viên hỗ trợ sẽ phản hồi ngay tại khung chat này.'}
                        </Text>
                        <View style={s.faqList}>
                          {faqs.map((faq) => (
                            <Pressable
                              key={faq.label}
                              accessibilityRole="button"
                              accessibilityLabel={faq.label}
                              onPress={() => handleQuickFaq(faq.label, faq.answer)}
                              style={({ pressed }) => [s.faqChip, pressed && s.pressed]}
                            >
                              <Ionicons name="flash-outline" size={14} color={ZALO_BLUE} />
                              <Text style={s.faqChipText}>{faq.label}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ) : undefined
                  }
                  renderItem={renderMessage}
                  ListEmptyComponent={
                    messagesQuery.isLoading ? (
                      <View style={s.centerPad}>
                        <ActivityIndicator color={ZALO_BLUE} />
                      </View>
                    ) : undefined
                  }
                />

                {/* Pending Image Preview */}
                {pickedImage ? (
                  <View style={s.previewBar}>
                    <Image source={{ uri: pickedImage.previewUri }} style={s.previewThumb} />
                    <View style={s.previewMeta}>
                      <Text style={s.previewTitle}>{en ? 'Photo ready to send' : 'Ảnh đã sẵn sàng gửi'}</Text>
                      <Text style={s.previewHint}>
                        {en ? 'Add a caption or tap Send' : 'Có thể nhập thêm chú thích hoặc bấm Gửi ngay'}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={en ? 'Remove photo' : 'Bỏ ảnh đã chọn'}
                      onPress={() => setPickedImage(null)}
                      style={s.previewRemove}
                    >
                      <Ionicons name="close-circle" size={24} color={Colors.error} />
                    </Pressable>
                  </View>
                ) : null}

                {pickError || sendMutation.isError ? (
                  <Text style={s.errorText}>
                    {pickError ||
                      (sendMutation.error instanceof Error
                        ? sendMutation.error.message
                        : en
                          ? 'Could not send message.'
                          : 'Không gửi được tin nhắn, vui lòng thử lại.')}
                  </Text>
                ) : null}

                {/* Composer */}
                <View style={s.composer}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={en ? 'Attach photo' : 'Gửi hình ảnh'}
                    disabled={sendMutation.isPending}
                    onPress={() => void handlePickImage()}
                    style={({ pressed }) => [s.attachBtn, pressed && s.pressed]}
                  >
                    <Ionicons name="image-outline" size={24} color={ZALO_BLUE} />
                  </Pressable>

                  <TextInput
                    accessibilityLabel={en ? 'Support message' : 'Nhập tin nhắn hỗ trợ'}
                    value={input}
                    onChangeText={setInput}
                    editable={!sendMutation.isPending}
                    maxLength={4000}
                    multiline
                    placeholder={
                      isAdmin
                        ? en
                          ? 'Reply to customer...'
                          : 'Nhập phản hồi cho khách hàng...'
                        : en
                          ? 'Type a message or attach a photo...'
                          : 'Nhập tin nhắn hoặc gửi ảnh sự cố...'
                    }
                    placeholderTextColor={Colors.textMuted}
                    style={s.input}
                    onKeyPress={(event) => {
                      if (
                        Platform.OS === 'web' &&
                        event.nativeEvent.key === 'Enter' &&
                        !(event.nativeEvent as unknown as { shiftKey?: boolean }).shiftKey
                      ) {
                        event.preventDefault?.();
                        handleSend();
                      }
                    }}
                  />

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={en ? 'Send' : 'Gửi'}
                    disabled={(!input.trim() && !pickedImage) || sendMutation.isPending}
                    onPress={handleSend}
                    style={({ pressed }) => [
                      s.sendBtn,
                      ((!input.trim() && !pickedImage) || sendMutation.isPending) && s.sendBtnDisabled,
                      pressed && s.pressed,
                    ]}
                  >
                    {sendMutation.isPending ? (
                      <ActivityIndicator size="small" color={Colors.white} />
                    ) : (
                      <Ionicons name="send" size={18} color={Colors.white} />
                    )}
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Fullscreen Image Lightbox */}
      <Modal
        transparent
        visible={Boolean(zoomUri)}
        animationType="fade"
        onRequestClose={() => setZoomUri(null)}
      >
        <View style={s.lightbox}>
          <Pressable
            style={s.lightboxClose}
            onPress={() => setZoomUri(null)}
            accessibilityRole="button"
            accessibilityLabel={en ? 'Close photo preview' : 'Đóng xem ảnh'}
          >
            <Ionicons name="close" size={28} color={Colors.white} />
          </Pressable>
          {zoomUri ? <Image source={{ uri: zoomUri }} style={s.lightboxImage} resizeMode="contain" /> : null}
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  floatingAnchor: {
    position: 'absolute',
    zIndex: 60,
    alignItems: 'center',
    gap: 4,
  },
  pulseRing: {
    position: 'absolute',
    top: 0,
    width: 58,
    height: 58,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE,
  },
  bubbleButton: {
    width: 58,
    height: 58,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: Colors.white,
    ...Shadow.floating,
  },
  bubbleHint: {
    ...Typography.caption,
    fontSize: 11,
    color: ZALO_BLUE_DARK,
    backgroundColor: Colors.white,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 13,
    height: 13,
    borderRadius: Radius.full,
    backgroundColor: LIVE_GREEN,
    borderWidth: 2,
    borderColor: Colors.white,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.white,
  },
  badgeText: {
    color: Colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  pressed: { opacity: 0.8 },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalRootDesktop: {
    alignItems: 'flex-end',
    padding: 24,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.overlay,
  },
  scrimDesktop: {
    backgroundColor: Colors.overlaySubtle,
  },
  window: {
    width: '100%',
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    overflow: 'hidden',
    ...Shadow.floating,
  },
  windowDesktop: {
    width: 400,
    height: 580,
    maxHeight: '86%',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    backgroundColor: ZALO_BLUE,
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerOnlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: Radius.full,
    backgroundColor: LIVE_GREEN,
    borderWidth: 2,
    borderColor: ZALO_BLUE,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  headerTitle: { ...Typography.bodyBold, color: Colors.white, fontSize: 15 },
  headerSub: { ...Typography.caption, color: Colors.heroSubtext, fontSize: 12 },
  headerAction: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.heroGlass,
  },
  thread: { flex: 1, backgroundColor: Colors.surfaceMuted },
  threadContent: { padding: Spacing.md, gap: 10 },
  welcomeCard: {
    backgroundColor: Colors.cardBg,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    gap: 8,
    marginBottom: 6,
  },
  welcomeTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  welcomeBody: { ...Typography.caption, color: Colors.textSecondary, lineHeight: 19 },
  faqList: { gap: 6, marginTop: 4 },
  faqChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: ZALO_BLUE_SOFT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  faqChipText: { ...Typography.caption, color: ZALO_BLUE_DARK, fontWeight: '600' },
  msgWrap: { maxWidth: '84%', gap: 3 },
  msgWrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  msgWrapOther: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  senderLabel: {
    ...Typography.caption,
    fontSize: 11,
    color: Colors.textMuted,
    marginLeft: 4,
  },
  msgBubble: {
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 4,
  },
  msgImageOnly: {
    padding: 5,
  },
  msgMine: {
    backgroundColor: ZALO_BLUE,
    borderBottomRightRadius: 4,
  },
  msgOther: {
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderBottomLeftRadius: 4,
  },
  msgImage: {
    width: 216,
    height: 162,
    borderRadius: 12,
    backgroundColor: Colors.surfaceMuted,
  },
  msgText: { ...Typography.body, color: Colors.textPrimary, fontSize: 14, lineHeight: 20 },
  msgTextMine: { color: Colors.white },
  msgCaption: { marginTop: 4 },
  msgTime: { fontSize: 10, color: Colors.textMuted, alignSelf: 'flex-end' },
  msgTimeMine: { color: Colors.heroSubtext },
  systemRow: { alignItems: 'center', marginVertical: 4 },
  systemText: {
    ...Typography.caption,
    fontSize: 12,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  previewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    backgroundColor: ZALO_BLUE_SOFT,
    borderTopWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  previewThumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.white,
  },
  previewMeta: { flex: 1 },
  previewTitle: { ...Typography.caption, color: ZALO_BLUE_DARK, fontWeight: '700' },
  previewHint: { ...Typography.caption, fontSize: 11, color: Colors.textSecondary },
  previewRemove: { padding: 4 },
  errorText: {
    ...Typography.caption,
    color: Colors.error,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    backgroundColor: Colors.errorSoft,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: Colors.cardBg,
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 96,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: Colors.surfaceMuted,
    color: Colors.textPrimary,
    ...Typography.body,
    fontSize: 14,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.45 },
  inboxScroll: { flex: 1, backgroundColor: Colors.background },
  inboxContent: { padding: Spacing.sm, gap: 8 },
  inboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: Radius.lg,
    backgroundColor: Colors.cardBg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  inboxRowUnread: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primaryBorder,
  },
  inboxAvatar: {
    width: 42,
    height: 42,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxAvatarText: { ...Typography.bodyBold, color: ZALO_BLUE_DARK },
  inboxUnreadDot: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: Radius.full,
    backgroundColor: ZALO_BLUE,
    borderWidth: 2,
    borderColor: Colors.white,
  },
  inboxMeta: { flex: 1, minWidth: 0, gap: 2 },
  inboxTopLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  inboxName: { ...Typography.bodyBold, color: Colors.textPrimary, flex: 1 },
  inboxTime: { ...Typography.caption, fontSize: 11, color: Colors.textMuted },
  inboxSubject: { ...Typography.caption, color: Colors.textSecondary },
  inboxStatus: { ...Typography.caption, fontSize: 11, color: Colors.textMuted },
  inboxStatusUrgent: { color: ZALO_BLUE_DARK, fontWeight: '700' },
  inboxRowRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inboxDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.errorSoft,
  },
  deleteConfirmBar: {
    backgroundColor: Colors.errorSoft,
    borderBottomWidth: 1,
    borderColor: Colors.errorBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    gap: 8,
  },
  deleteConfirmCopy: { gap: 2 },
  deleteConfirmTitle: { ...Typography.bodyBold, color: Colors.error, fontSize: 13 },
  deleteConfirmBody: { ...Typography.caption, color: Colors.textSecondary, fontSize: 12 },
  deleteConfirmError: { ...Typography.caption, color: Colors.error, fontWeight: '600' },
  deleteConfirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  deleteCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.md,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  deleteCancelText: { ...Typography.caption, color: Colors.textPrimary, fontWeight: '600' },
  deleteConfirmBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.md,
    backgroundColor: Colors.error,
    minWidth: 64,
    alignItems: 'center',
  },
  deleteConfirmText: { ...Typography.caption, color: Colors.white, fontWeight: '700' },
  centerPad: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  emptyTitle: { ...Typography.bodyBold, color: Colors.textPrimary },
  emptyBody: { ...Typography.caption, color: Colors.textSecondary, textAlign: 'center' },
  lightbox: {
    flex: 1,
    backgroundColor: Colors.lightboxOverlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    backgroundColor: Colors.heroGlass,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
});
