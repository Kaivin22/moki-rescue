import { Platform, useWindowDimensions } from 'react-native';

export const PageWidths = { narrow: 640, standard: 1040, wide: 1280 } as const;
export function useResponsiveLayout() {
  const { width, height } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 1024;
  const tablet = Platform.OS === 'web' && width >= 768 && width < 1024;
  return {
    desktop,
    tablet,
    navigation: desktop || tablet,
    width,
    height,
    contentWidth: Math.min(width - (desktop ? 248 : tablet ? 80 : 0), PageWidths.wide),
    pageWidths: PageWidths,
  };
}
