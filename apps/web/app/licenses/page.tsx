import type { Metadata } from 'next';
import { messages } from '../../lib/i18n.ts';

export const metadata: Metadata = {
  title: `${messages.az.licenses} | ${messages.az.siteName}`,
  description: 'Third-party licenses used by Azerbaycan Scholar.',
};

export default function LicensesPage() {
  return (
    <main data-pagefind-ignore>
      <h1>{messages.az.licenses}</h1>
      <section lang="az">
        <p>
          Azerbaycan Scholar layihəsinin kodu{' '}
          <a href="https://github.com/aykhan28/azerbaycan-scholar/blob/main/LICENSE">
            MIT lisenziyası
          </a>{' '}
          altında paylaşılır. İstifadə olunan üçüncü tərəf kitabxana və faylların lisenziyaları:
        </p>
        <ul>
          <li>
            <strong>CSL istinad üslubları və lokalları</strong> (
            <a href="https://github.com/aykhan28/azerbaycan-scholar/blob/main/apps/web/csl/README.md">
              apps/web/csl/README.md
            </a>
            ) —{' '}
            <a href="https://creativecommons.org/licenses/by-sa/3.0/">
              Creative Commons Attribution-ShareAlike 3.0 (CC BY-SA 3.0)
            </a>
            , Citation Style Language layihəsi.
          </li>
          <li>
            <strong>citeproc-js</strong> (Frank Bennett, Citation.js vasitəsilə) — CPAL-1.0 /
            AGPL-3.0.
          </li>
          <li>
            <strong>Citation.js</strong> (<code>@citation-js/*</code>) — MIT.
          </li>
          <li>
            <strong>Next.js</strong>, <strong>React</strong> və <strong>Pagefind</strong> — MIT.
          </li>
          <li>
            <strong>better-sqlite3</strong> və <strong>Zod</strong> — MIT.
          </li>
        </ul>
      </section>
      <section lang="en">
        <h2>Third-party licenses</h2>
        <p>
          The source code of Azerbaycan Scholar is licensed under the{' '}
          <a href="https://github.com/aykhan28/azerbaycan-scholar/blob/main/LICENSE">MIT License</a>
          . Key third-party works and dependencies:
        </p>
        <ul>
          <li>
            <strong>CSL styles and locales</strong> (
            <a href="https://github.com/aykhan28/azerbaycan-scholar/blob/main/apps/web/csl/README.md">
              apps/web/csl/README.md
            </a>
            ) — <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>, Citation
            Style Language project.
          </li>
          <li>
            <strong>citeproc-js</strong> (Frank Bennett, via Citation.js) — CPAL-1.0 or AGPL-3.0.
          </li>
          <li>
            <strong>Citation.js</strong> (<code>@citation-js/*</code>), <strong>Next.js</strong>,{' '}
            <strong>React</strong>, <strong>Pagefind</strong>, <strong>better-sqlite3</strong>,{' '}
            <strong>Zod</strong> — MIT.
          </li>
        </ul>
      </section>
    </main>
  );
}
