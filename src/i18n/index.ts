import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type Language = 'vi' | 'en';
export const DEFAULT_LANGUAGE: Language = 'vi';

export function isSupportedLanguage(value: unknown): value is Language {
  return value === 'vi' || value === 'en';
}

export const LANGUAGES: { code: Language; label: string; nativeName: string }[] = [
  { code: 'vi', label: 'Tiếng Việt', nativeName: 'Tiếng Việt' },
  { code: 'en', label: 'English', nativeName: 'English' },
];

function defineTranslations<T extends Record<string, string>>(vi: T, en: { [Key in keyof T]: string }) {
  return { vi, en };
}

const translations = defineTranslations(
  {
    'nav.home': 'Trang chủ',
    'nav.request': 'Cứu hộ',
    'nav.activity': 'Hoạt động',
    'nav.operations': 'Vận hành',
    'nav.profile': 'Tài khoản',
    'common.retry': 'Thử lại',
    'common.save': 'Lưu',
    'common.cancel': 'Hủy',
    'common.confirm': 'Xác nhận',
  },
  {
    'nav.home': 'Home',
    'nav.request': 'Rescue',
    'nav.activity': 'Activity',
    'nav.operations': 'Operations',
    'nav.profile': 'Account',
    'common.retry': 'Retry',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
  },
);

interface I18nState {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

function interpolate(template: string, params?: Record<string, string | number>) {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match,
  );
}

export const useI18n = create<I18nState>()(
  persist(
    (set, get) => ({
      language: DEFAULT_LANGUAGE,
      setLanguage: (language) => set({ language }),
      t: (key, params) => {
        const selected = translations[get().language] as Record<string, string>;
        const fallback = translations.vi as Record<string, string>;
        return interpolate(selected[key] ?? fallback[key] ?? key, params);
      },
    }),
    {
      name: 'motorescue:language:v1',
      storage: createJSONStorage(() => AsyncStorage),
      merge: (persisted, current) => {
        const storedLanguage = (persisted as Partial<I18nState> | undefined)?.language;
        return {
          ...current,
          language: isSupportedLanguage(storedLanguage) ? storedLanguage : DEFAULT_LANGUAGE,
        };
      },
    },
  ),
);

export function useTranslation() {
  return useI18n();
}

type CopyShape<T> = {
  [Key in keyof T]: T[Key] extends string ? string : CopyShape<T[Key]>;
};

export function useCopy<T>(copy: { vi: T; en: CopyShape<T> }): CopyShape<T> {
  const language = useI18n((state) => state.language);
  return copy[language] as CopyShape<T>;
}
