import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface MockWork {
  id: string;
  language: string | null;
  title: string;
}

export function mockWorks(prefix: number, count: number): MockWork[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `https://openalex.org/W${prefix + index}`,
    language: index % 2 === 0 ? 'az' : null,
    title: `Məqalə ${index}`,
  }));
}

/** A local stand-in for the parts of the OpenAlex API that the harvester uses. For tests. */
export async function startOpenAlexMock(data: {
  works: Record<string, MockWork[]>;
  sources?: { id: string; display_name: string; issn: string[] }[];
}) {
  /** Paging position of every works request, for example `S1 page:2` or `S1 *`. */
  const positions: string[] = [];
  const mock = {
    url: '',
    positions,
    sourceRequests: 0,
    /** Set to take over a request; return true when it was handled. */
    intercept: (() => false) as (request: IncomingMessage, response: ServerResponse) => boolean,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const filter = url.searchParams.get('filter') ?? '';
    const perPage = Number(url.searchParams.get('per_page'));
    const page = Number(url.searchParams.get('page') ?? 1);

    if (url.pathname === '/sources') {
      mock.sourceRequests++;
      const issns = filter.replace('issn:', '').split('|');
      const found = (data.sources ?? []).filter(({ issn }) => issn.some((i) => issns.includes(i)));
      const results = found.slice((page - 1) * perPage, page * perPage);
      return send(200, { meta: { count: found.length }, results });
    }

    const sourceId = filter.replace('primary_location.source.id:', '');
    const works = data.works[sourceId] ?? [];
    const cursor = url.searchParams.get('cursor');
    positions.push(`${sourceId} ${cursor ?? `page:${page}`}`);
    if (mock.intercept(request, response)) return;

    // Like the real API: without a key only the first cursor page can be read.
    if (cursor !== null && cursor !== '*' && !request.headers.authorization) {
      return send(401, { message: 'Cursor paging needs an API key' });
    }
    const start = cursor === null ? (page - 1) * perPage : Number(cursor.replace('*', '0'));
    const results = works.slice(start, start + perPage);
    const next = results.length > 0 ? String(start + results.length) : null;
    send(200, { meta: { count: works.length, next_cursor: cursor && next }, results });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  mock.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return mock;
}
