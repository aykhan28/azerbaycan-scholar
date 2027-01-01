'use client';

import { useState } from 'react';
import { useLocale } from './locale-provider.tsx';

export function HomeSearch({ basePath }: { basePath: string }) {
  const { t } = useLocale();
  const [queryText, setQueryText] = useState('');

  return (
    <main className="home-main">
      <h1>{t.siteName}</h1>
      <p className="home-tagline">{t.tagline}</p>

      <form
        className="search-form"
        role="search"
        action={`${basePath}/search/`}
        method="get"
        aria-label={t.searchLabel}
      >
        <label htmlFor="home-search-input" className="visually-hidden">
          {t.searchLabel}
        </label>
        <input
          id="home-search-input"
          name="q"
          type="search"
          value={queryText}
          onChange={(event) => setQueryText(event.target.value)}
          placeholder={t.searchPlaceholder}
          autoComplete="off"
        />
        <button type="submit" className="button">
          {t.searchButton}
        </button>
      </form>

      <p className="muted">{t.status}</p>
      <p className="muted">{t.linksOnly}</p>
    </main>
  );
}
