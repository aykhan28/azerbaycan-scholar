import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SourceDetail } from '../../../components/source-detail.tsx';
import { siteUrl } from '../../../lib/base-path.ts';
import { messages } from '../../../lib/i18n.ts';
import { safeExternalUrl } from '../../../lib/sources.ts';
import { getSourceWithWorks, listSourceIds } from '../../../lib/store.ts';

interface Props {
  params: Promise<{ id: string }>;
}

const LATEST_LIMIT = 50;

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await listSourceIds()).map((id) => ({ id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const found = await getSourceWithWorks(id, 1);
  if (!found) return {};
  const { source, workCount } = found;
  const parts = [source.publisher, source.aakFields.join(', '), `${workCount} iş`].filter(Boolean);
  return {
    title: `${source.nameOriginal} | ${messages.az.siteName}`,
    description: parts.join(' · ') || messages.az.tagline,
    alternates: { canonical: siteUrl(`/sources/${source.id}/`) },
  };
}

export default async function SourcePage({ params }: Props) {
  const { id } = await params;
  const found = await getSourceWithWorks(id, LATEST_LIMIT);
  if (!found) notFound();
  const { source, workCount, latestWorks } = found;

  return (
    <SourceDetail
      source={{
        id: source.id,
        nameOriginal: source.nameOriginal,
        nameLatin: source.nameLatin,
        publisher: source.publisher,
        country: source.country,
        issns: source.issns,
        homepageUrl: safeExternalUrl(source.homepageUrl),
        aakRecognized: source.aakRecognized,
        aakFields: source.aakFields,
      }}
      workCount={workCount}
      latestWorks={latestWorks.map((work) => ({
        id: work.id,
        title: work.title,
        authors: work.authors.map(({ name }) => name),
        pubYear: work.pubYear,
        volume: work.volume,
        issue: work.issue,
        pages: work.pages,
        type: work.type,
      }))}
    />
  );
}
