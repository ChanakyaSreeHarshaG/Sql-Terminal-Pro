import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'SQL Interview History | SOZO Data Lab',
  robots: { index: false, follow: false },
};

export default function SqlInterviewHistoryPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'sql', nav: 'interview', interviewView: 'history' }} />;
}
