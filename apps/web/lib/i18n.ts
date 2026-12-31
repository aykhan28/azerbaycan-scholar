export const locales = ['az', 'en'] as const;
export type Locale = (typeof locales)[number];

const az = {
  siteName: 'Azerbaycan Scholar',
  tagline: 'Azərbaycan dilində elmi işlər üçün açıq mənbəli axtarış sistemi',
  status: 'Sayt hazırlanır. Axtarış hələ işləmir.',
  linksOnly:
    'Biz yalnız metaməlumatları göstərir və orijinal nəşrə keçid veririk. PDF faylları saxlamırıq.',
};

export type Messages = typeof az;

const en: Messages = {
  siteName: 'Azerbaycan Scholar',
  tagline: 'An open-source search engine for research written in Azerbaijani',
  status: 'This site is under construction. Search is not available yet.',
  linksOnly: 'We show metadata and link to the original publication. We do not host PDFs.',
};

export const messages: Record<Locale, Messages> = { az, en };
