import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0a0e17',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'APEX ICT Terminal — Trade Journal, Checklist & Study Hub',
  description:
    'ICT, SMC, and CRT trading terminal with trade journal, P&L calendar, weighted pre-trade checklist, risk calculator, 11-month study roadmap, live charts, setup scanner, MT5 webhook bridge, and AI Trade Coach.',
  openGraph: {
    title: 'APEX ICT Terminal',
    description:
      'ICT, SMC, and CRT trading terminal with trade journal, P&L calendar, weighted pre-trade checklist, risk calculator, 11-month study roadmap, and AI Trade Coach.',
    type: 'website',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'APEX ICT',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${jetBrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#0a0e17] text-slate-200 font-sans antialiased selection:bg-blue-500/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
