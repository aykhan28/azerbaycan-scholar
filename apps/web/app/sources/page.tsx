import type { Metadata } from 'next';
import { SourcesList } from '../../components/sources-list.tsx';
import { siteUrl } from '../../lib/base-path.ts';
import { messages } from '../../lib/i18n.ts';
import { toSourceListItem } from '../../lib/sources.ts';
import { listSourcesWithCounts } from '../../lib/store.ts';

export const metadata: Metadata = {
  title: `${messages.az.sources} | ${messages.az.siteName}`,
  description: messages.az.tagline,
  alternates: { canonical: siteUrl('/sources/') },
};

export default async function SourcesPage() {
  const summaries = await listSourcesWithCounts();
  const items = summaries.map(({ source, workCount }) => toSourceListItem(source, workCount));
  return <SourcesList items={items} />;
}
