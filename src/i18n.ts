import { useCallback } from 'react';
import { useStore, type Lang } from './state/store';
import type { I18n } from './geometry/catalog';

export type Translate = (en: string, ja: string) => string;

export function translate(lang: Lang): Translate {
  return (en, ja) => (lang === 'ja' ? ja : en);
}

/** `t('English', '日本語')` — strings live next to the component that uses them. */
export function useT(): Translate {
  const lang = useStore((s) => s.lang);
  return useCallback((en: string, ja: string) => (lang === 'ja' ? ja : en), [lang]);
}

export function useTr(): (s: I18n) => string {
  const lang = useStore((s) => s.lang);
  return useCallback((s: I18n) => s[lang], [lang]);
}
