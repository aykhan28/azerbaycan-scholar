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
          <Link href="/sources/">{t.sources}</Link>
          <Link href="/about/">{t.about}</Link>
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
      <nav className="footer-nav" aria-label="Footer">
        <Link href="/sources/">{t.sources}</Link>
        <Link href="/about/">{t.about}</Link>
        <Link href="/licenses/">{t.licenses}</Link>
      </nav>
    </footer>
  );
}
