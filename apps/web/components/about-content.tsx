'use client';

import Link from 'next/link';
import { useLocale } from './locale-provider.tsx';

const REPO_URL = 'https://github.com/aykhan28/azerbaycan-scholar';
const ISSUES_URL = `${REPO_URL}/issues/new/choose`;

export function AboutContent() {
  const { locale, t, toggleLocale } = useLocale();

  return (
    <main className="about-main" data-pagefind-ignore>
      <div className="about-head">
        <h1>{t.aboutTitle}</h1>
        <button type="button" onClick={toggleLocale}>
          {t.readInOtherLanguage}
        </button>
      </div>

      {locale === 'az' ? (
        <div lang="az">
          <section>
            <h2>Layihə haqqında</h2>
            <p>
              <strong>Azerbaycan Scholar</strong> Azərbaycan dilində yazılmış elmi işlər üçün açıq
              mənbəli və müstəqil axtarış sistemidir. Məqsədimiz müxtəlif jurnallara səpələnmiş
              Azərbaycan dilli elmi məqalələri hər kəs üçün bir yerdə axtarıla bilən etməkdir.
              Layihənin heç bir dövlət qurumu və ya universitetlə rəsmi bağlılığı yoxdur.
            </p>
            <p>
              İndeksə yalnız əsas mətni Azərbaycan dilində olan elmi işlər daxil edilir — həm
              Azərbaycanda, həm də xaricdə nəşr olunan jurnallardan. Məqalənin başqa dillərdə
              tərcümə edilmiş başlığı və ya xülasəsi olduqda onlar da göstərilir və axtarışda
              tapılır.
            </p>
          </section>

          <section>
            <h2>Yalnız metaməlumatlar və keçidlər — PDF yoxdur</h2>
            <p>
              Biz yalnız biblioqrafik metaməlumatları (başlıq, müəlliflər, nəşr tarixləri, xülasə və
              identifikatorlar) saxlayır və hər bir qeyddən birbaşa orijinal nəşriyyatın səhifəsinə
              keçid veririk. Tam mətnlər və PDF faylları heç vaxt yüklənmir, keşlənmir və yayılmır.
            </p>
          </section>

          <section>
            <h2>Məlumat mənbələri</h2>
            <ul>
              <li>
                <a href="https://openalex.org" target="_blank" rel="noopener">
                  OpenAlex
                </a>{' '}
                — açıq biblioqrafik metaməlumat bazası.
              </li>
              <li>
                <a href="https://www.crossref.org" target="_blank" rel="noopener">
                  Crossref
                </a>{' '}
                — DOI qeydiyyatı, tarixlər, xülasələr və müəllif məlumatları.
              </li>
              <li>
                <strong>AAK jurnallar siyahısı</strong> — izlənilən jurnalların tam siyahısı{' '}
                <Link href="/sources/">Jurnallar</Link> səhifəsində və repozitoriyadakı{' '}
                <code>data/sources.csv</code> faylında açıq şəkildə saxlanılır.
              </li>
            </ul>
          </section>

          <section>
            <h2>Qeydin silinməsi və ya düzəliş tələbi</h2>
            <p>
              Əgər bir məqalənin (və ya xülasənin) indeksdən çıxarılmasını, metaməlumatda səhvin
              düzəldilməsini və ya yeni jurnalın əlavə edilməsini istəyirsinizsə:
            </p>
            <ul>
              <li>
                GitHub üzərindən müraciət açın:{' '}
                <a href={ISSUES_URL} target="_blank" rel="noopener">
                  GitHub Issue yarat
                </a>{' '}
                (məqalənin DOI nömrəsini və ya səhifə ünvanını qeyd edin).
              </li>
              <li>
                Birbaşa əlaqə:{' '}
                <a href="mailto:aykhanshirinzade28@gmail.com">aykhanshirinzade28@gmail.com</a>
              </li>
            </ul>
            <p className="muted">
              Silinmə qərarları <code>data/decisions/suppressed.csv</code> faylında qeyd olunur ki,
              növbəti yeniləmələrdə həmin qeyd yenidən indekslənməsin.
            </p>
          </section>

          <section>
            <h2>Açıq mənbə və lisenziyalar</h2>
            <p>
              Layihənin mənbə kodu{' '}
              <a href={REPO_URL} target="_blank" rel="noopener">
                GitHub
              </a>{' '}
              üzərində MIT lisenziyası ilə açıqdır. Üçüncü tərəf kitabxana və istinad üslublarının
              lisenziyaları üçün <Link href="/licenses/">Lisenziyalar</Link> səhifəsinə baxın.
            </p>
          </section>
        </div>
      ) : (
        <div lang="en">
          <section>
            <h2>What this site is</h2>
            <p>
              <strong>Azerbaycan Scholar</strong> is an open-source, independent search engine for
              scholarly research written in Azerbaijani. Research in Azerbaijani is scattered across
              hundreds of journals and is often hard to discover in general-purpose search engines;
              this project aims to make it searchable in one place for anyone. It has no government
              or institutional affiliation.
            </p>
            <p>
              Only works whose main text is in Azerbaijani are indexed, from journals published both
              in Azerbaijan and abroad. Translated titles and abstracts that accompany an
              Azerbaijani work are kept and indexed so English or Russian queries can still find it.
            </p>
          </section>

          <section>
            <h2>Metadata and links only — no PDFs</h2>
            <p>
              We index bibliographic metadata only (title, authors, dates, abstract, and
              identifiers) and link directly to the original publisher page. We never download,
              host, cache, proxy, or mirror full texts or PDF files.
            </p>
          </section>

          <section>
            <h2>Data sources</h2>
            <ul>
              <li>
                <a href="https://openalex.org" target="_blank" rel="noopener">
                  OpenAlex
                </a>{' '}
                — open bibliographic metadata index.
              </li>
              <li>
                <a href="https://www.crossref.org" target="_blank" rel="noopener">
                  Crossref
                </a>{' '}
                — DOI registrations, publication dates, abstracts, and author metadata.
              </li>
              <li>
                <strong>AAK journal list</strong> — the tracked list of journals is visible on the{' '}
                <Link href="/sources/">Journals</Link> page and stored openly in{' '}
                <code>data/sources.csv</code>.
              </li>
            </ul>
          </section>

          <section>
            <h2>Takedown and correction requests</h2>
            <p>
              If you are an author or publisher and would like a record removed, metadata corrected,
              or a journal added:
            </p>
            <ul>
              <li>
                Open an issue on GitHub:{' '}
                <a href={ISSUES_URL} target="_blank" rel="noopener">
                  Create a GitHub issue
                </a>{' '}
                (please include the work&apos;s DOI or page URL).
              </li>
              <li>
                Direct contact:{' '}
                <a href="mailto:aykhanshirinzade28@gmail.com">aykhanshirinzade28@gmail.com</a>
              </li>
            </ul>
            <p className="muted">
              Removal decisions are recorded in <code>data/decisions/suppressed.csv</code> so future
              harvests never re-index a suppressed work.
            </p>
          </section>

          <section>
            <h2>Open source and licenses</h2>
            <p>
              The source code is available on{' '}
              <a href={REPO_URL} target="_blank" rel="noopener">
                GitHub
              </a>{' '}
              under the MIT License. See <Link href="/licenses/">Licenses</Link> for third-party
              libraries and citation styles.
            </p>
          </section>
        </div>
      )}
    </main>
  );
}
