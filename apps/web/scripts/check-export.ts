// Checks every exported page: no files or embedded documents, and internal links under the base path.
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openStore } from '@azerbaycan-scholar/store';
import { resolveBasePath } from '../lib/base-path.ts';
import { findPageProblems } from '../lib/page-problems.ts';

const out = resolve(import.meta.dirname, '../out');
const basePath = resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
const store = await openStore();
const expectedWorks = new Set((await store.listWorks()).map(({ id }) => id));
const expectedSources = new Set((await store.listSources()).map(({ id }) => id));
await store.close();

const files = await readdir(out, { recursive: true });
const pages = files.filter((file) => file.endsWith('.html'));
const problems: string[] = [];
for (const page of pages) {
  const html = await readFile(join(out, page), 'utf8');
  problems.push(...findPageProblems(html, basePath).map((problem) => `${page}: ${problem}`));
}
const builtWorks = new Set(
  pages.flatMap((page) => /^works[/\\]([^/\\]+)[/\\]index\.html$/.exec(page)?.[1] ?? []),
);
const builtSources = new Set(
  pages.flatMap((page) => /^sources[/\\]([^/\\]+)[/\\]index\.html$/.exec(page)?.[1] ?? []),
);
for (const id of expectedWorks) if (!builtWorks.has(id)) problems.push(`No page for work ${id}`);
for (const id of builtWorks)
  if (!expectedWorks.has(id)) problems.push(`Page for hidden work ${id}`);
for (const id of expectedSources) {
  if (!builtSources.has(id)) problems.push(`No page for source ${id}`);
}
for (const required of ['sources/index.html', 'about/index.html', 'search/index.html']) {
  if (!pages.includes(required)) problems.push(`Missing required page ${required}`);
}

console.log(
  `${pages.length} pages checked, ${builtWorks.size} works, ${builtSources.size} sources`,
);
if (problems.length > 0) {
  console.error(problems.slice(0, 50).join('\n'));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
