import { locales, messages } from '../lib/i18n.ts';

export default function HomePage() {
  return (
    <main>
      <h1>{messages.az.siteName}</h1>
      {locales.map((locale) => (
        <section key={locale} lang={locale}>
          <h2>{messages[locale].tagline}</h2>
          <p>{messages[locale].status}</p>
          <p>{messages[locale].linksOnly}</p>
        </section>
      ))}
    </main>
  );
}
