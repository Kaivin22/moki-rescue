/** Bốn primitive thương hiệu do chủ dự án phê duyệt. */
export const BrandColors = {
  canvas: '#F7FBFD',
  ink: '#282E30',
  blue: '#92C5FD',
  lime: '#DDF186',
} as const;

/**
 * Semantic color tokens cho runtime React Native.
 * Màu brand sáng chỉ dùng làm surface/highlight với chữ màu ink. Các biến thể
 * đậm hơn dành cho chữ, focus và trạng thái để giữ tương phản WCAG AA.
 */
export const Colors = {
  brandBlue: BrandColors.blue,
  brandLime: BrandColors.lime,
  primary: '#2B659B',
  primaryDeep: '#1A4B78',
  primarySoft: '#E6F1FC',
  primaryBorder: 'rgba(43, 101, 155, 0.24)',
  primaryDark: BrandColors.ink,
  primaryMuted: '#5C686C',
  accent: BrandColors.lime,
  accentSoft: '#EFF8D7',
  accentDark: '#5D6700',
  limeBorder: '#B7CE4E',
  sky: '#DFF0FD',
  skyBlue: BrandColors.blue,
  teal: '#0E7490',
  tealSoft: '#E6F6FA',
  amber: '#B45309',
  amberSoft: '#FEF3C7',
  indigo: '#4338CA',
  indigoSoft: '#EEF2FF',
  white: BrandColors.canvas,

  background: BrandColors.canvas,
  cardBg: '#FFFFFF',
  surface: '#EDF3F7',
  surfaceMuted: '#F1F6FA',
  surfaceTint: '#E9F2FA',
  mist: 'rgba(40, 46, 48, 0.22)',
  cardShadow: 'rgba(26, 75, 120, 0.08)',

  textPrimary: BrandColors.ink,
  textSecondary: '#465154',
  textMuted: '#5C686C',
  textOnAccent: BrandColors.ink,
  heroSubtext: '#D9EBFC',
  heroGlass: 'rgba(247, 251, 253, 0.14)',
  heroBorder: 'rgba(247, 251, 253, 0.24)',

  border: 'rgba(40, 46, 48, 0.12)',
  borderStrong: '#697477',
  focus: '#2B659B',
  divider: 'rgba(40, 46, 48, 0.18)',
  success: '#28744B',
  successSoft: '#EAF5EF',
  warning: '#875400',
  warningSoft: '#F8F1DD',
  notificationBadge: '#FFE7D1',
  notificationBadgeText: '#8B4300',
  error: '#B4232C',
  errorSoft: '#FBEDEE',
  errorSubtle: '#FDF6F6',
  errorBorder: '#D89197',
  info: '#2B659B',
  progressComplete: '#28363A',

  overlay: 'rgba(40, 46, 48, 0.68)',
  overlaySubtle: 'rgba(15, 23, 42, 0.16)',
  lightboxOverlay: 'rgba(0, 0, 0, 0.92)',
  overlayLight: 'rgba(247, 251, 253, 0.94)',
  glass: 'rgba(247, 251, 253, 0.92)',
  mapScrim: 'rgba(247, 251, 253, 0.72)',
  borderOnDark: 'rgba(247, 251, 253, 0.38)',

  liveChatBlue: '#0068FF',
  liveChatBlueDark: '#0052CC',
  liveChatSoft: '#E8F2FF',
  liveOnline: '#22C55E',

  secondary: '#465154',
} as const;
