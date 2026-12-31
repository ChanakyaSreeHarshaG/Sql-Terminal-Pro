import type { Metadata } from 'next';
import LegacyHashRedirect from '@/components/routing/LegacyHashRedirect';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'SOZO Data Lab',
  description: 'Learn and practice SQL, Python, and Pandas locally in your browser with interactive visualizers and mock interviews.',
  alternates: { canonical: '/' },
};

export default function HomePage() {
  return (
    <>
      <LegacyHashRedirect />
      <SozoTerminalApp />
    </>
  );
}
