import type { Metadata } from 'next';
import { AboutContent } from '../../components/about-content.tsx';
import { siteUrl } from '../../lib/base-path.ts';
import { messages } from '../../lib/i18n.ts';

export const metadata: Metadata = {
  title: `${messages.az.aboutTitle} | ${messages.az.siteName}`,
  description: messages.az.tagline,
  alternates: { canonical: siteUrl('/about/') },
};

export default function AboutPage() {
  return <AboutContent />;
}
