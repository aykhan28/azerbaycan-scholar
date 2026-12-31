const MAX_ATTEMPTS = 6;
const MAX_BACKOFF_MS = 60_000;
/** A longer Retry-After means a spent daily budget, not a busy server. */
const MAX_RETRY_AFTER_MS = 10 * 60_000;
const TIMEOUT_MS = 60_000;

/** The server refused this request; other requests may still work. */
export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Nothing more can be fetched now: the budget is spent, the key is refused or the net is down. */
export class HarvestStoppedError extends Error {
  override name = 'HarvestStoppedError';
}

export interface HttpClientOptions {
  userAgent: string;
  headers?: Record<string, string>;
  /** Values that must never appear in an error message, such as an API key. */
  secrets?: string[];
  /** Shortest time between the starts of two requests. */
  minIntervalMs: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface HttpClient {
  getJson(url: URL): Promise<unknown>;
  /** Requests sent so far, retries included. */
  readonly requestCount: number;
}

function retryAfterMs(response: Response, now: number): number | null {
  const value = response.headers.get('retry-after');
  if (value === null) return null;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - now;
  return Number.isNaN(ms) ? null : Math.max(0, ms);
}

function describe(body: string): string {
  try {
    const { message, error } = JSON.parse(body) as { message?: unknown; error?: unknown };
    return String(message ?? error ?? '').slice(0, 300);
  } catch {
    return '';
  }
}

/** Sends one request at a time, paced, with exponential backoff on 429, 5xx and network errors. */
export function createHttpClient(options: HttpClientOptions): HttpClient {
  const send = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const redact = (text: string) =>
    (options.secrets ?? []).reduce((result, secret) => result.replaceAll(secret, '***'), text);
  let nextStart = 0;
  let requestCount = 0;

  async function attempt(url: URL): Promise<Response> {
    const wait = nextStart - now();
    if (wait > 0) await sleep(wait);
    nextStart = now() + options.minIntervalMs;
    requestCount++;
    return send(url, {
      headers: { Accept: 'application/json', 'User-Agent': options.userAgent, ...options.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  return {
    get requestCount() {
      return requestCount;
    },

    async getJson(url: URL) {
      for (let failures = 1; ; failures++) {
        let problem: string;
        let waitMs: number | null = null;
        let networkError: unknown;
        let status = 0;
        try {
          const response = await attempt(url);
          if (response.ok) return await response.json();

          status = response.status;
          problem = redact(`HTTP ${status} ${describe(await response.text())}`.trim());
          if (response.status === 401 || response.status === 403) {
            throw new HarvestStoppedError(problem);
          }
          if (response.status !== 429 && response.status < 500) {
            throw new HttpError(problem, status);
          }
          waitMs = retryAfterMs(response, now());
          if (waitMs !== null && waitMs > MAX_RETRY_AFTER_MS) {
            const minutes = Math.ceil(waitMs / 60_000);
            throw new HarvestStoppedError(`${problem} (retry in ${minutes} minutes)`);
          }
        } catch (error) {
          if (error instanceof HttpError || error instanceof HarvestStoppedError) throw error;
          networkError = error;
          problem = redact(
            `Network error: ${error instanceof Error ? error.message : String(error)}`,
          );
        }

        if (failures === MAX_ATTEMPTS) {
          const message = `${problem} (gave up after ${MAX_ATTEMPTS} attempts)`;
          if (networkError) throw new HarvestStoppedError(message, { cause: networkError });
          throw new HttpError(message, status);
        }
        const backoff = Math.min(1000 * 2 ** (failures - 1), MAX_BACKOFF_MS);
        await sleep(Math.max(waitMs ?? 0, backoff * (1 + Math.random() / 4)));
      }
    },
  };
}
