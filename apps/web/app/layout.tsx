import type { Metadata } from 'next';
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
      <body>{children}</body>
    </html>
  );
}
