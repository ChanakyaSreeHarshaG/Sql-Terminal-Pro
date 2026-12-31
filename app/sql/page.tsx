import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'SQL Hub | SOZO Data Lab',
  description: 'Learn SQL from zero, practice Core SQL and 20 interview patterns, visualize SQLite execution, and run mock interviews.',
  alternates: { canonical: '/sql' },
};

export default function SqlHubPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'hub', module: 'sql' }} />;
}
