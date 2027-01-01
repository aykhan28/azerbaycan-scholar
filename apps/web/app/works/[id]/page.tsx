import type { LocalizedText } from '@azerbaycan-scholar/store';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CitationBox } from '../../../components/citation-box.tsx';
import { WorkFacts, WorkText } from '../../../components/work-ui.tsx';
import { formatDefaultApa } from '../../../lib/apa-server.ts';
import { resolveBasePath, siteUrl } from '../../../lib/base-path.ts';
import { messages } from '../../../lib/i18n.ts';
import { getWorkWithSource, listWorkIds } from '../../../lib/store.ts';
import {
  abstractPreview,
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

  const citationItem = toCitationItem(work, source);
  const defaultApa = formatDefaultApa(citationItem);
  const preview = abstractPreview(work);
  const authorSummary = work.authors.map(({ name }) => name).join('; ');
  const jsonLd = JSON.stringify(toJsonLd(work, source, siteUrl(`/works/${work.id}/`)));

  return (
    <main>
      <article data-pagefind-body>
        <h1 lang="az" data-pagefind-weight="10" data-pagefind-meta="title">
          {work.title}
        </h1>
        {work.titleAlt.length > 0 && (
          <div className="translated-titles" data-pagefind-weight="0.5">
            <Translations texts={work.titleAlt} as="p" />
          </div>
        )}

        {work.authors.length > 0 ? (
          <ul className="authors" aria-label={t.authors} data-pagefind-weight="5">
            {work.authors.map(({ name, orcid }, index) => (
              <li key={index}>
                {name}
                {orcid && (
                  <>
                    {' '}
                    <a
                      data-pagefind-ignore
                      href={`https://orcid.org/${orcid}`}
                      aria-label={`ORCID: ${name}`}
                    >
                      ORCID
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" data-pagefind-ignore>
            <WorkText k="noAuthors" />
          </p>
        )}

        {work.keywords.length > 0 && (
          <ul className="keywords" aria-label={t.keywords} data-pagefind-weight="5">
            {work.keywords.map((keyword, index) => (
              <li key={index}>{keyword}</li>
            ))}
          </ul>
        )}

        <p className="source">
          <Link
            href={`/sources/${source.id}/`}
            prefetch={false}
            data-pagefind-meta="source"
            data-pagefind-filter="source"
          >
            {source.nameOriginal}
          </Link>
        </p>

        {/* Filter, sort and display metadata for Pagefind search cards. */}
        {authorSummary && <span hidden data-pagefind-meta={`authors:${authorSummary}`} />}
        {work.pubYear !== null ? (
          <span
            hidden
            data-pagefind-meta={`year:${work.pubYear}`}
            data-pagefind-filter={`year:${work.pubYear}`}
            data-pagefind-sort={`year:${work.pubYear}`}
          />
        ) : (
          <span hidden data-pagefind-sort="year:0" />
        )}
        <span
          hidden
          data-pagefind-meta={`type:${work.type}`}
          data-pagefind-filter={`type:${work.type}`}
        />
        {source.aakFields.map((field) => (
          <span key={field} hidden data-pagefind-filter={`aak_field:${field}`} />
        ))}
        {preview && <span hidden data-pagefind-meta={`abstract:${preview}`} />}

        {work.landingUrl && (
          <p data-pagefind-ignore>
            <a className="button" href={work.landingUrl} target="_blank" rel="noopener">
              <WorkText k="readAtPublisher" />
              <span className="visually-hidden">
                {' '}
                (<WorkText k="newTab" />)
              </span>
            </a>
          </p>
        )}

        <WorkFacts
          volume={work.volume}
          issue={work.issue}
          pages={work.pages}
          articleNumber={work.articleNumber}
          type={work.type}
          dateReceived={work.dateReceived}
          dateAccepted={work.dateAccepted}
          datePublishedOnline={work.datePublishedOnline}
          datePublishedPrint={work.datePublishedPrint}
          pubYear={work.pubYear}
          doi={work.doi}
        />

        {(work.abstract || work.abstractAlt.length > 0) && (
          <section aria-labelledby="abstract">
            <h2 id="abstract" data-pagefind-ignore>
              <WorkText k="abstract" />
            </h2>
            {work.abstract && (
              <div lang="az" data-pagefind-weight="1">
                <Paragraphs text={work.abstract} />
              </div>
            )}
            {work.abstractAlt.length > 0 && (
              <div data-pagefind-weight="0.5">
                <Translations texts={work.abstractAlt} as="div" />
              </div>
            )}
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
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd.replaceAll('<', '\\u003c') }}
      />
    </main>
  );
}
