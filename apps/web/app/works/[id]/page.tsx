import type { LocalizedText } from '@azerbaycan-scholar/store';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CitationBox } from '../../../components/citation-box.tsx';
import { formatDefaultApa } from '../../../lib/apa-server.ts';
import { resolveBasePath, siteUrl } from '../../../lib/base-path.ts';
import { formatDate } from '../../../lib/dates.ts';
import { messages, typeLabel } from '../../../lib/i18n.ts';
import { getWorkWithSource, listWorkIds } from '../../../lib/store.ts';
import {
  highwireTags,
  spellingVariants,
  toCitationItem,
  toJsonLd,
} from '../../../lib/work-metadata.ts';

interface Props {
  params: Promise<{ id: string }>;
}

const locale = 'az';
const t = messages[locale];

export const dynamicParams = false;

/** Suppressed works and works without a link are not listed, so they get no page. */
export async function generateStaticParams() {
  return (await listWorkIds()).map((id) => ({ id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const found = await getWorkWithSource(id);
  if (!found) return {};
  const { work, source } = found;
  const text = work.abstract ?? `${source.nameOriginal}, ${work.pubYear ?? ''}`;
  return {
    title: `${work.title} | ${t.siteName}`,
    description: text.length > 200 ? `${text.slice(0, 199).trimEnd()}…` : text,
    alternates: { canonical: siteUrl(`/works/${work.id}/`) },
    other: highwireTags(work, source),
  };
}

function Paragraphs({ text }: { text: string }) {
  const parts = text.split(/\n+/).filter((part) => part.trim() !== '');
  if (parts.length <= 1) return <p>{text}</p>;
  return parts.map((part, index) => <p key={index}>{part}</p>);
}

function Translations({ texts, as: Tag }: { texts: LocalizedText[]; as: 'p' | 'div' }) {
  return texts.map(({ lang, text }) => (
    <Tag key={lang + text} lang={lang === 'und' ? undefined : lang}>
      {Tag === 'div' ? <Paragraphs text={text} /> : text}
    </Tag>
  ));
}

export default async function WorkPage({ params }: Props) {
  const { id } = await params;
  const found = await getWorkWithSource(id);
  if (!found) notFound();
  const { work, source } = found;

  const facts: [string, string | null][] = [
    [t.volume, work.volume],
    [t.issue, work.issue],
    [t.pages, work.pages],
    [t.articleNumber, work.articleNumber],
    [t.type, typeLabel(work.type, locale)],
  ];
  const dates: [string, string | null][] = [
    [t.dateReceived, work.dateReceived],
    [t.dateAccepted, work.dateAccepted],
    [t.datePublishedOnline, work.datePublishedOnline],
    [t.datePublishedPrint, work.datePublishedPrint],
  ];
  const published = work.datePublishedOnline ?? work.datePublishedPrint;
  if (!published && work.pubYear) dates.push([t.year, String(work.pubYear)]);
  const citationItem = toCitationItem(work, source);
  const defaultApa = formatDefaultApa(citationItem);
  const jsonLd = JSON.stringify(toJsonLd(work, source, siteUrl(`/works/${work.id}/`)));

  return (
    <main>
      <article data-pagefind-body>
        <h1 lang="az">{work.title}</h1>
        <div className="translated-titles">
          <Translations texts={work.titleAlt} as="p" />
        </div>

        {work.authors.length > 0 ? (
          <ul className="authors" aria-label={t.authors}>
            {work.authors.map(({ name, orcid }, index) => (
              <li key={index}>
                {name}
                {orcid && (
                  <>
                    {' '}
                    <a href={`https://orcid.org/${orcid}`} aria-label={`ORCID: ${name}`}>
                      ORCID
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" data-pagefind-ignore>
            {t.noAuthors}
          </p>
        )}

        <p className="source">
          <Link href={`/sources/${source.id}/`} prefetch={false}>
            {source.nameOriginal}
          </Link>
        </p>

        {work.landingUrl && (
          <p data-pagefind-ignore>
            <a className="button" href={work.landingUrl} target="_blank" rel="noopener">
              {t.readAtPublisher}
              <span className="visually-hidden"> ({t.newTab})</span>
            </a>
          </p>
        )}

        <dl data-pagefind-ignore>
          {[
            ...facts,
            ...dates.map(([label, date]) => [label, date && formatDate(date, locale)] as const),
          ].map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
          {work.doi && (
            <div>
              <dt>DOI</dt>
              <dd>
                <a href={`https://doi.org/${encodeURI(work.doi)}`}>{work.doi}</a>
              </dd>
            </div>
          )}
        </dl>

        {(work.abstract || work.abstractAlt.length > 0) && (
          <section aria-labelledby="abstract">
            <h2 id="abstract">{t.abstract}</h2>
            {work.abstract && (
              <div lang="az">
                <Paragraphs text={work.abstract} />
              </div>
            )}
            <Translations texts={work.abstractAlt} as="div" />
          </section>
        )}

        {/* Other spellings of the title and the names, for the search index only. */}
        <div hidden data-pagefind-weight="0.2">
          {spellingVariants(work)}
        </div>
      </article>

      <CitationBox
        item={citationItem}
        defaultApa={defaultApa}
        basePath={resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH)}
        labels={{
          heading: t.cite,
          formatsLabel: t.citationFormats,
          copy: t.copy,
          copied: t.copied,
          copyFailed: t.copyFailed,
          download: t.download,
          loading: t.citationsLoading,
          failed: t.citationsFailed,
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd.replaceAll('<', '\\u003c') }}
      />
    </main>
  );
}
