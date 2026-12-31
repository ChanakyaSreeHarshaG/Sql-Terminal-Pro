import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Python Learning | SOZO Data Lab',
  description: '22 beginner Python lessons covering print, variables, input, loops, collections, functions, exceptions, and files.',
  alternates: { canonical: '/python/learn' },
};

export default function PythonLearnPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'workspace', module: 'python', nav: 'learn' }} />;
}
