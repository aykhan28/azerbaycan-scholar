import type { Metadata } from 'next';
import { SearchClient } from '../../components/search-client.tsx';
import { resolveBasePath } from '../../lib/base-path.ts';
import { messages } from '../../lib/i18n.ts';

export const metadata: Metadata = {
  title: `${messages.az.search} | ${messages.az.siteName}`,
  description: messages.az.tagline,
};

export default function SearchPage() {
  return <SearchClient basePath={resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH)} />;
}
