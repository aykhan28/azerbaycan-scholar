'use client';

import Link from 'next/link';
import { useLocale } from './locale-provider.tsx';

export function SiteHeader() {
  const { t, toggleLocale } = useLocale();
  return (
    <header className="site-header" data-pagefind-ignore>
      <div className="site-header-inner">
        <Link className="site-brand" href="/">
          {t.siteName}
        </Link>
        <nav aria-label="Main">
          <Link href="/search/">{t.search}</Link>
          <button
            type="button"
            className="lang-toggle"
            onClick={toggleLocale}
            aria-label={t.switchLanguage}
          >
            {t.switchLanguageShort}
          </button>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const { t } = useLocale();
  return (
    <footer data-pagefind-ignore>
      <Link href="/licenses/">{t.licenses}</Link>
    </footer>
  );
}
