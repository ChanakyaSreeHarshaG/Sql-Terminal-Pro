import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'SQL Mock Interviews | SOZO Data Lab',
  description: 'Timed SQL mock interviews with verified curriculum items and local attempt replay.',
  robots: { index: false, follow: false },
};

export default function SqlInterviewPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'sql', nav: 'interview' }} />;
}
