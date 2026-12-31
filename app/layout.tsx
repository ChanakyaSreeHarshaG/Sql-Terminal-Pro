import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#121417',
};

export const metadata: Metadata = {
  metadataBase: new URL('https://sql-terminal-pro.vercel.app'),
  title: 'SQL Terminal Pro — Practice SQL & Mock Interviews',
  description:
    'A distraction-free, browser-local SQL practice IDE with 272 challenges, 20 interview patterns, timed mock interviews, replay, visual execution, and SQLite WebAssembly running in a Web Worker.',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    url: 'https://sql-terminal-pro.vercel.app/',
    siteName: 'SQL Terminal Pro',
    title: 'SQL Terminal Pro — Practice SQL & Mock Interviews',
    description:
      'Practise 272 SQL problems, run timed mock interviews with replay, and explore visual execution locally in your browser via SQLite WebAssembly.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SQL Terminal Pro — Practice SQL & Mock Interviews',
    description:
      'Distraction-free SQL practice IDE with 272 challenges, timed mock interviews, replay, and local SQLite WebAssembly execution.',
  },
};

const themeInitScript =
  "(function(){try{var t=localStorage.getItem('sql_terminal_theme');var theme=(t==='light'||t==='dark')?t:'dark';document.documentElement.setAttribute('data-theme',theme);document.documentElement.classList.toggle('dark',theme==='dark');}catch(e){document.documentElement.setAttribute('data-theme','dark');document.documentElement.classList.add('dark');}})();";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${inter.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <body className="antialiased" suppressHydrationWarning>
        <Script id="sql-focus-theme-init" strategy="beforeInteractive">
          {themeInitScript}
        </Script>
        {children}
      </body>
    </html>
  );
}
