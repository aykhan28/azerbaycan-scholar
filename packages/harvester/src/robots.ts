interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}

export interface RobotsPolicy {
  allows(url: URL): boolean;
  crawlDelayMs: number;
}

export const ALLOW_ALL: RobotsPolicy = { allows: () => true, crawlDelayMs: 0 };
export const DISALLOW_ALL: RobotsPolicy = { allows: () => false, crawlDelayMs: 0 };

function toPattern(path: string): RegExp {
  const anchored = path.endsWith('$');
  const source = (anchored ? path.slice(0, -1) : path)
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${source}${anchored ? '$' : ''}`);
}

/** Reads robots.txt as RFC 9309 says: the group of our bot if there is one, else the "*" group. */
export function parseRobots(text: string, bot: string): RobotsPolicy {
  const groups: { agents: string[]; rules: Rule[]; delay: number }[] = [];
  let open = false;
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(line.replace(/#.*/, ''));
    if (!match) continue;
    const field = match[1]?.toLowerCase();
    const value = match[2] ?? '';
    if (field === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [], delay: 0 });
      groups.at(-1)?.agents.push(value.toLowerCase());
      open = true;
      continue;
    }
    const group = groups.at(-1);
    if (!group) continue;
    if (field === 'allow' || field === 'disallow') {
      open = false;
      // An empty Disallow allows everything.
      if (value !== '') {
        group.rules.push({
          allow: field === 'allow',
          pattern: toPattern(value),
          length: value.length,
        });
      }
    } else if (field === 'crawl-delay') {
      open = false;
      group.delay = Number(value) || 0;
    }
  }

  const name = bot.toLowerCase();
  const own = groups.filter(({ agents }) => agents.some((a) => a !== '*' && a && name.includes(a)));
  const chosen = own.length > 0 ? own : groups.filter(({ agents }) => agents.includes('*'));
  const rules = chosen.flatMap((group) => group.rules);
  return {
    crawlDelayMs: Math.max(0, ...chosen.map(({ delay }) => delay)) * 1000,
    allows(url) {
      const path = url.pathname + url.search;
      const [best] = rules
        .filter(({ pattern }) => pattern.test(path))
        .sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow));
      return best?.allow ?? true;
    },
  };
}
