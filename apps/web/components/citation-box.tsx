'use client';

import { useEffect, useRef, useState } from 'react';
import { CITATION_STYLES, RUSSIAN_LOCALE, type CitationStyle } from '../lib/citation-formats.ts';
import type { CitationItem } from '../lib/work-metadata.ts';
import { useLocale } from './locale-provider.tsx';

export interface CitationLabels {
  heading: string;
  formatsLabel: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  loading: string;
  failed: string;
}

type FormatId = 'apa' | 'mla' | 'chicago' | 'harvard' | 'gost' | 'bibtex' | 'ris';

interface FormatOption {
  id: FormatId;
  label: string;
  style?: CitationStyle;
  extension?: 'bib' | 'ris';
}

interface Citation {
  id: FormatId;
  label: string;
  text: string;
  /** File extension, for the formats that reference managers import. */
  extension?: 'bib' | 'ris';
}

const FORMAT_OPTIONS: FormatOption[] = [
  ...CITATION_STYLES.map((style) => ({
    id: style.id as FormatId,
    label: style.label,
    style,
  })),
  { id: 'bibtex', label: 'BibTeX', extension: 'bib' },
  { id: 'ris', label: 'RIS', extension: 'ris' },
];

type CitationsModule = typeof import('../lib/citations.ts');
let citationsModule: Promise<CitationsModule> | undefined;
const cslCache = new Map<string, Promise<string>>();
let russianLocaleApplied = false;

function loadCitationsModule(): Promise<CitationsModule> {
  return (citationsModule ??= import('../lib/citations.ts'));
}

function loadCslFile(basePath: string, file: string): Promise<string> {
  const key = `${basePath}/csl/${file}`;
  let pending = cslCache.get(key);
  if (!pending) {
    pending = fetch(key).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${file}`);
      return response.text();
    });
    // Allow retries if a transient network error happens.
    pending.catch(() => cslCache.delete(key));
    cslCache.set(key, pending);
  }
  return pending;
}

async function buildSingleCitation(
  option: FormatOption,
  item: CitationItem,
  basePath: string,
): Promise<Citation> {
  const formats = await loadCitationsModule();
  if (option.id === 'bibtex') {
    return {
      id: option.id,
      label: option.label,
      text: formats.formatBibtex(item),
      extension: 'bib',
    };
  }
  if (option.id === 'ris') {
    return {
      id: option.id,
      label: option.label,
      text: formats.formatRis(item),
      extension: 'ris',
    };
  }
  const style = option.style!;
  const [styleXml, localeXml] = await Promise.all([
    loadCslFile(basePath, style.file),
    style.locale === 'ru-RU' && !russianLocaleApplied
      ? loadCslFile(basePath, RUSSIAN_LOCALE)
      : Promise.resolve(null),
  ]);
  if (localeXml !== null && !russianLocaleApplied) {
    formats.setRussianLocale(localeXml);
    russianLocaleApplied = true;
  }
  return {
    id: option.id,
    label: option.label,
    text: formats.formatStyle(item, style, styleXml),
  };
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
  defaultApa: string;
  basePath: string;
  labels?: CitationLabels;
}) {
  const { item, defaultApa, basePath } = props;
  const { t } = useLocale();
  const labels: CitationLabels = props.labels ?? {
    heading: t.cite,
    formatsLabel: t.citationFormats,
    copy: t.copy,
    copied: t.copied,
    copyFailed: t.copyFailed,
    download: t.download,
    loading: t.citationsLoading,
    failed: t.citationsFailed,
  };
  const [selected, setSelected] = useState<FormatId>('apa');
  const [loaded, setLoaded] = useState<Partial<Record<FormatId, Citation>>>(() => ({
    apa: { id: 'apa', label: 'APA', text: defaultApa },
  }));
  const [loading, setLoading] = useState<FormatId | null>(null);
  const [failed, setFailed] = useState<FormatId | null>(null);
  const [status, setStatus] = useState<{ label: string; copied: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const requestId = useRef(0);

  useEffect(() => {
    return () => {
      clearTimeout(timer.current);
    };
  }, []);

  async function selectFormat(id: FormatId) {
    setSelected(id);
    setFailed(null);
    if (loaded[id]) {
      setLoading(null);
      return;
    }
    const option = FORMAT_OPTIONS.find((candidate) => candidate.id === id);
    if (!option) return;
    const currentRequest = ++requestId.current;
    setLoading(id);
    try {
      const citation = await buildSingleCitation(option, item, basePath);
      if (requestId.current !== currentRequest) return;
      setLoaded((previous) => ({ ...previous, [id]: citation }));
      setLoading(null);
    } catch {
      if (requestId.current !== currentRequest) return;
      setLoading(null);
      setFailed(id);
    }
  }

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

  const active = loaded[selected];
  const activeOption =
    FORMAT_OPTIONS.find((option) => option.id === selected) ?? FORMAT_OPTIONS[0]!;

  return (
    <section className="citations" aria-labelledby="citations" data-pagefind-ignore>
      <h2 id="citations">{labels.heading}</h2>
      <div className="citation-formats" role="group" aria-label={labels.formatsLabel}>
        {FORMAT_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            className={selected === option.id ? 'format-active' : undefined}
            aria-pressed={selected === option.id}
            onClick={() => selectFormat(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="citation-panel">
        <h3>{activeOption.label}</h3>
        {loading === selected && <p>{labels.loading}</p>}
        {failed === selected && <p>{labels.failed}</p>}
        {active && loading !== selected && failed !== selected && (
          <>
            {active.extension ? <pre tabIndex={0}>{active.text}</pre> : <p>{active.text}</p>}
            <div className="actions">
              <button type="button" onClick={() => copy(active)}>
                {status?.label === active.label && status.copied ? labels.copied : labels.copy}
                <span className="visually-hidden"> {active.label}</span>
              </button>
              {active.extension && (
                <button
                  type="button"
                  onClick={() => download(`${item.id}.${active.extension}`, active.text)}
                >
                  {labels.download} .{active.extension}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <p role="status" className={status?.copied === false ? undefined : 'visually-hidden'}>
        {status && `${status.label}: ${status.copied ? labels.copied : labels.copyFailed}`}
      </p>
    </section>
  );
}
