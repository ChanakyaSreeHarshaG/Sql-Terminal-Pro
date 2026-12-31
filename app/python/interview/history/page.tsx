import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Python Interview History | SOZO Data Lab',
  robots: { index: false, follow: false },
};

export default function PythonInterviewHistoryPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'python', nav: 'interview', interviewView: 'history' }} />;
}
