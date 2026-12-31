import js from '@eslint/js';
import next from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const webFiles = ['apps/web/**/*.{js,jsx,ts,tsx}'];

export default defineConfig(
  globalIgnores([
    '**/.next/',
    '**/out/',
    '**/coverage/',
    '**/next-env.d.ts',
    'data/',
    'logs/',
    '.venv/',
    'third_party/',
    '.claude/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: webFiles, extends: [next], settings: { next: { rootDir: 'apps/web' } } },
  prettier,
);
