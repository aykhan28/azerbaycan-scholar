import { languageReviewCommand } from './language-review-command.ts';
import { suppressCommand, unsuppressCommand } from './suppress-command.ts';

const USAGE = [
  'Usage:',
  '  pnpm admin language-review [--group en-title|az-second-title|ru-title|original-title-en|other] [--source <id>]',
  '  pnpm admin suppress <doi|id> --reason "..."',
  '  pnpm admin unsuppress <doi|id>',
].join('\n');

const [name, ...args] = process.argv.slice(2);
try {
  if (name === 'language-review') {
    await languageReviewCommand(args);
  } else if (name === 'suppress') {
    await suppressCommand(args);
  } else if (name === 'unsuppress') {
    await unsuppressCommand(args);
  } else {
    console.error(USAGE);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
