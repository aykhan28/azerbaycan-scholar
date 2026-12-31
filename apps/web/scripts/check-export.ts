// Checks every exported page: no files or embedded documents, and internal links under the base path.
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { openStore } from '@azerbaycan-scholar/store';
import { resolveBasePath } from '../lib/base-path.ts';
import { findPageProblems } from '../lib/page-problems.ts';

const out = resolve(import.meta.dirname, '../out');
const basePath = resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
const store = await openStore();
const expected = new Set((await store.listWorks()).map(({ id }) => id));
await store.close();

const files = await readdir(out, { recursive: true });
const pages = files.filter((file) => file.endsWith('.html'));
const problems: string[] = [];
for (const page of pages) {
  const html = await readFile(join(out, page), 'utf8');
  problems.push(...findPageProblems(html, basePath).map((problem) => `${page}: ${problem}`));
}
const built = new Set(
  pages.flatMap((page) => /^works[/\\]([^/\\]+)[/\\]index\.html$/.exec(page)?.[1] ?? []),
);
for (const id of expected) if (!built.has(id)) problems.push(`No page for work ${id}`);
for (const id of built) if (!expected.has(id)) problems.push(`Page for hidden work ${id}`);

console.log(`${pages.length} pages checked, ${built.size} of them works`);
if (problems.length > 0) {
  console.error(problems.slice(0, 50).join('\n'));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
