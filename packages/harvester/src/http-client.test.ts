import { describe, expect, it } from 'vitest';
import { createHttpClient, HarvestStoppedError, HttpError } from './http-client.ts';

const URL_ = new URL('https://api.example.org/works');

/** Answers with the given responses in turn, on a clock that only `sleep` moves. */
function setup(...responses: (Response | Error)[]) {
  let time = 1_000_000;
  const sleeps: number[] = [];
  const starts: number[] = [];
  const requests: RequestInit[] = [];
  const client = createHttpClient({
    userAgent: 'TestBot/1.0',
    headers: { Authorization: 'Bearer key' },
    secrets: ['key-123'],
    minIntervalMs: 200,
    now: () => time,
    sleep: async (ms) => {
      sleeps.push(ms);
      time += ms;
    },
    fetch: async (_url, init) => {
      starts.push(time);
      requests.push(init ?? {});
      const response = responses.shift();
      if (!response) throw new Error('Unexpected request');
      if (response instanceof Error) throw response;
      return response;
    },
  });
  return { client, sleeps, starts, requests };
}

const ok = () => Response.json({ ok: true });
const status = (code: number, headers: Record<string, string> = {}, body: unknown = {}) =>
  Response.json(body, { status: code, headers });

describe('createHttpClient', () => {
  it('sends at most five requests per second and identifies itself', async () => {
    const { client, starts, requests } = setup(ok(), ok(), ok());
    for (let i = 0; i < 3; i++) await client.getJson(URL_);
    expect(starts.map((start) => start - (starts[0] ?? 0))).toEqual([0, 200, 400]);
    expect(client.requestCount).toBe(3);
    expect(requests[0]?.headers).toMatchObject({
      'User-Agent': 'TestBot/1.0',
      Authorization: 'Bearer key',
    });
  });

  it('waits as long as Retry-After says', async () => {
    const { client, sleeps } = setup(status(429, { 'Retry-After': '30' }), ok());
    expect(await client.getJson(URL_)).toEqual({ ok: true });
    expect(sleeps).toEqual([30_000]);
  });

  it('reads Retry-After given as a date', async () => {
    const date = new Date(1_000_000 + 45_000).toUTCString();
    const { client, sleeps } = setup(status(503, { 'Retry-After': date }), ok());
    await client.getJson(URL_);
    expect(sleeps).toEqual([45_000]);
  });

  it('backs off exponentially on 429, 5xx and network errors', async () => {
    const { client, sleeps } = setup(status(429), status(500), new Error('reset'), ok());
    await client.getJson(URL_);
    expect(sleeps).toHaveLength(3);
    for (const [index, base] of [1000, 2000, 4000].entries()) {
      expect(sleeps[index]).toBeGreaterThanOrEqual(base);
      expect(sleeps[index]).toBeLessThanOrEqual(base * 1.25);
    }
    expect(client.requestCount).toBe(4);
  });

  it('stops at once when the daily budget is spent', async () => {
    const { client, sleeps } = setup(
      status(429, { 'Retry-After': '7200' }, { reason: 'daily_budget', message: 'Budget spent' }),
    );
    const error = await client.getJson(URL_).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(HarvestStoppedError);
    expect(String(error)).toContain('Budget spent (retry in 120 minutes)');
    expect(sleeps).toEqual([]);
  });

  it('does not retry client errors and stops on a refused key', async () => {
    await expect(setup(status(400)).client.getJson(URL_)).rejects.toThrow(HttpError);
    await expect(setup(status(401)).client.getJson(URL_)).rejects.toThrow(HarvestStoppedError);
  });

  it('hides secrets that a server repeats in its answer', async () => {
    const { client } = setup(status(401, {}, { message: 'Unknown key key-123' }));
    const error = await client.getJson(URL_).catch((reason: unknown) => reason);
    expect(String(error)).toContain('Unknown key ***');
  });

  it('gives up after six attempts', async () => {
    const server = setup(...Array.from({ length: 6 }, () => status(500)));
    await expect(server.client.getJson(URL_)).rejects.toThrow(HttpError);
    const network = setup(...Array.from({ length: 6 }, () => new Error('offline')));
    await expect(network.client.getJson(URL_)).rejects.toThrow(HarvestStoppedError);
  });
});
