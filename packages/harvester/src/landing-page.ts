import { ALLOW_ALL, DISALLOW_ALL, parseRobots, type RobotsPolicy } from './robots.ts';

export type LandingOutcome =
  | { status: 'page'; url: string; html: string }
  /** `pdf`: the address is a PDF or another file, which is never downloaded. */
  | { status: 'pdf' | 'robots' | 'blocked' | 'error'; url: string; reason: string };

export interface LandingFetcherOptions {
  bot: string;
  userAgent: string;
  /** Shortest time between two requests to one host. */
  hostIntervalMs: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface LandingFetcher {
  open(url: string): Promise<LandingOutcome>;
  readonly requestCount: number;
}

/** Start of the reason of a work that was not requested, because its host was left before. */
export const HOST_LEFT = 'Host left earlier';

const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 6;
const MAX_BYTES = 2_000_000;
const FILE_PATH =
  /\.(?:pdf|docx?|epub|zip|rar)$|\/(?:article\/)?download\/|\/pdf\/?$|\/uploads\/files\//i;
/** OJS shows a file of an article at /article/view/<article>/<file>. */
const OJS_FILE = /(\/article\/view\/\d+)\/\d+\/?$/;
/** Viewers that show a PDF or Word file: opening them is opening the full text. */
const FILE_VIEWER = /^(?:drive|docs)\.google\.com$|^view\.officeapps\.live\.com$/i;
const LOGIN_PATH = /\/(?:login|signin|sign-in|sso|auth)(?:\/|$)/i;
const BOT_CHECK =
  /cf-challenge|challenge-platform|<title>\s*(?:just a moment|attention required|ddos-guard|access denied|robot or human)|checking your browser|verify(?:ing)? (?:that )?you are (?:a )?human|enable javascript and cookies to continue/i;

/** The page of the article where the address certainly belongs to one of its files. */
export function articlePageUrl(address: string): string {
  if (!URL.canParse(address)) return address;
  const url = new URL(address);
  const page = OJS_FILE.exec(url.pathname)?.[1];
  if (page && url.search === '') {
    return url.origin + url.pathname.slice(0, url.pathname.lastIndexOf(page)) + page;
  }
  if (
    /(?:^|\.)cyberleninka\.ru$/.test(url.hostname) &&
    /^\/article\/n\/[^/]+\/pdf\/?$/.test(url.pathname)
  ) {
    return url.origin + url.pathname.replace(/\/pdf\/?$/, '');
  }
  return address;
}

/** Whether an address is known to be a file, so that it is not requested at all. */
export function isFileUrl(url: string): boolean {
  try {
    const { host, pathname, search } = new URL(url);
    return (
      FILE_VIEWER.test(host) || FILE_PATH.test(decodeURI(pathname)) || /\.pdf(?:&|$)/i.test(search)
    );
  } catch {
    return false;
  }
}

async function readHtml(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop closes the connection.
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk as Uint8Array);
    size += (chunk as Uint8Array).length;
    if (size > MAX_BYTES) break;
  }
  const bytes = Buffer.concat(chunks);
  const charset =
    /charset=["']?([\w-]+)/i.exec(response.headers.get('content-type') ?? '')?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return bytes.toString('utf8');
  }
}

/**
 * Opens landing pages politely: obeys robots.txt on every host a redirect leads through, spaces
 * the requests to a host, reads HTML only, and leaves a host for good at the first sign that it
 * does not want bots.
 */
export function createLandingFetcher(options: LandingFetcherOptions): LandingFetcher {
  const send = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const robots = new Map<string, Promise<RobotsPolicy>>();
  const nextStart = new Map<string, number>();
  const closed = new Map<string, string>();
  let requestCount = 0;

  async function request(url: URL, delayMs: number): Promise<Response> {
    const start = Math.max(now(), nextStart.get(url.host) ?? 0);
    nextStart.set(url.host, start + Math.max(options.hostIntervalMs, delayMs));
    if (start > now()) await sleep(start - now());
    requestCount++;
    return send(url, {
      redirect: 'manual',
      headers: { 'User-Agent': options.userAgent, Accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  async function loadRobots(origin: string): Promise<RobotsPolicy> {
    let url = new URL('/robots.txt', origin);
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const response = await request(url, 0);
        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          url = new URL(location, url);
          continue;
        }
        if (response.ok) return parseRobots(await readHtml(response), options.bot);
        await response.body?.cancel();
        // No robots.txt means no rules; a broken or refusing server means stay away.
        const refused = [401, 403, 429].includes(response.status);
        return response.status >= 500 || refused ? DISALLOW_ALL : ALLOW_ALL;
      }
      return ALLOW_ALL;
    } catch {
      return DISALLOW_ALL;
    }
  }

  function robotsFor(url: URL): Promise<RobotsPolicy> {
    let policy = robots.get(url.origin);
    if (!policy) {
      policy = loadRobots(url.origin);
      robots.set(url.origin, policy);
    }
    return policy;
  }

  async function follow(start: string): Promise<LandingOutcome> {
    let url = new URL(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const at = url.href;
      const block = (reason: string): LandingOutcome => {
        closed.set(url.host, reason);
        return { status: 'blocked', url: at, reason };
      };
      if (!/^https?:$/.test(url.protocol)) {
        return { status: 'error', url: at, reason: `Unsupported address ${url.protocol}` };
      }
      if (isFileUrl(at)) return { status: 'pdf', url: at, reason: 'The address is a file' };
      const earlier = closed.get(url.host);
      if (earlier) return { status: 'blocked', url: at, reason: `${HOST_LEFT}: ${earlier}` };
      const policy = await robotsFor(url);
      if (!policy.allows(url)) {
        return { status: 'robots', url: at, reason: 'Not allowed, or robots.txt not readable' };
      }

      const response = await request(url, policy.crawlDelayMs);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        url = new URL(location, url);
        if (LOGIN_PATH.test(url.pathname)) return block('Login page');
        continue;
      }
      if ([401, 403, 429, 503].includes(response.status)) {
        await response.body?.cancel();
        return block(`HTTP ${response.status}`);
      }
      if (!response.ok) {
        await response.body?.cancel();
        return { status: 'error', url: at, reason: `HTTP ${response.status}` };
      }
      const type = response.headers.get('content-type') ?? '';
      if (!/html/i.test(type)) {
        await response.body?.cancel();
        return { status: 'pdf', url: at, reason: `Not a web page: ${type || 'unknown type'}` };
      }
      const html = await readHtml(response);
      if (BOT_CHECK.test(html)) return block('Bot check');
      return { status: 'page', url: at, html };
    }
    return { status: 'error', url: url.href, reason: 'Too many redirects' };
  }

  return {
    get requestCount() {
      return requestCount;
    },
    async open(url) {
      try {
        return await follow(url);
      } catch (error) {
        const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
        const reason = cause instanceof Error ? cause.message : String(cause);
        return { status: 'error', url, reason };
      }
    },
  };
}
