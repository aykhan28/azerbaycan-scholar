import { appendFileSync, readFileSync } from 'node:fs';
import { emitKeypressEvents } from 'node:readline';
import { parseArgs } from 'node:util';
import { openStore } from '@azerbaycan-scholar/store';
import { stringify } from 'csv-stringify/sync';
import {
  decideWorks,
  LANGUAGE_DECISIONS_CSV,
  readDecisions,
  type DecidedWork,
} from './decide-works.ts';
import { reviewGroup, type Group } from './landing-groups.ts';
import type { LanguageDecision } from './language-decisions.ts';

/** Names of the groups on the command line. */
const GROUP_NAMES: Record<string, Group | null> = {
  'en-title': 'en title, az abstract',
  'az-second-title': 'en record, az second title',
  'ru-title': 'ru title, az abstract',
  'original-title-en': 'az title, en original title',
  other: null,
};
const ABSTRACT_LENGTH = 1200;

export interface ReviewTerminal {
  write(text: string): void;
  /** The name of the next pressed key. */
  readKey(): Promise<string>;
}

export function selectForReview(articles: DecidedWork[], group?: string): DecidedWork[] {
  const waiting = articles.filter(({ verdict }) => verdict === 'review');
  if (group === undefined) return waiting;
  if (!Object.hasOwn(GROUP_NAMES, group)) {
    throw new Error(`Unknown group "${group}". Groups: ${Object.keys(GROUP_NAMES).join(', ')}`);
  }
  return waiting.filter(({ guess }) => reviewGroup(guess) === GROUP_NAMES[group]);
}

function describe({ work, guess }: DecidedWork, position: string): string {
  const abstract = work.abstract ?? '(no abstract)';
  const cut = abstract.length > ABSTRACT_LENGTH;
  return [
    `\n${'─'.repeat(72)}\n${position}  ${work.sourceId}, ${work.pubYear ?? 'no year'}`,
    `\n${work.title}`,
    ...work.otherTitles.map((title) => `  = ${title}`),
    `\n${abstract.slice(0, ABSTRACT_LENGTH)}${cut ? '…' : ''}`,
    `\n${work.url ?? work.key}`,
    `Detector: ${guess.language ?? 'unknown'} ${guess.confidence} (${guess.reasons.at(-1)})`,
    '[a] Azerbaijani  [n] not Azerbaijani  [s] skip  [q] quit ',
  ].join('\n');
}

/** Shows the works one by one and hands each decision to `save` at once. */
export async function reviewWorks(
  works: DecidedWork[],
  terminal: ReviewTerminal,
  save: (key: string, decision: LanguageDecision) => void,
): Promise<{ az: number; not_az: number; skipped: number }> {
  const counts = { az: 0, not_az: 0, skipped: 0 };
  for (const [index, item] of works.entries()) {
    terminal.write(describe(item, `${index + 1}/${works.length}`));
    for (;;) {
      const key = await terminal.readKey();
      if (key === 'q') {
        terminal.write('\n');
        return counts;
      }
      if (key === 's') {
        counts.skipped++;
        terminal.write('→ skipped\n');
        break;
      }
      if (key === 'a' || key === 'n') {
        const decision = key === 'a' ? 'az' : 'not_az';
        save(item.work.key, decision);
        counts[decision]++;
        terminal.write(`→ ${decision}\n`);
        break;
      }
    }
  }
  return counts;
}

/** Appends one decision to a language-review.csv. */
export function appendLanguageDecision(
  path: string,
  key: string,
  decision: LanguageDecision,
  date: string,
): void {
  const newline = readFileSync(path, 'utf8').endsWith('\n') ? '' : '\n';
  appendFileSync(path, newline + stringify([[key, decision, date]]));
}

function openTerminal(): ReviewTerminal & { close(): void } {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('language-review needs a terminal');
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  return {
    write: (text) => void stdout.write(text),
    readKey: () =>
      new Promise((resolve) => {
        stdin.resume();
        stdin.once('keypress', (_text, key: { name?: string; ctrl?: boolean }) => {
          stdin.pause();
          resolve(key.ctrl && key.name === 'c' ? 'q' : (key.name ?? ''));
        });
      }),
    close: () => {
      stdin.setRawMode(false);
      stdin.pause();
    },
  };
}

/** `pnpm admin language-review [--group <name>] [--source <id>]` */
export async function languageReviewCommand(args: string[]): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { group: { type: 'string' }, source: { type: 'string' } },
  });
  selectForReview([], values.group);
  const store = await openStore();
  let works: DecidedWork[];
  try {
    if (values.source !== undefined && !(await store.getSource(values.source))) {
      throw new Error(`Unknown source "${values.source}"`);
    }
    console.log(values.source ? 'Reading works…' : 'Reading all works, about a minute…');
    const { articles } = await decideWorks(store, readDecisions(), values.source);
    works = selectForReview(articles, values.group);
  } finally {
    await store.close();
  }
  if (works.length === 0) {
    console.log('Nothing to review.');
    return;
  }
  const terminal = openTerminal();
  try {
    const counts = await reviewWorks(works, terminal, (key, decision) => {
      const today = new Date().toISOString().slice(0, 10);
      appendLanguageDecision(LANGUAGE_DECISIONS_CSV, key, decision, today);
    });
    console.log(
      `\n${counts.az} az, ${counts.not_az} not_az, ${counts.skipped} skipped. ` +
        'Run "pnpm harvest normalize" to apply the decisions.',
    );
  } finally {
    terminal.close();
  }
}
