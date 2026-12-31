import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type MockItem = { DOI: string } & Record<string, unknown>;

/** A local stand-in for `/journals/{issn}/works` of the Crossref API. For tests. */
export async function startCrossrefMock(journals: Record<string, MockItem[]>) {
  const mock = {
    url: '',
    /** ISSN and cursor of every request. */
    positions: [] as string[],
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
    const issn = url.pathname.split('/')[2] ?? '';
    const cursor = url.searchParams.get('cursor') ?? '';
    const rows = Number(url.searchParams.get('rows'));
    mock.positions.push(`${issn} ${cursor}`);
    if (mock.intercept(request, response)) return;

    const items = journals[issn];
    if (!items) return void response.writeHead(404).end('Resource not found.');
    const start = Number(cursor.replace('*', '0'));
    const page = items.slice(start, start + rows);
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        message: {
          'total-results': items.length,
          'next-cursor': String(start + page.length),
          items: page,
        },
      }),
    );
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  mock.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return mock;
}
