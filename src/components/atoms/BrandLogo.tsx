import { Image } from 'react-native';

/** Web- and UI-optimized brand mark matching the launcher icon and splash screen. */
export function BrandLogo({ size = 48 }: { size?: number }) {
  return (
    <Image
      source={require('../../../assets/branding/moki-rescue-logo-ui.png')}
      resizeMode="contain"
      accessibilityLabel="Moki Rescue"
      style={{ width: size, height: size, borderRadius: size / 5 }}
    />
  );
}
