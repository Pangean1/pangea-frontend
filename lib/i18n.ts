import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import en from '../locales/en';
import es from '../locales/es';

export const SUPPORTED_LANGUAGES = ['en', 'es'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

const STORAGE_KEY = 'pangea_language';

function isSupported(lng: string | null | undefined): lng is Language {
  return !!lng && (SUPPORTED_LANGUAGES as readonly string[]).includes(lng);
}

// First launch: follow the phone's language (Spanish if the phone is in
// Spanish, otherwise English). Any failure falls back to English.
function deviceLanguage(): Language {
  try {
    const code = getLocales()[0]?.languageCode;
    return code === 'es' ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, es: { translation: es } },
  lng: deviceLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});

// A choice saved earlier with the toggle overrides the phone's language.
SecureStore.getItemAsync(STORAGE_KEY)
  .then((saved) => {
    if (isSupported(saved) && saved !== i18n.language) i18n.changeLanguage(saved);
  })
  .catch(() => {});

export async function setLanguage(lng: Language): Promise<void> {
  await i18n.changeLanguage(lng);
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, lng);
  } catch {
    // Not saved: the switch still works until the app is closed.
  }
}

export default i18n;

// Singular/plural without Intl.PluralRules (not guaranteed on Android's JS
// engine). English and Spanish share the rule: exactly 1 is singular.
// plural(t, 'common.donors', 3) -> t('common.donorsOther', { count: 3 })
export function plural(
  t: (key: string, opts?: Record<string, unknown>) => string,
  baseKey: string,
  count: number,
): string {
  return t(`${baseKey}${count === 1 ? 'One' : 'Other'}`, { count });
}
