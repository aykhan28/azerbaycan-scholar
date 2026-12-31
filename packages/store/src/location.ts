import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Searched from the working directory because module paths change when Next.js bundles this file.
function repositoryRoot(): string {
  let directory = process.cwd();
  while (!existsSync(join(directory, 'pnpm-workspace.yaml'))) {
    const parent = dirname(directory);
    if (parent === directory) throw new Error('Run this command inside the repository');
    directory = parent;
  }
  return directory;
}

export function databasePath(): string {
  return join(repositoryRoot(), 'data', 'build', 'scholar.sqlite');
}

export function migrationsDirectory(): string {
  return join(repositoryRoot(), 'packages', 'store', 'migrations');
}
