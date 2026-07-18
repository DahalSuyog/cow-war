import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cow War — Capture The Cow',
  description: 'A loving web remake of RecWar (2002) Capture The Cow: top-down vehicular combat with living, walking cows.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
