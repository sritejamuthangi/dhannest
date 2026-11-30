import type { AbstractIntlMessages } from 'next-intl';
import type { AppLocale } from './config';
import type enMessages from './messages/en.json';

export type Messages = typeof enMessages;
export type Namespace = keyof Messages;

/** Namespaces needed by shell components rendered outside the app (header, footer, feedback). */
export const SHELL_NAMESPACES = [
  'common',
  'nav',
  'language',
  'theme',
  'footer',
  'feedback',
  'pwa',
  'notFound',
  'errorPage',
  'a11y',
] as const satisfies readonly Namespace[];

export function pickMessages(
  messages: AbstractIntlMessages,
  namespaces: readonly string[],
): AbstractIntlMessages {
  const out: AbstractIntlMessages = {};
  for (const namespace of namespaces) {
    const value = messages[namespace];
    if (value !== undefined) out[namespace] = value;
  }
  return out;
}

/**
 * Full catalogs for the client-side app, one lazily-loaded (and precached) chunk per locale.
 * Explicit imports keep every language available offline without bloating page HTML.
 */
const loaders: Record<AppLocale, () => Promise<{ default: Messages }>> = {
  en: () => import('./messages/en.json'),
  te: () => import('./messages/te.json'),
  hi: () => import('./messages/hi.json'),
  'zh-CN': () => import('./messages/zh-CN.json'),
  es: () => import('./messages/es.json'),
  ar: () => import('./messages/ar.json'),
  fr: () => import('./messages/fr.json'),
  de: () => import('./messages/de.json'),
  'pt-BR': () => import('./messages/pt-BR.json'),
  ta: () => import('./messages/ta.json'),
  bn: () => import('./messages/bn.json'),
  ja: () => import('./messages/ja.json'),
  ko: () => import('./messages/ko.json'),
};

const cache = new Map<AppLocale, Messages>();

export async function loadMessages(locale: AppLocale): Promise<Messages> {
  const cached = cache.get(locale);
  if (cached) return cached;
  const messages = (await loaders[locale]()).default;
  cache.set(locale, messages);
  return messages;
}

export function getCachedMessages(locale: AppLocale): Messages | undefined {
  return cache.get(locale);
}
