import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LocaleProvider } from '../components/locale-provider.tsx';
import { SiteFooter, SiteHeader } from '../components/site-chrome.tsx';
import { siteUrl } from '../lib/base-path.ts';
import { messages } from '../lib/i18n.ts';
import './globals.css';

const ogImageUrl = siteUrl('/og-image.png');

export const metadata: Metadata = {
  title: messages.az.siteName,
  description: messages.az.tagline,
  openGraph: {
    type: 'website',
    locale: 'az_AZ',
    alternateLocale: ['en_US'],
    siteName: messages.az.siteName,
    title: messages.az.siteName,
    description: messages.az.tagline,
    url: siteUrl('/'),
    images: [
      {
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: `${messages.az.siteName} — ${messages.az.tagline}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: messages.az.siteName,
    description: messages.az.tagline,
    images: [ogImageUrl],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="az">
      <body>
        <LocaleProvider>
          <SiteHeader />
          {children}
          <SiteFooter />
        </LocaleProvider>
      </body>
    </html>
  );
}
