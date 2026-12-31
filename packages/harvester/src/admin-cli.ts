import { languageReviewCommand } from './language-review-command.ts';

const [name, ...args] = process.argv.slice(2);
if (name === 'language-review') {
  try {
    await languageReviewCommand(args);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
} else {
  console.error(
    'Usage: pnpm admin language-review [--group en-title|az-second-title|ru-title|other] [--source <id>]',
  );
  process.exitCode = 1;
}
