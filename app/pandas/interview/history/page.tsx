import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Pandas Interview History | SOZO Data Lab',
  robots: { index: false, follow: false },
};

export default function PandasInterviewHistoryPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'pandas', nav: 'interview', interviewView: 'history' }} />;
}
