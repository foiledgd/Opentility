import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'Opentility Community',
  description: 'The public preset service for Opentility keyboard tuning and RGB lighting.',
  robots: { index: false, follow: false },
  icons: { icon: '/favicon.svg' },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
