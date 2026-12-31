import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'SQL Learning | SOZO Data Lab',
  description: '20 structured beginner SQL lessons covering SELECT, WHERE, GROUP BY, JOINs, CTEs, and window functions.',
  alternates: { canonical: '/sql/learn' },
};

export default function SqlLearnPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'sql', nav: 'learn' }} />;
}
