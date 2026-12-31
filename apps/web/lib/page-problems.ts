/** What a page must never have: a link to a file, an embedded document, a link off the base path. */
export function findPageProblems(html: string, basePath: string): string[] {
  const problems: string[] = [];
  for (const [tag] of html.matchAll(/<(?:iframe|embed|object|frame)\b[^>]*>/gi)) {
    problems.push(`embedded document ${tag}`);
  }
  if (/citation_pdf_url/i.test(html)) problems.push('citation_pdf_url');
  for (const [, address = ''] of html.matchAll(/\s(?:href|src)="([^"]*)"/gi)) {
    if (/\.pdf(?:$|[?#&])|\/pdf\/?$/i.test(address)) problems.push(`link to a file ${address}`);
    if (address.startsWith('/') && !address.startsWith(`${basePath}/`)) {
      problems.push(`link outside the base path ${address}`);
    }
  }
  return problems;
}
