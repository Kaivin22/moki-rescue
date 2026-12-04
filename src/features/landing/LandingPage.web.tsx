import Ionicons from '@expo/vector-icons/Ionicons';
import { Link, type Href } from 'expo-router';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { BrandLogo } from '@/src/components/atoms/BrandLogo';
import { useHasAppAccess } from '@/src/features/auth/access';
import { NotificationEntry } from '@/src/features/communications/InboxScreens';
import { DispatchSupportEntry } from '@/src/features/support/DispatchSupport';
import { useCopy, useI18n } from '@/src/i18n';
import { useAuthStore } from '@/src/stores/authStore';
import './landing.css';

const bridgePhotoAsset = require('../../../assets/landing/dragon-bridge.jpg') as
  string | { uri?: string; default?: string };
const bridgePhotoUri =
  typeof bridgePhotoAsset === 'string'
    ? bridgePhotoAsset
    : (bridgePhotoAsset?.uri ?? bridgePhotoAsset?.default ?? '');

const SERVICE_META = [
  { code: 'flat_tire', icon: 'construct-outline' as const },
  { code: 'dead_battery', icon: 'battery-dead-outline' as const },
  { code: 'out_of_fuel', icon: 'water-outline' as const },
  { code: 'minor_repair', icon: 'build-outline' as const },
  { code: 'transport', icon: 'trail-sign-outline' as const },
];

const FEATURE_ICONS = [
  'navigate-outline',
  'git-network-outline',
  'locate-outline',
  'shield-checkmark-outline',
] as const;

const STEP_ICONS = [
  'location-outline',
  'radio-outline',
  'bicycle-outline',
  'checkmark-done-circle-outline',
] as const;

const DISTRICTS = ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn', 'Cẩm Lệ', 'Liên Chiểu'] as const;

