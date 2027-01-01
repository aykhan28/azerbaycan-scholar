'use client';

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { messages, type Locale, type Messages } from '../lib/i18n.ts';

const STORAGE_KEY = 'azerbaycan-scholar:locale';
const LOCALE_EVENT = 'azerbaycan-scholar:locale-change';

function subscribe(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(LOCALE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(LOCALE_EVENT, callback);
  };
}

function getSnapshot(): Locale {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'az';
  } catch {
    return 'az';
  }
}

function getServerSnapshot(): Locale {
  return 'az';
}

interface LocaleContextValue {
  locale: Locale;
  t: Messages;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: 'az',
  t: messages.az,
  setLocale: () => {},
  toggleLocale: () => {},
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  function setLocale(next: Locale) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions (e.g. private browsing).
    }
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }

  function toggleLocale() {
    setLocale(locale === 'az' ? 'en' : 'az');
  }

  return (
    <LocaleContext.Provider value={{ locale, t: messages[locale], setLocale, toggleLocale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
