import i18n from './i18n';
import en from '../locales/en';

// Error text from the backend / blockchain is always English. This turns it
// into what the user should see:
//  - English mode: unchanged (exactly what the app showed before translation).
//  - Spanish mode: the Spanish version if it's a known message, otherwise the
//    screen's own Spanish fallback — never raw English or technical text.
const KNOWN: Record<string, string> = Object.fromEntries(
  Object.entries(en.errors).map(([key, text]) => [text, key]),
);

const NETWORK_RE = /network request failed|network error|timeout of \d+ms exceeded|ECONNABORTED/i;

export function translateError(raw: unknown, fallbackKey: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return i18n.t(fallbackKey);
  if (i18n.language === 'en') return raw;
  const key = KNOWN[raw.trim()];
  if (key && key !== 'network') return i18n.t(`errors.${key}`);
  if (NETWORK_RE.test(raw)) return i18n.t('errors.network');
  return i18n.t(fallbackKey);
}

// An error kept in screen state: the raw text received (if any) plus the
// translation key to fall back on. Store THIS, not finished text, and turn it
// into text with errorText() while rendering — so an error already on screen
// follows the EN/ES switch instead of staying in the language it appeared in.
export interface ScreenError {
  raw?: unknown;
  key: string;
}

export function errorText(e: ScreenError): string {
  return translateError(e.raw, e.key);
}
