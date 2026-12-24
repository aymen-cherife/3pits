import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque';
import './globals.css';

export const metadata: Metadata = { title: '3pits', description: 'L’outil de travail de TheDate et TAMZ', manifest: '/manifest.webmanifest', icons: { icon: '/icon.svg', apple: '/apple-icon.png' }, robots: { index: false }, appleWebApp: { capable: true, title: '3pits', statusBarStyle: 'default' } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0a2e24', interactiveWidget: 'resizes-content' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="fr"><body>{children}</body></html>;
}
