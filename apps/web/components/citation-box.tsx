'use client';

import { useEffect, useRef, useState } from 'react';
import { CITATION_STYLES, RUSSIAN_LOCALE } from '../lib/citation-formats.ts';
import type { CitationItem } from '../lib/work-metadata.ts';

export interface CitationLabels {
  heading: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  loading: string;
  failed: string;
}

interface Citation {
  label: string;
  text: string;
  /** File extension, for the formats that reference managers import. */
  extension?: 'bib' | 'ris';
}

async function buildCitations(item: CitationItem, basePath: string): Promise<Citation[]> {
  const load = async (file: string) => {
    const response = await fetch(`${basePath}/csl/${file}`);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${file}`);
    return response.text();
  };
  const [formats, locale, ...styles] = await Promise.all([
    import('../lib/citations.ts'),
    load(RUSSIAN_LOCALE),
    ...CITATION_STYLES.map(async (style) => ({ style, xml: await load(style.file) })),
  ]);
  const { setRussianLocale, formatStyle, formatBibtex, formatRis } = formats;
  setRussianLocale(locale);
  return [
    ...styles.map(({ style, xml }) => ({
      label: style.label,
      text: formatStyle(item, style, xml),
    })),
    { label: 'BibTeX', text: formatBibtex(item), extension: 'bib' },
    { label: 'RIS', text: formatRis(item), extension: 'ris' },
  ];
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CitationBox(props: {
  item: CitationItem;
  basePath: string;
  labels: CitationLabels;
}) {
  const { item, basePath, labels } = props;
  const [citations, setCitations] = useState<Citation[] | 'failed' | null>(null);
  const [status, setStatus] = useState<{ label: string; copied: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let current = true;
    buildCitations(item, basePath).then(
      (result) => current && setCitations(result),
      () => current && setCitations('failed'),
    );
    return () => {
      current = false;
      clearTimeout(timer.current);
    };
  }, [item, basePath]);

  async function copy({ label, text }: Citation) {
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      copied = false;
    }
    setStatus({ label, copied });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(null), 4000);
  }

  return (
    <section className="citations" aria-labelledby="citations" data-pagefind-ignore>
      <h2 id="citations">{labels.heading}</h2>
      {citations === null && <p>{labels.loading}</p>}
      {citations === 'failed' && <p>{labels.failed}</p>}
      {Array.isArray(citations) && (
        <ul>
          {citations.map((citation) => {
            const { label, text, extension } = citation;
            return (
              <li key={label}>
                <h3>{label}</h3>
                {extension ? <pre tabIndex={0}>{text}</pre> : <p>{text}</p>}
                <div className="actions">
                  <button type="button" onClick={() => copy(citation)}>
                    {status?.label === label && status.copied ? labels.copied : labels.copy}
                    <span className="visually-hidden"> {label}</span>
                  </button>
                  {extension && (
                    <button type="button" onClick={() => download(`${item.id}.${extension}`, text)}>
                      {labels.download} .{extension}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className={status?.copied === false ? undefined : 'visually-hidden'}>
        {status && `${status.label}: ${status.copied ? labels.copied : labels.copyFailed}`}
      </p>
    </section>
  );
}