const copy = {
  vi: {
    navigation: 'Điều hướng trang chủ',
    servicesLink: 'Dịch vụ',
    processLink: 'Cách hoạt động',
    whyLink: 'Điểm nổi bật',
    helpLink: 'Hỗ trợ',
    login: 'Đăng nhập',
    account: 'Tài khoản',
    cases: 'Ca của tôi',
    overview: 'Tổng quan',
    shift: 'Nhận ca',
    manage: 'Quản lý',
    shops: 'Bản đồ cửa hàng hợp tác',
    register: 'Tạo tài khoản',
    skip: 'Đến nội dung chính',
    location: 'Đà Nẵng · Cứu hộ xe máy xăng',
    title: 'Cứu hộ xe máy',
    titleAccent: 'nhanh, rõ ràng, tận nơi.',
    intro:
      'Gặp sự cố giữa đường tại Đà Nẵng? Chọn loại sự cố và ghim vị trí — Moki Rescue tự động điều phối cứu hộ viên gần nhất theo tuyến đường thực tế để bạn theo dõi từng bước ngay trên bản đồ.',
    start: 'Gọi cứu hộ ngay',
    scope: 'Nền tảng điều phối cứu hộ dành riêng cho xe máy xăng trong khu vực thử nghiệm thành phố Đà Nẵng.',
    photoAlt: 'Xe máy lưu thông trên Cầu Rồng, Đà Nẵng',
    photoCaption: 'Cầu Rồng, Đà Nẵng',
    photoBadgeTop: 'Tuyến đường thật OSRM',
    photoBadgeTitle: 'Đội cứu hộ đã xác minh',
    photoBadgeSub: 'Theo dõi lộ trình & giá cơ bản rõ ràng',
    photoCredit: 'Ảnh của Nimit N',
    stats: [
      ['5 dịch vụ', 'Vá lốp, kích bình, tiếp xăng, sửa nhẹ, chở xe'],
      ['6 quận nội thành', 'Phủ sóng vùng thử nghiệm tại Đà Nẵng'],
      ['Đường bộ thật', 'Tính ETA theo đường xe máy bằng OSRM'],
      ['Minh bạch 100%', 'Biết giá cơ bản, đánh giá & khiếu nại trực tiếp'],
    ],
    servicesEyebrow: 'DỊCH VỤ HỖ TRỢ',
    servicesTitle: 'Bạn đang gặp sự cố nào?',
    servicesDescription:
      'Chọn đúng tình trạng xe máy xăng để hệ thống ghép đội cứu hộ có đầy đủ dụng cụ và năng lực xử lý.',
    serviceCta: 'Chọn dịch vụ',
    services: [
      ['Vá hoặc thay lốp', 'Lốp thủng, xì hơi, nổ săm hoặc cần thay lốp tận nơi.', 'Xử lý tại chỗ'],
      ['Hết ắc quy', 'Kích bình, kiểm tra đề nổ cho các dòng xe máy xăng.', 'Xử lý tại chỗ'],
      ['Hết xăng', 'Hỗ trợ mang nhiên liệu đến đúng điểm xe dừng.', 'Xử lý tại chỗ'],
      ['Sửa chữa nhẹ', 'Kiểm tra bugi, đứt dây, chết máy và lỗi có thể khắc phục nhanh.', 'Xử lý tại chỗ'],
      ['Chở xe cứu hộ', 'Vận chuyển xe an toàn đến tiệm sửa hoặc điểm giao bạn chọn.', 'Vận chuyển'],
    ],
    processEyebrow: 'QUY TRÌNH 4 BƯỚC TINH GỌN',
    processTitle: 'Cách Moki Rescue hoạt động',
    processIntro:
      'Thiết kế tối giản như các ứng dụng gọi xe hiện đại: gửi yêu cầu trong vài chạm, theo dõi cứu hộ viên đến tận nơi và nhận thông báo kết quả rõ ràng.',
    steps: [
      [
        'Chọn sự cố & ghim vị trí',
        'Dùng GPS hoặc chạm trực tiếp trên bản đồ Đà Nẵng, xác nhận vị trí đứng an toàn rồi gửi yêu cầu.',
      ],
      [
        'Hệ thống điều phối công bằng',
        'Tự động lọc cửa hàng đã xác minh, đúng năng lực, đang mở cửa và tính thời gian di chuyển theo đường bộ thật.',
      ],
      [
        'Theo dõi trực tiếp & gặp cứu hộ viên',
        'Xem tên cứu hộ viên, số điện thoại công việc, giá cơ bản và chấm vị trí đang di chuyển tới chỗ bạn.',
      ],
      [
        'Hoàn tất, đánh giá & bảo vệ quyền lợi',
        'Cứu hộ viên xác nhận hoàn thành (hoặc lý do không hoàn thành), khách nhận khung thông báo ngay để đánh giá hoặc gửi khiếu nại.',
      ],
    ],
    previewHeader: 'Mô phỏng màn hình theo dõi ca',
    previewLive: 'Trực tiếp',
    previews: [
      {
        status: 'Bước 1 · Tạo yêu cầu cứu hộ',
        badge: 'Đang chuẩn bị gửi',
        tone: 'blue',
        headline: 'Vá hoặc thay lốp · Xe máy xăng',
        detail: 'Điểm gặp: Gần Cầu Rồng, quận Hải Châu, Đà Nẵng',
        metrics: [
          ['Loại xe', 'Xe máy xăng'],
          ['An toàn', 'Đã xác nhận'],
        ],
        footer: 'Khách có thể kéo bảng chọn vị trí lên hết màn hình hoặc chạm trực tiếp lên bản đồ.',
      },
      {
        status: 'Bước 2 · Điều phối thông minh (OSRM)',
        badge: 'Đang ghép đội',
        tone: 'amber',
        headline: 'Đang kết nối cứu hộ viên phù hợp nhất',
        detail: 'Xét đồng thời ETA đường thật, lịch trực cửa hàng và độ công bằng giữa các thợ.',
        metrics: [
          ['Dự kiến đến', '~6 phút'],
          ['Quãng đường', '2.4 km đường bộ'],
        ],
        footer: 'Không dùng khoảng cách đường chim bay; tự động chuyển đề nghị nếu thợ bận.',
      },
      {
        status: 'Bước 3 · Cứu hộ viên đang đến',
        badge: 'Đang di chuyển',
        tone: 'teal',
        headline: 'Cứu hộ viên Nguyễn Minh · Đội Hải Châu',
        detail: 'Đang chia sẻ vị trí trực tiếp trên bản đồ · Hỗ trợ dẫn đường Google Maps.',
        metrics: [
          ['Giá cơ bản', '50.000 đ'],
          ['Đánh giá đội', '4.9 / 5 ★'],
        ],
        footer: 'Sau khi gặp khách, cứu hộ viên xác nhận "Đã gặp khách" và bắt đầu hỗ trợ.',
      },
      {
        status: 'Bước 4 · Kết thúc ca cứu hộ',
        badge: 'Đã hoàn thành',
        tone: 'green',
        headline: 'Ca cứu hộ đã hoàn thành',
        detail:
          'Khung thông báo kết quả hiện ngay trên màn hình khách (kể cả khi ca không hoàn thành kèm lý do).',
        metrics: [
          ['Đánh giá', 'Chấm 1–5 sao'],
          ['Khiếu nại', 'Gửi thẳng Admin'],
        ],
        footer: 'Khách chỉ cần đánh giá cứu hộ viên hoặc gửi khiếu nại cho quản trị viên nếu cần.',
      },
    ],
    whyEyebrow: 'ĐIỂM NỔI BẬT CỦA NỀN TẢNG',
    whyTitle: 'Xây dựng cho thực tế vận hành tại Đà Nẵng',
    whyIntro:
      'Moki Rescue tập trung giải quyết bài toán tìm thợ minh bạch, nhanh và kiểm soát được chất lượng dịch vụ.',
    features: [
      [
        'Định tuyến đường xe máy thật',
        'Tích hợp OpenStreetMap & OSRM giúp ước lượng thời gian đến chính xác theo tuyến đường thực tế thay vì đường thẳng.',
      ],
      [
        'Thuật toán điều phối công bằng',
        'Xếp hạng theo vùng ETA kết hợp thời gian chờ và chống bỏ sót thợ, vừa nhanh cho khách vừa đều việc cho cửa hàng.',
      ],
      [
        'Bản đồ & vị trí theo thời gian thực',
        'Hiển thị tuyến đường đến điểm gặp, chia sẻ vị trí trực tiếp trong lúc di chuyển và mở nhanh dẫn đường Google Maps.',
      ],
      [
        'Kiểm soát chất lượng & an toàn',
        'Cửa hàng đối tác phải qua quy trình xác minh, lịch sử thao tác có nhật ký kiểm toán và phân tách rõ cấp cứu 113/114/115.',
      ],
    ],
    coverageEyebrow: 'PHẠM VI & ĐỐI TÁC',
    coverageTitle: 'Khu vực phục vụ thử nghiệm tại Đà Nẵng',
    coverageBody:
      'Hệ thống kiểm tra tọa độ trong vùng phục vụ bằng PostGIS để đảm bảo các đội đối tác có thể tiếp cận kịp thời.',
    partnerTitle: 'Bạn là chủ cửa hàng sửa xe tại Đà Nẵng?',
    partnerBody:
      'Đăng ký trở thành đối tác Moki Rescue để tiếp nhận yêu cầu cứu hộ công bằng theo khu vực, quản lý nhân sự và lịch trực ngay trên một ứng dụng.',
    partnerCta: 'Đăng ký hợp tác cửa hàng',
    emergencyTitle: 'Tình huống khẩn cấp có thương tích hoặc cháy nổ?',
    emergencyBody:
      'Moki Rescue chỉ hỗ trợ kỹ thuật xe máy xăng và không thay thế lực lượng cứu nạn. Hãy gọi ngay 115 (Cấp cứu), 114 (Cháy nổ) hoặc 113 (Công an).',
    helpTitle: 'Cần hỗ trợ điều phối?',
    helpBody: 'Xem kênh liên hệ quản trị viên, giờ hỗ trợ hoặc gửi phiếu hỗ trợ trực tiếp.',
    terms: 'Điều khoản',
    privacy: 'Quyền riêng tư',
    footer: 'Hệ thống điều phối cứu hộ xe máy tại Đà Nẵng',
  },
  en: {
    navigation: 'Home navigation',
    servicesLink: 'Services',
    processLink: 'How it works',
    whyLink: 'Highlights',
    helpLink: 'Support',
    login: 'Log in',
    account: 'Account',
    cases: 'My cases',
    overview: 'Overview',
    shift: 'My shift',
    manage: 'Management',
    shops: 'Partner shops map',
    register: 'Create account',
    skip: 'Skip to content',
    location: 'Da Nang · Gasoline motorcycle rescue',
    title: 'Motorcycle rescue',
    titleAccent: 'fast, clear, right to you.',
    intro:
      'Stranded on the road in Da Nang? Pick your issue and pin your spot — Moki Rescue dispatches a verified nearby provider by real motorcycle road ETA so you can follow every step on the map.',
    start: 'Request rescue now',
    scope: 'Roadside rescue dispatch platform for gasoline motorcycles within the Da Nang trial area.',
    photoAlt: 'Motorcycles crossing Dragon Bridge in Da Nang',
    photoCaption: 'Dragon Bridge, Da Nang',
    photoBadgeTop: 'OSRM Real-Road ETA',
    photoBadgeTitle: 'Verified rescue teams',
    photoBadgeSub: 'Live route tracking & transparent base price',
    photoCredit: 'Photo by Nimit N',
    stats: [
      ['5 services', 'Flat tire, dead battery, fuel, minor repair, transport'],
      ['6 urban districts', 'Da Nang trial service coverage'],
      ['Real road ETA', 'Motorcycle routing powered by OSRM'],
      ['Full transparency', 'Base price upfront, ratings & admin complaints'],
    ],
    servicesEyebrow: 'ROADSIDE SERVICES',
    servicesTitle: 'What happened to your bike?',
    servicesDescription: 'Choose the right gasoline motorcycle issue so we match a team equipped to help.',
    serviceCta: 'Choose service',
    services: [
      ['Flat tire', 'Puncture, flat tube, or tire replacement at your spot.', 'On-site'],
      ['Dead battery', 'Jump-start or check battery issues for gasoline bikes.', 'On-site'],
      ['Out of fuel', 'Deliver fuel directly to where your motorcycle stopped.', 'On-site'],
      ['Minor repairs', 'Inspect spark plugs, stalling, and quick roadside fixes.', 'On-site'],
      ['Motorcycle transport', 'Move your bike safely to a shop or chosen drop-off.', 'Transport'],
    ],
    processEyebrow: 'STREAMLINED 4-STEP FLOW',
    processTitle: 'How Moki Rescue works',
    processIntro:
      'Built to feel as effortless as modern ride-hailing apps: request in seconds, watch your provider arrive, and get an instant completion summary.',
    steps: [
      [
        'Choose issue & pin location',
        'Use GPS or tap directly on the Da Nang map, confirm you are safe, and send your request.',
      ],
      [
        'Fair real-road dispatch',
        'Automatically filters verified, open, capable shops and ranks them by real motorcycle travel time.',
      ],
      [
        'Live tracking & meet provider',
        'See provider identity, work phone, upfront base price, and live location approaching your spot.',
      ],
      [
        'Complete, rate & stay protected',
        'Provider marks the case completed (or not completed with a reason); you immediately get a summary to rate or file a complaint.',
      ],
    ],
    previewHeader: 'Interactive case tracking preview',
    previewLive: 'Live',
    previews: [
      {
        status: 'Step 1 · Create rescue request',
        badge: 'Ready to send',
        tone: 'blue',
        headline: 'Flat tire · Gasoline motorcycle',
        detail: 'Meeting point: Near Dragon Bridge, Hai Chau, Da Nang',
        metrics: [
          ['Vehicle', 'Gasoline bike'],
          ['Safety', 'Confirmed'],
        ],
        footer: 'Drag the location sheet all the way up or tap the map to adjust your pin.',
      },
      {
        status: 'Step 2 · Smart Fair Dispatch (OSRM)',
        badge: 'Matching team',
        tone: 'amber',
        headline: 'Finding the best available provider',
        detail: 'Balances real-road ETA, shop hours, and fair workload rotation across teams.',
        metrics: [
          ['Estimated arrival', '~6 min'],
          ['Road distance', '2.4 km by road'],
        ],
        footer: 'Never uses straight-line distance; automatically falls back if a provider is busy.',
      },
      {
        status: 'Step 3 · Provider is on the way',
        badge: 'En route',
        tone: 'teal',
        headline: 'Provider Nguyen Minh · Hai Chau Team',
        detail: 'Live GPS shared on the map · One-tap Google Maps navigation for providers.',
        metrics: [
          ['Base price', '50,000 VND'],
          ['Team rating', '4.9 / 5 ★'],
        ],
        footer: 'Once arrived, the provider confirms "Met customer" and begins assistance.',
      },
      {
        status: 'Step 4 · Case summary',
        badge: 'Completed',
        tone: 'green',
        headline: 'Rescue case completed',
        detail: 'An instant outcome banner appears on screen (including recorded reasons if not completed).',
        metrics: [
          ['Review', '1–5 star rating'],
          ['Protection', 'Report to Admin'],
        ],
        footer: 'Customers simply rate the provider or send a complaint to operations admin if needed.',
      },
    ],
    whyEyebrow: 'PLATFORM HIGHLIGHTS',
    whyTitle: 'Built for real roadside operations in Da Nang',
    whyIntro:
      'Moki Rescue focuses on transparent dispatch, accurate travel times, and verifiable service quality.',
    features: [
      [
        'Real motorcycle road routing',
        'Powered by OpenStreetMap & OSRM to estimate true road travel time instead of straight-line radius.',
      ],
      [
        'Fair Dispatch algorithm',
        'Combines ETA bands, waiting time, and anti-starvation logic to keep response fast and fair for partner shops.',
      ],
      [
        'Live map & route tracking',
        'View the road route to pickup, live en-route location sharing, and direct Google Maps turn-by-turn launch.',
      ],
      [
        'Safety & quality governance',
        'Partner shops pass verification checks, operations are audited, and 113/114/115 emergencies stay clearly separated.',
      ],
    ],
    coverageEyebrow: 'COVERAGE & PARTNERS',
    coverageTitle: 'Da Nang trial service coverage',
    coverageBody:
      'Coordinates are validated against PostGIS service zones so verified partner teams can reach every request reliably.',
    partnerTitle: 'Own a motorcycle repair shop in Da Nang?',
    partnerBody:
      'Join the Moki Rescue partner network to receive fair local rescue jobs and manage your team schedule in one place.',
    partnerCta: 'Apply as a partner shop',
    emergencyTitle: 'Injuries, fire, or immediate road danger?',
    emergencyBody:
      'Moki Rescue provides roadside technical assistance only. Always call 115 (Medical), 114 (Fire/Rescue), or 113 (Police) first.',
    helpTitle: 'Need dispatch support?',
    helpBody: 'View administrator contacts, support hours, or submit a support ticket directly.',
    terms: 'Terms',
    privacy: 'Privacy',
    footer: 'Motorcycle Rescue Dispatch Platform in Da Nang',
  },
};

