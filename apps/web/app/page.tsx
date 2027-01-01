import { HomeSearch } from '../components/home-search.tsx';
import { resolveBasePath } from '../lib/base-path.ts';

export default function HomePage() {
  return <HomeSearch basePath={resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH)} />;
}
