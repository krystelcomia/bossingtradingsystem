import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BOSS TRADING — Inventory & Fleet Operations',
    short_name: 'BOSS TRADING',
    description:
      'Centralized Business Inventory, Purchase Orders, Parts In/Out, Fleet & Heavy Equipment Management System.',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    background_color: '#0c0e12',
    theme_color: '#f97316',
    icons: [
      {
        src: '/images/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/images/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/images/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/images/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
