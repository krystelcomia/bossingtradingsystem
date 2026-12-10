import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BossTradingSystem — Inventory & Heavy Equipment Management',
  description:
    'Centralized Business Inventory, Purchase Orders, Parts In/Out, Fleet & Heavy Equipment Rental Management System.',
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