export function LandingPage() {
  const c = useCopy(copy);
  const language = useI18n((state) => state.language);
  const setLanguage = useI18n((state) => state.setLanguage);
  const access = useHasAppAccess();
  const profileRole = useAuthStore((state) => state.profile?.role);
  const role = access ? profileRole : undefined;
  const [step, setStep] = useState(0);
  const page = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  const scrollToSection = (sectionId: string, event?: MouseEvent<HTMLAnchorElement>) => {
    event?.preventDefault();
    const container = page.current;
    const target =
      (container?.querySelector(`#${sectionId}`) as HTMLElement | null) ??
      (typeof document !== 'undefined' ? document.getElementById(sectionId) : null);
    if (!target) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = prefersReduced ? 'auto' : 'smooth';
    const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 94;
    const offset = sectionId === 'moki-main' ? 0 : headerHeight + 12;

    // Walk up from target to find the actual scrolling element (handles .moki-landing,
    // Expo Router wrappers on iOS Safari, or window scrolling).
    let scroller: HTMLElement | null = null;
    let node: HTMLElement | null = target.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = typeof window !== 'undefined' ? window.getComputedStyle(node) : null;
      const overflowY = style?.overflowY ?? '';
      const isScrollableY =
        (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
        node.scrollHeight > node.clientHeight + 2;
      if (isScrollableY) {
        scroller = node;
        break;
      }
      node = node.parentElement;
    }

    if (scroller) {
      const scrollerRect = scroller.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const top =
        sectionId === 'moki-main'
          ? 0
          : Math.max(0, scroller.scrollTop + (targetRect.top - scrollerRect.top) - offset);
      if (typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ top, behavior });
      } else {
        scroller.scrollTop = top;
      }
    } else if (typeof window !== 'undefined') {
      const top =
        sectionId === 'moki-main'
          ? 0
          : Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset);
      window.scrollTo({ top, behavior });
    }

    if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
      window.history.replaceState(null, '', `#${sectionId}`);
    }
  };

  const primary: { href: Href; title: string } =
    role === 'admin' || role === 'provider'
      ? { href: '/(tabs)/overview', title: role === 'admin' ? c.overview : c.shift }
      : { href: role === 'customer' ? '/(tabs)/request' : '/(auth)/login', title: c.start };
  const secondary: { href: Href; title: string } = role
    ? role === 'admin'
      ? { href: '/(tabs)/management', title: c.manage }
      : { href: '/(tabs)/activity', title: c.cases }
    : { href: '/(auth)/register', title: c.register };

  const activePreview = c.previews[step] ?? c.previews[0];

  useEffect(() => {
    const container = page.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('moki-revealed');
          observer.unobserve(entry.target);
        }
      },
      { root: container, threshold: 0.08 },
    );
    container.querySelectorAll('[data-moki-reveal]').forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={page} className="moki-landing" lang={language}>
      <a className="moki-skip" href="#moki-main" onClick={(e) => scrollToSection('moki-main', e)}>
        {c.skip}
      </a>
      <header ref={headerRef} className="moki-public-header">
        <div className="moki-wrap moki-header-inner">
          <a className="moki-brand" href="#moki-main" onClick={(e) => scrollToSection('moki-main', e)}>
            <BrandLogo size={42} />
            <strong>Moki Rescue</strong>
          </a>
          <nav className="moki-public-nav" aria-label={c.navigation}>
            <a href="#moki-services" onClick={(e) => scrollToSection('moki-services', e)}>
              {c.servicesLink}
            </a>
            <a href="#moki-process" onClick={(e) => scrollToSection('moki-process', e)}>
              {c.processLink}
            </a>
            <a href="#moki-why" onClick={(e) => scrollToSection('moki-why', e)}>
              {c.whyLink}
            </a>
            <a href="#moki-support" onClick={(e) => scrollToSection('moki-support', e)}>
              {c.helpLink}
            </a>
          </nav>
          <div className="moki-header-actions">
            <button
              type="button"
              className="moki-language"
              aria-label={language === 'vi' ? 'EN — Switch to English' : 'VI — Chuyển sang tiếng Việt'}
              onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
            >
              {language === 'vi' ? 'EN' : 'VI'}
            </button>
            {role ? (
              <>
                <div className="moki-home-inbox">
                  <NotificationEntry compact />
                </div>
                <Link
                  href="/(tabs)/profile"
                  className="moki-button moki-button-outline moki-home-account"
                  accessibilityLabel={c.account}
                >
                  <Ionicons name="person-outline" size={18} />
                  <span>{c.account}</span>
                </Link>
              </>
            ) : (
              <Link href="/(auth)/login" className="moki-button moki-button-brand">
                {c.login}
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="moki-main" tabIndex={-1}>
        <section className="moki-hero">
          <div className="moki-wrap">
            <div className="moki-hero-grid">
              <div className="moki-hero-copy">
                <div className="moki-location">
                  <Ionicons name="location-outline" size={16} /> {c.location}
                </div>
                <h1>
                  {c.title} <span>{c.titleAccent}</span>
                </h1>
                <p className="moki-intro">{c.intro}</p>
                <div className="moki-hero-actions">
                  <Link
                    href={primary.href}
                    className="moki-button moki-button-primary"
                    accessibilityLabel={primary.title}
                  >
                    {primary.title} <Ionicons name="arrow-forward" size={19} />
                  </Link>
                  <Link href={secondary.href} className="moki-button moki-button-outline">
                    {secondary.title}
                  </Link>
                </div>
                <div className="moki-scope">
                  <Ionicons name="information-circle-outline" size={16} />
                  <span>{c.scope}</span>
                </div>
              </div>
              <figure className="moki-hero-photo">
                <div className="moki-photo-image">
                  <img
                    src={bridgePhotoUri}
                    alt={c.photoAlt}
                    width={1024}
                    height={683}
                    fetchPriority="high"
                    decoding="async"
                    className="moki-hero-img"
                  />
                </div>
                <div className="moki-photo-badge-top">
                  <Ionicons name="navigate-outline" size={15} />
                  <span>{c.photoBadgeTop}</span>
                </div>
                <div className="moki-photo-card">
                  <div className="moki-photo-card-icon" aria-hidden="true">
                    <Ionicons name="shield-checkmark" size={20} />
                  </div>
                  <div>
                    <strong>{c.photoBadgeTitle}</strong>
                    <span>{c.photoBadgeSub}</span>
                  </div>
                </div>
                <figcaption>{c.photoCaption}</figcaption>
              </figure>
            </div>

            <div className="moki-stats-bar" data-moki-reveal>
              {c.stats.map(([value, label]) => (
                <div className="moki-stat-item" key={value}>
                  <strong>{value}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="moki-wrap moki-section" id="moki-services" aria-labelledby="moki-services-title">
          <div className="moki-section-heading">
            <div>
              <span className="moki-eyebrow">{c.servicesEyebrow}</span>
              <h2 id="moki-services-title">{c.servicesTitle}</h2>
              <p className="moki-section-intro">{c.servicesDescription}</p>
            </div>
            {(role === 'customer' || role === 'provider') && (
              <Link href="/partner-shops" className="moki-button moki-button-outline">
                <Ionicons name="map-outline" size={18} />
                {c.shops}
              </Link>
            )}
          </div>
          <ul className="moki-service-grid">
            {c.services.map(([title, description, tag], index) => {
              const meta = SERVICE_META[index];
              const targetHref: Href =
                role === 'customer'
                  ? { pathname: '/(tabs)/request', params: { service: meta.code } }
                  : role
                    ? '/(tabs)/overview'
                    : '/(auth)/login';
              return (
                <li className="moki-service" key={meta.code} data-moki-reveal>
                  <Link href={targetHref} className="moki-service-link" accessibilityLabel={title}>
                    <div className="moki-service-top">
                      <div className="moki-service-icon" aria-hidden="true">
                        <Ionicons name={meta.icon} size={24} />
                      </div>
                      <span className="moki-service-tag">{tag}</span>
                    </div>
                    <h3>{title}</h3>
                    <p>{description}</p>
                    <div className="moki-service-cta">
                      <span>{c.serviceCta}</span>
                      <Ionicons name="arrow-forward" size={14} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="moki-process" id="moki-process" aria-labelledby="moki-process-title">
          <div className="moki-wrap moki-section" data-moki-reveal>
            <div className="moki-process-header">
              <span className="moki-eyebrow moki-eyebrow-light">{c.processEyebrow}</span>
              <h2 id="moki-process-title">{c.processTitle}</h2>
              <p className="moki-process-intro">{c.processIntro}</p>
            </div>

            <div className="moki-process-grid">
              <ol className="moki-step-list">
                {c.steps.map(([title, description], index) => (
                  <li key={title}>
                    <button
                      type="button"
                      className="moki-step"
                      aria-pressed={step === index}
                      onClick={() => setStep(index)}
                    >
                      <span className="moki-step-number" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="moki-step-copy">
                        <strong>{title}</strong>
                        <span>{description}</span>
                      </span>
                      <svg
                        className="moki-step-arrow"
                        viewBox="0 0 20 20"
                        width="20"
                        height="20"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M7.5 4.5L13 10l-5.5 5.5"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  </li>
                ))}
              </ol>

              <div className="moki-simulator" aria-live="polite">
                <div className="moki-simulator-bar">
                  <div className="moki-simulator-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span className="moki-simulator-title">{c.previewHeader}</span>
                  <span className="moki-simulator-live">
                    <span className="moki-live-dot" />
                    {c.previewLive}
                  </span>
                </div>

                <div className="moki-sim-stepper" aria-hidden="true">
                  {STEP_ICONS.map((icon, idx) => (
                    <div
                      key={icon}
                      className={`moki-sim-node ${idx < step ? 'is-done' : ''} ${idx === step ? 'is-active' : ''}`}
                    >
                      <Ionicons name={idx < step ? 'checkmark' : icon} size={16} />
                    </div>
                  ))}
                </div>

                <div className={`moki-sim-card moki-tone-${activePreview.tone}`}>
                  <div className="moki-sim-card-top">
                    <span className="moki-sim-step-label">{activePreview.status}</span>
                    <span className="moki-sim-badge">{activePreview.badge}</span>
                  </div>
                  <h3>{activePreview.headline}</h3>
                  <p>{activePreview.detail}</p>
                  <div className="moki-sim-metrics">
                    {activePreview.metrics.map(([label, val]) => (
                      <div className="moki-sim-metric" key={label}>
                        <span>{label}</span>
                        <strong>{val}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="moki-sim-footer">
                  <Ionicons name="information-circle-outline" size={18} />
                  <span>{activePreview.footer}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="moki-wrap moki-section" id="moki-why" aria-labelledby="moki-why-title">
          <div className="moki-section-heading">
            <div>
              <span className="moki-eyebrow">{c.whyEyebrow}</span>
              <h2 id="moki-why-title">{c.whyTitle}</h2>
              <p className="moki-section-intro">{c.whyIntro}</p>
            </div>
          </div>
          <div className="moki-feature-grid">
            {c.features.map(([title, description], index) => (
              <article className="moki-feature-card" key={title} data-moki-reveal>
                <div className={`moki-feature-icon moki-feature-tone-${index}`} aria-hidden="true">
                  <Ionicons name={FEATURE_ICONS[index]} size={24} />
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="moki-coverage-band" aria-labelledby="moki-coverage-title">
          <div className="moki-wrap moki-section moki-coverage-grid" data-moki-reveal>
            <div className="moki-coverage-copy">
              <span className="moki-eyebrow">{c.coverageEyebrow}</span>
              <h2 id="moki-coverage-title">{c.coverageTitle}</h2>
              <p className="moki-section-intro">{c.coverageBody}</p>
              <ul className="moki-district-list">
                {DISTRICTS.map((district) => (
                  <li key={district}>
                    <Ionicons name="location-outline" size={14} /> {district}
                  </li>
                ))}
              </ul>
            </div>
            <div className="moki-partner-card">
              <div className="moki-partner-icon" aria-hidden="true">
                <Ionicons name="storefront-outline" size={26} />
              </div>
              <h3>{c.partnerTitle}</h3>
              <p>{c.partnerBody}</p>
              <Link
                href={role ? ('/partnership' as Href) : '/(auth)/register'}
                className="moki-button moki-button-primary"
              >
                {c.partnerCta} <Ionicons name="arrow-forward" size={18} />
              </Link>
            </div>
          </div>
        </section>

        <section className="moki-wrap moki-section" id="moki-support" aria-labelledby="moki-support-title">
          <div className="moki-bottom-grid">
            <div className="moki-emergency-box">
              <div className="moki-emergency-icon" aria-hidden="true">
                <Ionicons name="medical" size={24} />
              </div>
              <div>
                <h3>{c.emergencyTitle}</h3>
                <p>{c.emergencyBody}</p>
              </div>
            </div>
            <div className="moki-support-card">
              <div>
                <h2 id="moki-support-title">{c.helpTitle}</h2>
                <p className="moki-section-intro">{c.helpBody}</p>
              </div>
              <div className="moki-support-action">
                <DispatchSupportEntry />
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="moki-public-footer">
        <div className="moki-wrap moki-footer-inner">
          <div>
            <strong>Moki Rescue</strong>
            <p>{c.footer}</p>
          </div>
          <div className="moki-footer-links">
            <Link href="/legal/terms">{c.terms}</Link>
            <Link href="/legal/privacy">{c.privacy}</Link>
            <a
              href="https://www.pexels.com/photo/motorbikes-on-dragon-bridge-in-da-nang-32015420/"
              target="_blank"
              rel="noreferrer"
            >
              {c.photoCredit}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
