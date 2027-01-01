export const locales = ['az', 'en'] as const;
export type Locale = (typeof locales)[number];

const az = {
  siteName: 'Azerbaycan Scholar',
  tagline: 'Azərbaycan dilində elmi işlər üçün açıq mənbəli axtarış sistemi',
  status: 'Sayt hazırlanır. Axtarış hələ işləmir.',
  linksOnly:
    'Biz yalnız metaməlumatları göstərir və orijinal nəşrə keçid veririk. PDF faylları saxlamırıq.',
  authors: 'Müəlliflər',
  noAuthors: 'Müəllif məlumatı yoxdur',
  volume: 'Cild',
  issue: 'Nömrə',
  pages: 'Səhifələr',
  articleNumber: 'Məqalə nömrəsi',
  type: 'Növ',
  year: 'Nəşr ili',
  dateReceived: 'Daxil olub',
  dateAccepted: 'Qəbul edilib',
  datePublishedOnline: 'Onlayn nəşr',
  datePublishedPrint: 'Çap nəşri',
  abstract: 'Xülasə',
  readAtPublisher: 'Nəşriyyatın saytında oxu',
  newTab: 'yeni tabda açılır',
  cite: 'İstinad et',
  citationFormats: 'İstinad biçimləri',
  copy: 'Kopyala',
  copied: 'Kopyalandı',
  copyFailed: 'Kopyalanmadı, mətni əl ilə seçin',
  download: 'Yüklə',
  citationsLoading: 'İstinad hazırlanır…',
  citationsFailed: 'İstinadı hazırlamaq mümkün olmadı.',
  licenses: 'Lisenziyalar',
  typeArticle: 'Məqalə',
  typeConferencePaper: 'Konfrans materialı',
  typeBookReview: 'Kitab rəyi',
  typeReview: 'İcmal məqaləsi',
  typeEditorial: 'Redaksiya məqaləsi',
  typeErratum: 'Düzəliş',
  typeOther: 'Nəşr',
};

export type Messages = typeof az;

const en: Messages = {
  siteName: 'Azerbaycan Scholar',
  tagline: 'An open-source search engine for research written in Azerbaijani',
  status: 'This site is under construction. Search is not available yet.',
  linksOnly: 'We show metadata and link to the original publication. We do not host PDFs.',
  authors: 'Authors',
  noAuthors: 'No author information',
  volume: 'Volume',
  issue: 'Issue',
  pages: 'Pages',
  articleNumber: 'Article number',
  type: 'Type',
  year: 'Year',
  dateReceived: 'Received',
  dateAccepted: 'Accepted',
  datePublishedOnline: 'Published online',
  datePublishedPrint: 'Published in print',
  abstract: 'Abstract',
  readAtPublisher: 'Read at the publisher',
  newTab: 'opens in a new tab',
  cite: 'Cite',
  citationFormats: 'Citation formats',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: 'Not copied, select the text by hand',
  download: 'Download',
  citationsLoading: 'Preparing citation…',
  citationsFailed: 'The citation could not be prepared.',
  licenses: 'Licenses',
  typeArticle: 'Article',
  typeConferencePaper: 'Conference paper',
  typeBookReview: 'Book review',
  typeReview: 'Review article',
  typeEditorial: 'Editorial',
  typeErratum: 'Erratum',
  typeOther: 'Publication',
};

export const messages: Record<Locale, Messages> = { az, en };

const TYPE_LABELS: Record<string, keyof Messages> = {
  article: 'typeArticle',
  'conference-paper': 'typeConferencePaper',
  'proceedings-article': 'typeConferencePaper',
  'book-review': 'typeBookReview',
  review: 'typeReview',
  editorial: 'typeEditorial',
  erratum: 'typeErratum',
};

export function typeLabel(type: string, locale: Locale): string {
  return messages[locale][TYPE_LABELS[type] ?? 'typeOther'];
}
