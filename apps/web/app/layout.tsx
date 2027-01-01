import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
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
        <header>
          <Link href="/">{messages.az.siteName}</Link>
        </header>
        {children}
        <footer data-pagefind-ignore>
          <Link href="/licenses/">{messages.az.licenses}</Link>
        </footer>
      </body>
    </html>
  );
}
