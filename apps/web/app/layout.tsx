import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LocaleProvider } from '../components/locale-provider.tsx';
import { SiteFooter, SiteHeader } from '../components/site-chrome.tsx';
import { messages } from '../lib/i18n.ts';
import './globals.css';

export const metadata: Metadata = {
  title: messages.az.siteName,
  description: messages.az.tagline,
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
