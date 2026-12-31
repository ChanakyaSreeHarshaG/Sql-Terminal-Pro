import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Pandas Mock Interviews | SOZO Data Lab',
  robots: { index: false, follow: false },
};

export default function PandasInterviewPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'pandas', nav: 'interview' }} />;
}
