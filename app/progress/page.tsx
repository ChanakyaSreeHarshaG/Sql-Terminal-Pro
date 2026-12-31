import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Progress | SOZO Data Lab',
  description: 'Track your local SQL, Python, and Pandas progress, streaks, and revision queue.',
  robots: { index: false, follow: false },
};

export default function ProgressPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', nav: 'progress', module: 'sql' }} />;
}
